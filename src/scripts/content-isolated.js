import {
  on,
  isWatchPageUrl,
  watchSelectors,
  isEmbedPageUrl,
  setWarning,
  off,
  setResourceWarning,
  raf,
  getResourceWarningMessages,
  setResourceWarningMessages,
} from './libs/generic';
import { precache, t } from './libs/i18n';
import {
  appendErrorStack,
  catchError,
  setErrorHandler,
  wrapErrorHandler,
} from './libs/errors/generic';
import { ErrorEvents } from './libs/errors/events';
import {
  getNodeTreeString,
  getOtherUnknownAppElems,
  getPageElems,
  getSelectorTreeString,
} from './libs/errors/dom';
import { AmbientlightError } from './libs/errors/ambient-light-error';
import BrowserTabErrorHandler from './libs/errors/browser-tab';
import Ambientlight from './libs/ambientlight';
import Settings from './libs/settings';
import { mainScript } from './libs/messaging/content-main';
import { isStorageIOError } from './libs/utils';

setErrorHandler((ex) => BrowserTabErrorHandler.catchError(ex));

// Messages that are displayed after the extension has been updated, reloaded or
// uninstalled have to be translated now, because chrome.i18n stops working then
precache([
  'warning_settings_load_failed',
  'warning_settings_load_failed_storage_damaged',
  'warning_settings_load_slow',
  'warning_save_failed_extension_updated',
  'warning_save_failed_too_often',
  'warning_failed_to_load',
  'warning_error_occurred',
  'menu_button_load_failed',
]);
const resourceWarningMessages = getResourceWarningMessages(t);
setResourceWarningMessages(resourceWarningMessages);
// The main world script cannot use chrome.i18n
const postMessagesToMainScript = () =>
  mainScript.postMessage('i18n-messages', resourceWarningMessages);
postMessagesToMainScript();

mainScript.addMessageListener('error', catchError);

const waitForHtmlElement = async () => {
  if (document.documentElement) return;

  const stackHolder = new Error();
  await new Promise((resolve, reject) => {
    try {
      const observer = new MutationObserver(
        wrapErrorHandler(
          function onHtmlElementMutation() {
            if (!document.documentElement) return;

            observer.disconnect();
            resolve();
          }.bind(this),
          true,
        ),
      );
      observer.observe(document, { childList: true });
    } catch (ex) {
      appendErrorStack(stackHolder.stack, ex);
      reject(ex);
    }
  });
};

const isContentCssLoaded = () =>
  getComputedStyle(document.documentElement)
    .getPropertyValue('--ytal-content-loaded')
    .trim() === '1';

const isInjectedJsLoaded = (() => {
  let loaded = false;
  let onLoaded;
  mainScript.addMessageListener('injected-loaded', () => {
    loaded = true;
    onLoaded?.();
  });
  return async (timeoutDuration = 5000) => {
    if (!loaded) {
      await new Promise((resolve) => {
        const done = () => {
          onLoaded = undefined;
          clearTimeout(timeout);
          resolve();
        };
        onLoaded = done;
        const timeout = setTimeout(done, timeoutDuration);
      });
    }
    return loaded;
  };
})();

const checkResourcesLoaded = async () => {
  if (document.readyState === 'loading') {
    await new Promise((resolve) =>
      document.addEventListener('DOMContentLoaded', resolve, { once: true }),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 1));

  postMessagesToMainScript();
  const canPost = await mainScript.postMessage('content-loaded');
  const missing = [
    !isContentCssLoaded() && 'styles/content.css',
    !(await isInjectedJsLoaded()) && 'scripts/content-main.js',
    !canPost &&
      '(scripts/content-isolated.js cannot communicate with scripts/content-main.js)',
  ].filter(Boolean);
  if (!missing.length) return;

  setResourceWarning(missing.join(', '));
};

wrapErrorHandler(async function loadIsolatedScript() {
  await waitForHtmlElement();

  if (!chrome?.runtime?.id) {
    setResourceWarning();
    return;
  }

  await checkResourcesLoaded();
})();

let errorEvents;
wrapErrorHandler(function initErrorEvents() {
  errorEvents = new ErrorEvents();
})();

const logErrorEventWithPageTrees = (message, details = {}) => {
  if (!isWatchPageUrl()) return;
  if (isVideoInKnownInvalidLocation()) return;

  details = {
    ...details,
    ...getPageElems(),
  };

  errorEvents.add(message, details);
};

