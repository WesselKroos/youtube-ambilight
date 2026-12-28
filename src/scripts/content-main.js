import { setErrorHandler } from './libs/errors/generic';
import {
  setResourceWarning,
  setResourceWarningMessages,
  setStyleProperty,
} from './libs/generic';
import { isolatedScript } from './libs/messaging/content-isolated';

let reporting = false; // Prevent infinite loops
setErrorHandler((ex) => {
  if (reporting) return;

  try {
    reporting = true;

    let componentFunctionsAreNative;
    try {
      const ytdAppElem = document.querySelector('ytd-app');
      if (ytdAppElem) {
        const elementFunctionNames = [
          'querySelector',
          'querySelectorAll',
          'closest',
          'prepend',
          'append',
          'appendChild',
          'contains',
        ];
        componentFunctionsAreNative = elementFunctionNames.reduce(
          (list, name) => {
            list[name] = document.documentElement[name] === ytdAppElem[name];
            return list;
          },
          {},
        );
        componentFunctionsAreNative.example = document.documentElement.closest
          ?.toString()
          ?.substring(0, 36);
      }
    } catch (ex) {
      componentFunctionsAreNative = { error: ex };
    }

    isolatedScript.postMessage('error', {
      name: ex.name,
      message: ex.message,
      stack: ex.stack,
      details: ex.details,
      componentFunctionsAreNative,
    });
  } catch (reportEx) {
    console.warn('Failed to report error:', ex, 'innerError:', reportEx);
  } finally {
    reporting = false;
  }
});

// This script cannot use chrome.i18n. The isolated script sends the translations
isolatedScript.addMessageListener('i18n-messages', setResourceWarningMessages);

