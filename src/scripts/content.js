import { getVersion } from './libs/utils';
import {
  appendErrorStack,
  setErrorHandler,
  setWarning,
  wrapErrorHandler,
} from './libs/generic';
import { defaultCrashOptions, storage } from './libs/storage';
import SentryReporter, {
  setCrashOptions,
  setVersion,
} from './libs/errors/sentry-reporter';
import { injectedScript } from './libs/messaging/injected';

setErrorHandler((ex) => SentryReporter.captureException(ex));

injectedScript.addMessageListener('error', (injectedEx) => {
  const ex = new Error(injectedEx.message);
  ex.name = injectedEx.name;
  ex.stack = injectedEx.stack;
  if (injectedEx.details) ex.details = injectedEx.details;

  SentryReporter.captureException(ex);
});

const setResourceWarning = (url) => {
  setWarning(
    url
      ? `Failed to load a resource. Reload the webpage to try it again. 
This can happen after you have updated the extension. 

Or if this happens often, view the error in your browser's DevTools javascript console panel. 
Tip: Look for errors about these urls: ${url}`
      : `Failed to load the extension on this webpage because it has been updated, reloaded or uninstalled. 
Reload the webpage to reload the extension.`
  );
};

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
          true
        )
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

const isInjectedJsLoaded = () =>
  document.documentElement?.getAttribute('data-ytal-injected-loaded') === 'true';
const isContentMainJsLoaded = () => globalThis.ytalContentMainLoaded;

const checkResourcesLoaded = async () => {
  if (document.readyState === 'loading') {
    await new Promise((resolve) =>
      document.addEventListener('DOMContentLoaded', resolve, { once: true })
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 1));

  const missing = [
    !isContentCssLoaded() && 'styles/content.css',
    !isContentMainJsLoaded() && 'scripts/content-main.js',
    !isInjectedJsLoaded() && 'scripts/injected.js',
  ].filter(Boolean);
  if (!missing.length) return;

  setResourceWarning(missing.join(', '));
  SentryReporter.captureException(
    new Error(`Resources did not load: ${missing.join(', ')}`)
  );
};

wrapErrorHandler(async function loadContentScript() {
  const version = getVersion();
  setVersion(version);

  let crashOptions = defaultCrashOptions;
  try {
    crashOptions = (await storage.get('crashOptions')) || defaultCrashOptions;
    setCrashOptions(crashOptions);
  } catch (ex) {
    SentryReporter.captureException(ex);
  }

  storage.addListener(function storageListener(changes) {
    if (!changes.crashOptions?.newValue) return;

    const crashOptions = changes.crashOptions.newValue;
    setCrashOptions(crashOptions);
  });

  await waitForHtmlElement();

  if (!chrome?.runtime?.id) {
    setResourceWarning();
    return;
  }

  await checkResourcesLoaded();
})();