const isVideoInKnownInvalidLocation = () => {
  const bodyPlayerVideoElem = () =>
    document.querySelector('body > #player > #movie_player video');
  const ytdAppPlayerVideoElem = () =>
    document.querySelector(
      'ytd-app > #container.ytd-player video.html5-main-video',
    );
  const playerApiVideoElem = () =>
    document.querySelector('#player-api video.html5-main-video');
  const ytPlayerManagerVideoElem = () =>
    document.querySelector('yt-player-manager video.html5-main-video');
  const ytdInlinePreviewPlayerVideoElem = () =>
    document.querySelector('#inline-preview-player video.html5-main-video');
  const ytdBrowseVideoElem = () =>
    document.querySelector('ytd-browse video.html5-main-video');
  const ytdMiniplayerVideoElem = () =>
    document.querySelector('ytd-miniplayer video.html5-main-video');
  const channelPlayerVideoElem = () =>
    document.querySelector(
      'ytd-channel-video-player-renderer video.html5-main-video',
    );
  const isInShorts = () =>
    document.querySelector(
      'ytd-shorts video.html5-main-video, ytd-shorts #shorts-player video',
    );
  const isControlledByAnotherExtension = () =>
    document.querySelector(
      '.html5-video-container video.stefanvdvideotop, #bframe video#vframe, html.mobile_mode video',
    );
  const outsideYtdAppVideoElem = () =>
    document.querySelector(
      'html > *:not(body) video.html5-main-video, body > *:not(ytd-app) video, body > video.html5-main-video',
    );
  return !!(
    bodyPlayerVideoElem() ||
    ytdAppPlayerVideoElem() ||
    playerApiVideoElem() ||
    ytPlayerManagerVideoElem() ||
    ytdInlinePreviewPlayerVideoElem() ||
    ytdBrowseVideoElem() ||
    ytdMiniplayerVideoElem() ||
    channelPlayerVideoElem() ||
    isInShorts() ||
    isControlledByAnotherExtension() ||
    outsideYtdAppVideoElem()
  );
};

const detectDetachedVideo = () => {
  const observer = new MutationObserver(
    wrapErrorHandler(function detectDetachedVideo() {
      if (!isWatchPageUrl()) return;

      const videoElem = ambientlight.videoElem;
      const ytdAppElem = ambientlight.ytdAppElem ?? document.body;

      const isDetached =
        !videoElem ||
        !ytdAppElem?.contains(videoElem) ||
        !document.contains(ytdAppElem);
      if (!isDetached) {
        if (errorEvents.list.length) {
          errorEvents.list = [];
        }
        return;
      }

      if (!document.querySelector('video')) return;

      const newVideoElem =
        document.body !== ytdAppElem
          ? document.querySelector(
              watchSelectors
                .map(
                  (selector) =>
                    `ytd-app #content.ytd-app ${selector} video.html5-main-video`,
                )
                .join(', '),
            )
          : ytdAppElem.querySelector('video.html5-main-video');
      if (!newVideoElem) {
        logErrorEventWithPageTrees('detectDetachedVideo');
        return;
      }

      if (document.body !== ytdAppElem) {
        const newYtdAppElem = newVideoElem.closest('ytd-app');
        if (newYtdAppElem !== ytdAppElem) {
          const details = {
            documentHasOldVideo: document.contains(videoElem),
            documentHasOldYtdApp: document.contains(ytdAppElem),
            htmlHasOldVideo: document.documentElement?.contains(videoElem),
            htmlHasOldYtdApp: document.documentElement?.contains(ytdAppElem),
            newYtdAppHasOldVideo: newYtdAppElem?.contains(videoElem),
            oldYtdAppHasOldVideo: ytdAppElem?.contains(videoElem),
            oldYtdAppTree: getNodeTreeString(ytdAppElem),
            oldVideoTree: getNodeTreeString(videoElem),
          };
          logErrorEventWithPageTrees('detectDetachedYtdApp', details);
          return;
          // Migrating to a new ytd-app element is not supported,
          // because it will also require moving or re-creating the
          // settings menu, canvasses and other elements
        }
      }

      if (videoElem !== newVideoElem) {
        ambientlight.initVideoElem(newVideoElem);
      }

      ambientlight.start();

      if (errorEvents.list.length) {
        errorEvents.list = [];
      }
    }, true),
  );

  observer.observe(document, {
    attributes: false,
    attributeOldValue: false,
    characterData: false,
    characterDataOldValue: false,
    childList: true,
    subtree: true,
  });
};

