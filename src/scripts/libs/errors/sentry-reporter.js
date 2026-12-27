import {
  init,
  withScope,
  dedupeIntegration,
  functionToStringIntegration,
  extraErrorDataIntegration,
  defaultStackParser,
  createTransport,
} from '@sentry/browser';

import { defaultCrashOptions, storage } from '../storage';
import { getVersion, isStorageIOError, uuidv4 } from '../utils';

const release = getVersion() || 'pending';

let crashOptions = defaultCrashOptions;
(async () => {
  crashOptions = await storage.get('crashOptions');
})();
storage.addListener(function storageListener(changes) {
  if (!changes.crashOptions?.newValue) return;

  crashOptions = changes.crashOptions.newValue;
});

let clientCreated = false;
function initClientAndBaseScope() {
  // Custom fetch transport to prevent iframe injection by Sentry's makeFetchTransport
  // Copied from: https://docs.sentry.io/platforms/javascript/configuration/transports/#custom-transport
  function makeFetchTransport(options) {
    function makeRequest(request) {
      const requestOptions = {
        body: request.body,
        method: 'POST',
        referrerPolicy: 'origin',
        headers: options.headers,
        ...options.fetchOptions,
      };
      return fetch(options.url, requestOptions).then((response) => {
        return {
          statusCode: response.status,
          headers: {
            'x-sentry-rate-limits': response.headers.get(
              'X-Sentry-Rate-Limits',
            ),
            'retry-after': response.headers.get('Retry-After'),
          },
        };
      });
    }
    return createTransport(options, makeRequest);
  }

  init({
    enabled: true,
    dsn: globalThis.SENTRY_DSN,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: [
      dedupeIntegration(), // Reduces duplicate reports
      functionToStringIntegration(), // Names functions
      extraErrorDataIntegration({ depth: 10 }), // Captures all properties of an error object
    ],
    release,
    attachStacktrace: true,
    maxValueLength: 500,
    normalizeDepth: 10,
    beforeSend: (event) => {
      try {
        // Normalize stacktrace domain of all browsers
        if (Array.isArray(event.exception?.values)) {
          for (const value of event.exception.values) {
            if (value?.stacktrace?.frames) {
              for (const frame of value.stacktrace.frames) {
                if (!frame.filename) continue;

                // Conversion to app:/// is required to display stacktraces from source on sentry.io
                frame.filename = frame.filename.replace(
                  /[a-z]+?-extension:\/\/[a-z|0-9|-]+?\//g,
                  'app:///', // chrome-extension://cokcldclnicoojbmfmbeoiajibcoilgn/
                );

                frame.filename = frame.filename.replace(
                  /\/[a-z|0-9]+?\/jsbin\//g,
                  '/_hash_/jsbin/',
                );
                frame.filename = frame.filename.replace(
                  /\/s\/player\/[a-z|0-9]+?\//g,
                  '/s/player/_hash_/',
                );
              }
            }
          }
        }
      } catch (ex) {
        console.warn(`Error in beforeSend | ${ex?.name}: ${ex?.message}`, ex);
      }
      return event;
    },
  });

  clientCreated = true;
}

let userId;
let reports;
const initializeStorageEntries = (async () => {
  try {
    const entries = (await storage.get(['reports', 'crash-reporter-id'])) || {};
    userId = entries['crash-reporter-id'];
    reports = JSON.parse(entries.reports || '[]');

    if (!userId) {
      userId = uuidv4();
      await storage.set('crash-reporter-id', userId);
    }
  } catch (ex) {
    console.warn(
      `Failed to initializeStorageEntries | ${ex?.name}: ${ex?.message}`,
      ex,
    );
  }
})();

