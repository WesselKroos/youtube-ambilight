import {
  isEmbedPageUrl,
  mediaErrorToString,
  networkStateToString,
  readyStateToString,
  watchSelectors,
} from '../generic';
import SettingsConfig from '../settings-config';
import { uuidv4 } from '../utils';

let settings;
export const setErrorHandlerAmbientLightSettings = (newSettings) => {
  settings = newSettings;
};

const getAllErrorProperties = (err, seen = new WeakSet()) => {
  if (!err || typeof err !== 'object') return err;
  if (seen.has(err)) return '[Circular]';
  seen.add(err);

  try {
    if (Array.isArray(err)) {
      return err.map((item) => getAllErrorProperties(item, seen));
    }

    const result = {};
    let current = err;

    while (current && current !== Object.prototype) {
      for (const key of Object.getOwnPropertyNames(current)) {
        if (key === 'constructor' || key in result) continue;
        try {
          result[key] = getAllErrorProperties(err[key], seen);
        } catch (e) {
          result[key] = `[Unreadable: ${e.message}]`;
        }
      }
      current = Object.getPrototypeOf(current);
    }

    return result;
  } finally {
    seen.delete(err);
  }
};

let sessionId;
export default class BrowserTab {
  static async catchError(ex) {
    try {
      // Ignore errors that cannot be fixed
      if (ex?.message?.includes?.(`can't access dead object`))
        // Firefox has destroyed the webpage but the extensions javascript not yet
        return;

      // Report hardware errors that cannot be fixed to the user
      if (ex?.message?.includes?.('Out of memory at ImageData creation')) {
        if (settings) {
          settings.setWarning(
            `Failed to display the ambient light or detect black bars because your graphics card is out of memory. Free your card's memory and refresh the webpage to try it again. \n\nDetailed error message: ${ex.message}`,
          );
        }
        return;
      }
      if (ex?.message?.includes?.('FILE_ERROR_NO_SPACE')) {
        if (settings) {
          if (ex?.stack?.include?.('Storage.set')) {
            settings.setWarning(
              `Failed to save the setting(s) to your browser's storage, because there is no space available on your disk/drive. Free up space on your disk/drive. \n\nDetailed error message: ${ex.message}`,
            );
          } else {
            settings.setWarning(
              `Failed to save data to a file, because there is no space available on your disk/drive. Free up space on your disk/drive. \n\nDetailed error message: ${ex.message}`,
            );
          }
        }
        return;
      }

      try {
        // Include stack trace in report (ex.name = 'SecurityError')
        if (
          ex.stack &&
          (Object.prototype.toString.call(ex) === '[object DOMException]' ||
            Object.prototype.toString.call(ex) === '[object DOMError]')
        ) {
          const exWithStack = new Error(ex.message);
          exWithStack.code = ex.code;
          exWithStack.stack = ex.stack;
          exWithStack.name = ex.name;
          ex = exWithStack;
        }
      } catch (ex) {
        console.warn(ex);
      }

      if (ex.details) {
        console.error(ex, ex.details);
      } else {
        console.error(ex);
      }

      try {
        if (!sessionId) {
          sessionId = uuidv4();
        }
        ex.sessionId = sessionId;
      } catch {
        console.warn(ex);
      }

      const setExtra = (name, value) => {
        try {
          ex.extra ??= [];
          ex.extra.push({
            name,
            value: value === undefined ? null : value,
          });
        } catch (ex) {
          console.warn(ex);
        }
      };

      const setExtraTechnical = (name, value) => {
        try {
          ex.extraTechnical ??= [];
          ex.extraTechnical.push({
            name,
            value: value === undefined ? null : value,
          });
        } catch (ex) {
          console.warn(ex);
        }
      };

      const setExtraVideo = (name, value) => {
        try {
          ex.extraVideo ??= [];
          ex.extraVideo.push({
            name,
            value: value === undefined ? null : value,
          });
        } catch (ex) {
          console.warn(ex);
        }
      };

      try {
        if (globalThis.yt) {
          const ambientlightExtra = {
            initialized: typeof ambientlight !== 'undefined',
          };
          if (ambientlightExtra.initialized) {
            ambientlightExtra.now = performance.now();
            const propertyNames = [
              'initializedTime',
              'ambientlightFrameCount',
              'ambientlightFrameRate',
              'displayFrameCount',
              'displayFrameRate',
              'videoFrameCount',
              'videoFrameRate',
              'ambientlightVideoDroppedFrameCount',
              'droppedVideoFramesCorrection',
              'averageVideoFramesDifference',
              'previousDrawTime',
              'previousFrameTime',
              'buffersCleared',
              'canvassesInvalidated',
              'sizesInvalidated',
              'sizesChanged',
              'delayedUpdateSizesChanged',
              'requestVideoFrameCallbackId',
              'videoFrameCallbackReceived',
              'scheduledNextFrame',
              'view',
              'isOnVideoPage',
              'atTop',
              'isFillingFullscreen',
              'isHidden',
              'isAmbientlightHiddenOnWatchPage',
              'videoIsHidden',
              'videoIsPictureInPicture',
              'isVideoHiddenOnWatchPage',
              'isPageHidden',
              'pageHiddenTime',
              'pageHiddenClearTime',
              'pageShownTime',
              'clearTime',
              'isVrVideo',
              'srcVideoOffset.top',
              'srcVideoOffset.width',
              'srcVideoOffset.height',
              'videoOffset.left',
              'videoOffset.top',
              'videoOffset.width',
              'videoOffset.height',
              'p.w',
              'p.h',
              'levels',
              'enableMozillaBugReadPixelsWorkaround',
              'enableMozillaBug1606251Workaround',
              'enableChromiumBug1142112Workaround',
              'enableChromiumBug1123708Workaround',
              'enableChromiumBug1092080Workaround',
              'enableChromiumBugDirectVideoOverlayWorkaround',
              'enableChromiumBugVideoJitterWorkaround',
              'getImageDataAllowed',
              'projectorBuffer.elem.width',
              'projectorBuffer.elem.height',
              'projectorBuffer.ctx.initializedTime',
              'projectorBuffer.ctx.lost',
              'projectorBuffer.ctx.lostCount',
              'projectorBuffer.ctx.webGLVersion',
              'projectorBuffer.ctx.webglcontextcreationerrors',
              'projectorBuffer.ctx.ctx.drawingBufferColorSpace',
              'projectorBuffer.ctx.ctx.unpackColorSpace',
              'projector.initializedTime',
              'projector.type',
              'projector.webGLVersion',
              'projector.width',
              'projector.height',
              'projector.blurBound',
              'projector.projectors.length',
              'projector.scale.x',
              'projector.scale.y',
              'projector.lost',
              'projector.lostCount',
              'projector.blurLost',
              'projector.blurLostCount',
              'projector.majorPerformanceCaveat',
              'projector.webglcontextcreationerrors',
              'projector.ctx.drawingBufferColorSpace',
              'projector.ctx.unpackColorSpace',
            ];
            for (const propertyName of propertyNames) {
              try {
                let value = ambientlight;
                const propertyPath = propertyName.split('.');
                for (const propertyName of propertyPath) {
                  value = value ? value[propertyName] : undefined; // Find multi depth values
                }
                ambientlightExtra[propertyName] = value;
              } catch {}
            }
          }
          setExtra('Ambientlight', ambientlightExtra);
        }
      } catch (ex) {
        setExtra('Ambientlight (exception)', ex);
      }

      try {
        if (settings) {
          const settingsExtra = {};
          for (const setting of SettingsConfig) {
            if (!setting || !setting.name) continue;
            settingsExtra[setting.name] = settings[setting.name];
            if (!setting.key) continue;
            settingsExtra[`${setting.name}-key`] = setting.key;
          }
          settingsExtra.webGLCrashDate = settings.webGLCrashDate;
          settingsExtra.webGLCrashVersion = settings.webGLCrashVersion;
          setExtra('Settings', settingsExtra);
        }
      } catch (ex) {
        setExtra('Settings (exception)', ex);
      }

      // Technical

      try {
        if (ex?.details) {
          setExtraTechnical('Details', ex.details);
        }
      } catch (ex) {
        setExtraTechnical('Details (exception)', ex);
      }

      try {
        setExtraTechnical('YouTube', {
          dark: !!document.documentElement?.attributes?.dark,
          loggedIn: globalThis.yt
            ? !!globalThis.yt?.config_?.LOGGED_IN
            : document.querySelector('ytd-topbar-menu-button-renderer')
              ? !!document.querySelector('#avatar-btn')
              : undefined,
        });
      } catch (ex) {
        setExtraTechnical('YouTube (exception)', ex);
      }

      const pageExtra = {};
      try {
        pageExtra.isVideo = globalThis.location?.pathname == '/watch';
      } catch (ex) {
        setExtraTechnical('Page .isVideo (exception)', ex);
      }
      try {
        pageExtra.isEmbed = isEmbedPageUrl;
      } catch (ex) {
        setExtraTechnical('Page .isEmbed (exception)', ex);
      }
      try {
        pageExtra.isYtdApp = !!document.querySelector('ytd-app');
      } catch (ex) {
        setExtraTechnical('Page .isYtdApp (exception)', ex);
      }
      setExtraTechnical('Page', pageExtra);

      try {
        setExtraTechnical(
          'Video elements',
          document.querySelectorAll('video').length,
        );
      } catch (ex) {
        setExtraTechnical('Video elements (exception)', ex);
      }

      try {
        const videoElem = globalThis.ambientlight?.videoElem;
        if (videoElem) {
          setExtraTechnical('Video state', {
            mediaError: videoElem.error
              ? {
                  code: mediaErrorToString(videoElem.error.code),
                  message: videoElem.error.message || 'Unknown',
                }
              : undefined,
            networkState: networkStateToString(videoElem?.networkState),
            readyState: readyStateToString(videoElem?.readyState),
          });
        }
      } catch (ex) {
        setExtraTechnical('Video state (exception)', ex);
      }

      try {
        if (globalThis.window) {
          try {
            setExtraTechnical('Window', {
              width: window.innerWidth,
              height: window.innerHeight,
              scrollY: window.scrollY,
              devicePixelRatio: window.devicePixelRatio,
              fullscreen: document.fullscreen,
            });
          } catch (ex) {
            setExtraTechnical('Window (exception)', ex);
          }

          try {
            if (window.screen) {
              setExtraTechnical('Screen', {
                width: screen.width,
                height: screen.height,
                availWidth: screen.availWidth,
                availHeight: screen.availHeight,
                colorDepth: screen.colorDepth,
                pixelDepth: screen.pixelDepth,
              });
            }
          } catch (ex) {
            setExtraTechnical('Screen (exception)', ex);
          }
        }
      } catch (ex) {
        setExtraTechnical('Window (exception)', ex);
      }

      try {
        const videoPlayerElem = document.querySelector(
          '#movie_player, .html5-video-player',
        );
        if (videoPlayerElem?.getStatsForNerds) {
          const stats = videoPlayerElem.getStatsForNerds();
          const relevantStats = [
            'codecs',
            'color',
            'dims_and_frames',
            'drm',
            'resolution',
          ];
          for (const key of Object.keys(stats)) {
            if (!relevantStats.includes(key)) delete stats[key];
          }
          setExtraTechnical('Player', stats);
        }
      } catch (ex) {
        setExtraTechnical('Player (exception)', ex);
      }

      try {
        if (ex.componentFunctionsAreNative) {
          setExtraTechnical(
            'ComponentFunctionsAreNative',
            ex.componentFunctionsAreNative,
          );
          delete ex.componentFunctionsAreNative;
        }
      } catch (ex) {
        setExtraTechnical('ComponentFunctionsAreNative (exception)', ex);
      }

      // Video

      if (navigator.doNotTrack !== '1') {
        try {
          const ytdWatchElem = document.querySelector(
            `${watchSelectors.join(', ')}, .ytd-page-manager`,
          );
          if (ytdWatchElem) {
            const videoId = ytdWatchElem?.getAttribute('video-id');
            setExtraVideo('ytd-watch-...[video-id]', videoId);
          }
        } catch (ex) {
          setExtraVideo('ytd-watch-...[video-id] (exception)', ex);
        }

        try {
          ex.request = {
            url: globalThis.location?.href,
            referrer: document.referrer,
          };
        } catch (ex) {
          setExtraVideo('request (exception)', ex);
        }
      }

      const exWithAllProperties = getAllErrorProperties(ex);

      try {
        await chrome.runtime.sendMessage({
          type: 'error',
          payload: exWithAllProperties,
        });
      } catch (ex) {
        if (ex?.message?.includes?.('Extension context invalidated')) {
          console.warn(
            'The extension has been updated. Refresh the webpage to load the updated extension.',
          );
          return;
        }
        throw ex;
      }
    } catch (ex) {
      console.error(ex);
    }
  }
}