const waitForVideoInteraction = async (videoElem) => {
  if (videoElem.readyState > 2 && !videoElem.paused && !videoElem.ended) return;

  await new Promise((resolve, reject) => {
    try {
      const onInteraction = () => {
        off(videoElem, 'playing', onInteraction);
        off(window, 'click', onInteraction);
        resolve();
      };
      on(videoElem, 'playing', onInteraction, { once: true });
      on(window, 'click', onInteraction, { once: true });
    } catch (ex) {
      reject(ex);
    }
  });
};

const tryInitAmbientlight = async () => {
  if (window.ambientlight) return true;
  if (!isWatchPageUrl()) return;
  if (!document.querySelector('video')) return;

  const settingsMenuBtnParentSelector = [
    '.html5-video-player .ytp-right-controls',
    '.html5-video-player .ytp-chrome-controls > *:last-child',
  ].join(', ');
  const hasSettingsMenuBtnParent = !!document.querySelector(
    settingsMenuBtnParentSelector,
  );
  if (!hasSettingsMenuBtnParent) {
    logErrorEventWithPageTrees(
      `initialize - not found yet: ${settingsMenuBtnParentSelector}`,
    );
    return;
  }

  if (isEmbedPageUrl) {
    const videoElem = document.querySelector(
      '#player .html5-video-player .html5-video-container video.html5-main-video',
    );
    if (!videoElem) {
      logErrorEventWithPageTrees(
        'initialize - not found yet: #player .html5-video-player .html5-video-container video.html5-main-video',
      );
      return;
    }

    await waitForVideoInteraction(videoElem);
    if (!document.body?.contains(videoElem)) return;

    window.ambientlight = await new Ambientlight(videoElem);

    errorEvents.list = [];
    detectDetachedVideo();
    return true;
  } else {
    // Wait for a visible browsertab. (Prevents initialization on visible browser tab thumbnail)
    if (document.visibilityState === 'hidden') {
      await new Promise((resolve) => {
        const onPotentialVisibilityChange = () => {
          if (document.visibilityState === 'hidden') {
            raf(onPotentialVisibilityChange);
            return;
          }

          off(document, 'visibilitychange', onPotentialVisibilityChange);
          resolve();
        };
        on(
          document,
          'visibilitychange',
          // Note: Some Browsers never run this function because they block visibilitychange listeners
          onPotentialVisibilityChange,
          undefined,
          false,
        );
        raf(onPotentialVisibilityChange); // Fallback for browsers that block the visibilitychange listener
      });
    }
    // Wait for a rendered browsertab
    await new Promise((r) => requestAnimationFrame(r));
  }

  const videoElem = document.querySelector(
    watchSelectors
      .map(
        (selector) =>
          `ytd-app #content.ytd-app ${selector} .html5-video-player .html5-video-container video.html5-main-video`,
      )
      .join(', '),
  );
  if (!videoElem) {
    logErrorEventWithPageTrees(
      'initialize - not found yet: ytd-app ytd-watch-... .html5-video-player .html5-video-container video.html5-main-video',
    );
    return;
  }

  const ytdAppElem = document.querySelector('ytd-app');
  if (!ytdAppElem) {
    logErrorEventWithPageTrees('initialize - not found yet: ytd-app');
    return;
  }

  const contentElem = document.querySelector('#content.ytd-app');
  if (!contentElem) {
    logErrorEventWithPageTrees('initialize - not found yet: #content.ytd-app');
    return;
  }

  const ytdWatchElem = document.querySelector(
    watchSelectors.map((selector) => `ytd-app ${selector}`).join(', '),
  );
  if (!ytdWatchElem) {
    logErrorEventWithPageTrees(
      `initialize - not found yet: ytd-app ytd-watch-...`,
    );
    return;
  }

  const mastheadElem = document.querySelector('ytd-app #masthead-container');
  if (!mastheadElem) {
    logErrorEventWithPageTrees(
      'initialize - not found yet: #masthead-container',
    );
    return;
  }

  window.ambientlight = await new Ambientlight(
    videoElem,
    ytdAppElem,
    ytdWatchElem,
    mastheadElem,
  );

  errorEvents.list = [];
  detectDetachedVideo();
  detectPageTransitions(ytdAppElem);
  if (!window.ambientlight.isOnVideoPage) {
    detectWatchPageVideo(ytdAppElem);
  }

  return true;
};