const isContentJsLoaded = (() => {
  let loaded = false;
  let onLoaded;
  isolatedScript.addMessageListener('content-loaded', () => {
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

  const canPost = await isolatedScript.postMessage('injected-loaded');
  const missing = [
    !(await isContentJsLoaded()) && 'scripts/content-isolated.js',
    !canPost &&
      '(scripts/content-main.js cannot communicate with scripts/content-isolated.js)',
  ].filter(Boolean);
  if (!missing.length) return;

  setResourceWarning(missing.join(', '));
};
checkResourcesLoaded();

const getElem = (() => {
  const elems = {};
  return (name) => {
    if (!elems[name]?.isConnected) {
      if (elems[name] && !elems[name].isConnected) {
        elems[name].dataset.ytalElem = name;
      }
      elems[name] = document.querySelector(`[data-ytal-elem="${name}"]`);
      if (elems[name]) {
        delete elems[name].dataset.ytalElem;
      }
    }
    return elems[name];
  };
})();

function updateTheme(toDark) {
  document.documentElement.toggleAttribute('dark', toDark);

  const ytdAppElem = getElem('ytd-app');
  if (ytdAppElem?.setMastheadTheme) {
    ytdAppElem.setMastheadTheme();
  }

  setLiveChatTheme(toDark);
}

isolatedScript.addMessageListener(
  'update-theme',
  function onUpdateTheme(toDark) {
    updateTheme(toDark);
    isolatedScript.postMessage('update-theme');
  },
);

let originalMastHeadHeight;
let wasAmbientEnabled = false;
let wasEnableAndVisible = false;
const updateImmersiveMode = function updateImmersiveMode(
  enable,
  skipVideoPlayerSetSize = false,
  ambientEnabled,
) {
  const html = document.documentElement;
  ambientEnabled ??= html.getAttribute('data-ambientlight-enabled') != null;
  const enabled = html.getAttribute('data-ambientlight-immersive') != null;
  const enableAndVisible = enable && ambientEnabled;
  html.toggleAttribute('data-ambientlight-immersive', enable);

  if (wasEnableAndVisible === enableAndVisible) return;
  wasEnableAndVisible = enableAndVisible;

  if (wasAmbientEnabled && ambientEnabled) {
    const scroll = {
      x: window.scrollX,
      y: window.scrollY,
    };
    const shift = enableAndVisible ? 29 : -29;
    if (scroll.y > 50 && scroll.y < 100) {
      window.scrollTo(scroll.x, (scroll.y += shift));
    }
  }

  const ytdApp = getElem('ytd-app');
  if (ytdApp?.mastheadHeight) {
    originalMastHeadHeight ??= ytdApp.mastheadHeight;
    const shift = enableAndVisible ? 29 : 0;
    ytdApp.mastheadHeight = originalMastHeadHeight + shift;
    ytdApp.updateMastheadCssHeight?.();
  }

  if (!skipVideoPlayerSetSize && enabled !== enable) videoPlayerSetSize();
};

isolatedScript.addMessageListener(
  'update-immersive-mode',
  function onUpdateImmersiveMode(enable) {
    updateImmersiveMode(enable);
    isolatedScript.postMessage('update-immersive-mode');
  },
);

function setLiveChatTheme(toDark) {
  const liveChatElem = getElem('live-chat');
  if (!liveChatElem) return;

  if (typeof liveChatElem.postToContentWindow !== 'function') {
    if (!customElements.get('ytd-live-chat-frame')) return; // not yet loaded by YouTube

    const error = new Error('ytd-live-chat-frame has no postToContentWindow');
    error.details = {
      tagName: liveChatElem.tagName,
      constructorName: liveChatElem.constructor?.name,
      isConnected: liveChatElem.isConnected,
      hasIframe: !!liveChatElem.querySelector('iframe'),
    };
    throw error;
  }

  liveChatElem.postToContentWindow({
    'yt-live-chat-set-dark-theme': toDark,
  });
}

isolatedScript.addMessageListener('set-live-chat-theme', setLiveChatTheme);

isolatedScript.addMessageListener('is-hdr-video', function isHdrVideo() {
  const videoPlayerElem = getElem('video-player');
  const isHdr = videoPlayerElem?.getVideoData?.()?.isHdr ?? false;
  isolatedScript.postMessage('is-hdr-video', isHdr);
});

isolatedScript.addMessageListener(
  'player-storyboard-format',
  function playerStoryboardSpec() {
    const player = getElem('video-player');
    const format = player?.getStoryboardFormat?.();
    isolatedScript.postMessage('player-storyboard-format', format);
  },
);

function videoPlayerSetSize() {
  const videoPlayerElem = getElem('video-player');
  if (videoPlayerElem) {
    try {
      videoPlayerElem.setSize();
      videoPlayerElem.setInternalSize();
    } catch (ex) {
      console.warn(
        `Failed to resize the video player${
          ex?.message ? `: ${ex?.message}` : ''
        }`,
      );
    }
  }
  isolatedScript.postMessage('sizes-changed');
}

isolatedScript.addMessageListener(
  'video-player-set-size',
  function onVideoPlayerSetSize() {
    videoPlayerSetSize();
    isolatedScript.postMessage('video-player-set-size');
  },
);

let vrVideoCtx;
let vrVideoCtxDrawArrays;
const drawVR = (...args) => {
  const result = vrVideoCtxDrawArrays.bind(vrVideoCtx)(...args);
  isolatedScript.postMessage('next-vr-frame');
  return result;
};

isolatedScript.addMessageListener('init-vr-video', function initVrVideo() {
  const vrVideoElem = getElem('vr-video');
  vrVideoCtx =
    vrVideoElem?.getContext('webgl') ?? vrVideoElem?.getContext('webgl2');
  if (!vrVideoCtx) return;
  if (vrVideoCtx.drawArrays === drawVR) return;

  vrVideoCtxDrawArrays = vrVideoCtx.drawArrays;
  vrVideoCtx.drawArrays = drawVR;
});

isolatedScript.addMessageListener(
  'dispose-vr-video',
  function disposeVrVideo() {
    if (!vrVideoCtx) return;

    vrVideoCtx.drawArrays = vrVideoCtxDrawArrays;
    vrVideoCtx = undefined;
  },
);

isolatedScript.addMessageListener(
  'show',
  function show({
    ytdAppElemBackground,
    toDark,
    hideScrollbar,
    relatedScrollbar,
    immersiveMode,
  }) {
    const mastheadElem = getElem('masthead');
    if (mastheadElem) mastheadElem.classList.add('no-animation');

    const ytdAppElem = getElem('ytd-app');
    // const playerTheaterContainerElem = getElem(
    //   watchSelectors
    //     .map((selector) => `${selector} #full-bleed-container`)
    //     .join(', ')
    // );

    // Temporary backgrounds
    // if (playerTheaterContainerElem) {
    //   setStyleProperty(
    //     playerTheaterContainerElem,
    //     'background',
    //     'none',
    //     'important'
    //   );
    // }
    if (ytdAppElem)
      setStyleProperty(
        ytdAppElem,
        'background',
        ytdAppElemBackground,
        'important',
      );

    const html = document.documentElement;
    if (hideScrollbar)
      html.toggleAttribute('data-ambientlight-hide-scrollbar', true);
    if (relatedScrollbar)
      html.toggleAttribute('data-ambientlight-related-scrollbar', true);
    if (immersiveMode) updateImmersiveMode(true, true, true);

    updateTheme(toDark);

    // await new Promise((resolve) => raf(resolve));
    // // eslint-disable-next-line no-unused-vars
    // const _1 = videoElem.clientWidth;
    html.toggleAttribute('data-ambientlight-enabled', true);

    videoPlayerSetSize();

    // Restore default backgrounds
    // if (playerTheaterContainerElem)
    //   playerTheaterContainerElem.style.background = '';
    if (ytdAppElem) ytdAppElem.style.background = '';

    if (mastheadElem) mastheadElem.classList.remove('no-animation');
    isolatedScript.postMessage('show');
  },
);

isolatedScript.addMessageListener('hide', function hide({ toDark }) {
  const mastheadElem = getElem('masthead');
  if (mastheadElem) mastheadElem.classList.add('no-animation');

  const html = document.documentElement;
  html.toggleAttribute('data-ambientlight-enabled', false);

  html.toggleAttribute('data-ambientlight-hide-scrollbar', false);
  html.toggleAttribute('data-ambientlight-related-scrollbar', false);

  updateImmersiveMode(false, true, false);

  updateTheme(toDark);

  videoPlayerSetSize();

  if (mastheadElem) mastheadElem.classList.remove('no-animation');
  isolatedScript.postMessage('hide');
});

isolatedScript.addMessageListener(
  'video-player-update-video-data-keywords',
  function videoPlayerUpdateVideoDataKeywords(keywords) {
    const videoPlayerElem = getElem('video-player');
    if (!videoPlayerElem) return;

    videoPlayerElem.updateVideoData({ keywords });
  },
);

isolatedScript.addMessageListener(
  'video-player-reload-video-by-id',
  function videoPlayerReloadVideoById() {
    const videoPlayerElem = getElem('video-player');
    if (videoPlayerElem) {
      const id = videoPlayerElem.getVideoData()?.video_id;
      if (id) videoPlayerElem.loadVideoById(id); // Refreshes auto quality setting range above 480p
    }
    isolatedScript.postMessage('video-player-reload-video-by-id');
  },
);

let videoObserver;
let videoObserverElem;
isolatedScript.addMessageListener(
  'apply-chromium-bug-1142112-workaround',
  function applyChromiumBug1142112Workaround() {
    try {
      const videoElem = getElem('video');
      if (videoObserverElem === videoElem) return;

      if (videoObserver) {
        videoObserver.disconnect();
        videoObserver = undefined;
      }
      videoObserverElem = videoElem;
      if (!videoElem || videoElem.ambientlightGetVideoPlaybackQuality) return;

      let videoIsHidden = false; // IntersectionObserver is always executed at least once when the observation starts
      let videoVisibilityChangeTime;
      videoObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (videoObserverElem !== entry.target) continue;
            videoIsHidden = entry.intersectionRatio === 0;
            videoVisibilityChangeTime = performance.now();
          }
        },
        {
          rootMargin: '-70px 0px 0px 0px', // masthead height (56px) + additional pixel to be safe
          threshold: 0.0001, // Because sometimes a pixel in not visible on screen but the intersectionRatio is already 0
        },
      );
      videoObserver.observe(videoElem);

      Object.defineProperty(videoElem, 'ambientlightGetVideoPlaybackQuality', {
        value: videoElem.getVideoPlaybackQuality,
      });

      let previousDroppedVideoFrames = 0;
      let droppedVideoFramesCorrection = 0;
      let previousTime = performance.now();

      videoElem.getVideoPlaybackQuality = function () {
        // Use scoped properties instead of this from here on
        const original = videoElem.ambientlightGetVideoPlaybackQuality();
        let droppedVideoFrames = original.droppedVideoFrames;
        if (droppedVideoFrames < previousDroppedVideoFrames) {
          previousDroppedVideoFrames = 0;
          droppedVideoFramesCorrection = 0;
        }
        // Ignore dropped frames for 2 seconds due to requestVideoFrameCallback dropping frames when the video is offscreen
        if (videoIsHidden || videoVisibilityChangeTime > previousTime - 2000) {
          droppedVideoFramesCorrection +=
            droppedVideoFrames - previousDroppedVideoFrames;
        }
        previousDroppedVideoFrames = droppedVideoFrames;
        droppedVideoFrames = Math.max(
          0,
          droppedVideoFrames - droppedVideoFramesCorrection,
        );
        previousTime = performance.now();
        return {
          corruptedVideoFrames: original.corruptedVideoFrames,
          creationTime: original.creationTime,
          droppedVideoFrames,
          totalVideoFrames: original.totalVideoFrames,
        };
      };
    } catch (ex) {
      console.warn(
        'Failed to apply getVideoPlaybackQuality workaround. Continuing ambientlight initialization...',
      );
      throw ex;
    }
  }.bind(this),
);