export default class SentryReporter {
  static overflowProtection = 0;
  static async captureException(ex) {
    try {
      if (ex.doNotReport) return;

      if (isStorageIOError(ex)) {
        console.error(
          `Your browser extension storage has been deleted/broken. ${'\n'}Restore your extension storage and then reload the extension. ${'\n\n'}${ex?.toString()}`,
        );
        return;
      }

      this.overflowProtection++;
      if (this.overflowProtection > 2) {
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
        console.warn(
          `Failed to convert DOMException/DOMError | ${ex?.name}: ${ex?.message}`,
          ex,
        );
      }

      if (this.overflowProtection === 2) {
        console.warn('Exception overflow protection enabled');
      }

      if (!crashOptions?.crash) {
        console.warn(
          'Crash reporting is disabled. If you want this error to be fixed, open the extension options to enable crash reporting. Then refresh the page and reproduce the error again to send a crash report.',
        );
        return;
      }

      await initializeStorageEntries;

      try {
        if (reports) {
          const dayAgo = Date.now() - 1 * 24 * 60 * 60 * 1000;
          const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
          reports = reports.filter(
            (report) => !release || report.release === release,
          );
          const reportsToday = reports.filter((report) => report.time > dayAgo);
          const reportsThisWeek = reports.filter(
            (report) => report.time > weekAgo,
          );
          if (reportsToday.length < 3 && reportsThisWeek.length < 4) {
            reportsThisWeek.push({
              time: Date.now(),
              error: ex.message,
              release,
            });
          } else {
            console.warn(
              'Dropped error report because too many reports has been sent today or in the last 7 days',
            );
            return;
          }
          await storage.set('reports', JSON.stringify(reportsThisWeek));
        }
      } catch (ex) {
        console.warn(
          `Failed to get/set reports | ${ex?.name}: ${ex?.message}`,
          ex,
        );
        return;
      }

      if (!clientCreated) initClientAndBaseScope();
      withScope((scope) => {
        try {
          scope.setUser({ id: userId });
        } catch {
          console.warn(`Failed to setUser | ${ex?.name}: ${ex?.message}`, ex);
        }

        try {
          if (ex.sessionId) {
            scope.setTag('session', ex.sessionId);
            delete ex.sessionId;
          }
        } catch {
          console.warn(
            `Fail to setTag session | ${ex?.name}: ${ex?.message}`,
            ex,
          );
        }

        const setExtra = (name, value) => {
          try {
            scope.setExtra(name, value === undefined ? null : value);
          } catch (ex) {
            console.warn(
              `Failed to setExtra | ${ex?.name}: ${ex?.message}`,
              ex,
            );
          }
        };

        try {
          setExtra('CrashOptions', crashOptions);
        } catch (ex) {
          setExtra('CrashOptions (exception)', ex);
        }

        if (ex?.extra) {
          try {
            for (const { name, value } of ex.extra) {
              setExtra(name, value);
            }
          } catch (ex) {
            setExtra('Extra (exception)', ex);
          }
        }

        if (crashOptions?.technical && ex?.extraTechnical) {
          try {
            for (const { name, value } of ex.extraTechnical) {
              setExtra(name, value);
            }
          } catch (ex) {
            setExtra('Technical (exception)', ex);
          }
        } else {
          delete ex.extraTechnical;
        }

        if (crashOptions?.video && ex?.extraVideo) {
          try {
            for (const { name, value } of ex.extraVideo) {
              setExtra(name, value);
            }
          } catch (ex) {
            setExtra('Video (exception)', ex);
          }

          if (ex.request) {
            try {
              const request = ex.request;
              delete ex.request;

              scope.addEventProcessor((event) => {
                try {
                  event.request = {
                    ...event.request,
                    url: request.url,
                    headers: {
                      ...event.request?.headers,
                      Referer: request.referrer,
                    },
                  };
                } catch (ex) {
                  console.warn(
                    `scope.addEventProcessor (exception): ${ex?.name}: ${ex?.message}`,
                    ex,
                  );
                }
                return event;
              });
            } catch (ex) {
              setExtra('Video (exception)', ex);
            }
          }
        } else {
          delete ex.extraVideo;
          delete ex.request;
        }

        // Make sure Sentry sees the caught object as an Error type
        // Because sending it from another script via postMessage makes an object lose it's object type
        const error = new Error(ex.message);
        error.name = ex.name;
        error.stack = ex.stack;
        if (ex.details) error.details = ex.details;

        scope.captureException(error);
      });
    } catch (ex) {
      console.error(ex);
    }
  }
}