const getWatchPageViewObserver = (function initGetWatchPageViewObserver() {
  let observer;
  return function getWatchPageViewObserver() {
    if (!observer) {
      observer = new MutationObserver(
        wrapErrorHandler(function watchPageViewObserved() {
          startIfWatchPageHasVideo();
        }, true),
      );
    }
    return observer;
  };
})();
const detectWatchPageVideo = (ytdAppElem) => {
  getWatchPageViewObserver().observe(ytdAppElem, {
    childList: true,
    subtree: true,
  });
};
const startIfWatchPageHasVideo = () => {
  if (!isWatchPageUrl() || window.ambientlight.isOnVideoPage) {
    getWatchPageViewObserver().disconnect();
    return;
  }

  const videoElem = document.querySelector(
    watchSelectors
      .map((selector) => `ytd-app ${selector} video.html5-main-video`)
      .join(', '),
  );
  if (!videoElem) return;

  getWatchPageViewObserver().disconnect();
  window.ambientlight.isOnVideoPage = true;
  window.ambientlight.start();
};

const detectPageTransitions = (ytdAppElem) => {
  on(
    document,
    'yt-navigate-finish',
    async function onYtNavigateFinish() {
      getWatchPageViewObserver().disconnect();
      if (isWatchPageUrl()) {
        startIfWatchPageHasVideo();
        if (!window.ambientlight.isOnVideoPage) {
          detectWatchPageVideo(ytdAppElem);
        }
      } else {
        if (window.ambientlight.isOnVideoPage) {
          window.ambientlight.isOnVideoPage = false;
          await window.ambientlight.hide();
        }
      }
    },
    undefined,
    true,
  );
};

const loadAmbientlight = async () => {
  // Mobile player
  if (document.querySelector('#player-control-container')) return;

  // Validate YouTube desktop web app or embedded page
  let observerTarget = document.querySelector('ytd-app');
  if (!observerTarget) {
    if (isEmbedPageUrl) {
      observerTarget = document.documentElement;
    } else {
      const otherAppElems = getOtherUnknownAppElems();
      if (otherAppElems.length) {
        const selectorTree = getSelectorTreeString(
          otherAppElems.map((elem) => elem.tagName).join(','),
        );
        throw new AmbientlightError(
          'Found one or more *-app elements but cannot find desktop app element: ytd-app',
          selectorTree,
        );
      }
      return;
    }
  }

  if (await tryInitAmbientlight()) return;
  // Not on the watch page yet

  try {
    await Settings.getStoredSettingsCached();
  } catch (ex) {
    // Error: IO error: .../MANIFEST-000001: Unable to create sequential file (ChromeMethodBFE: 7::NewSequentialFile::4)
    setWarning(
      t(
        isStorageIOError(ex)
          ? 'warning_settings_load_failed_storage_damaged'
          : 'warning_settings_load_failed',
        [ex?.toString()],
      ),
    );

    if (
      !(
        ex?.message === 'uninstalled' ||
        ex?.message?.includes('QuotaExceededError')
      )
    ) {
      console.error(ex);
    }
  }

  // Listen to DOM changes
  let initializing = false;
  let tryAgain = true;
  const observer = new MutationObserver(
    wrapErrorHandler(async function ytdAppObserved(mutationsList, observer) {
      if (initializing) {
        tryAgain = true;
        return;
      }

      if (window.ambientlight) {
        observer.disconnect();
        return;
      }

      initializing = true;
      try {
        if (await tryInitAmbientlight()) {
          // Initialized
          observer.disconnect();
        } else {
          while (tryAgain && !window.ambientlight) {
            tryAgain = false;
            if (await tryInitAmbientlight()) {
              // Initialized
              observer.disconnect();
              tryAgain = false;
            }
          }
          initializing = false;
        }
      } catch (ex) {
        // Disconnect to prevent infinite loops
        observer.disconnect();
        throw ex;
      }
    }, true),
  );
  observer.observe(observerTarget, {
    childList: true,
    subtree: true,
  });
};

const onLoad = wrapErrorHandler(async function onLoadCallback() {
  if (window.ambientlight !== undefined) return;

  window.ambientlight = false;
  await loadAmbientlight();
});

(function setup() {
  try {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onLoad, { once: true });
    } else {
      onLoad();
    }
  } catch (ex) {
    catchError(ex);
  }
})();
