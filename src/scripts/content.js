import {
  appendErrorStack,
  setErrorHandler,
  setWarning,
  wrapErrorHandler,
} from './libs/generic';
import ErrorReporter from './libs/errors/error-reporter';
import extensionAPI from './libs/extension-api';
import { injectedScript } from './libs/messaging/injected';
import { initContentMain } from './content-main';


setErrorHandler((ex) => ErrorReporter.captureException(ex));

injectedScript.addMessageListener('error', (injectedEx) => {
  const ex = new Error(injectedEx.message);
  ex.name = injectedEx.name;
  ex.stack = injectedEx.stack;
  if (injectedEx.details) ex.details = injectedEx.details;

  ErrorReporter.captureException(ex);
});

const setResourceWarning = (url) => {
  setWarning(
    url
      ? `Failed to load a resource. Reload the webpage to try it again. 
This can happen after you have updated the extension. 

Or if this happens often, view the error in your browser's DevTools javascript console panel. 
Tip: Look for errors about this url: ${url}`
      : `Failed to load the extension on this webpage because it has been updated, reloaded or uninstalled. 
Reload the webpage to reload the extension.`
  );
};

const waitForHtmlElement = async () => {
  if (document.documentElement) return;

  const stack = new Error().stack;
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
      appendErrorStack(stack, ex);
      reject(ex);
    }
  });
};

const waitForHeadElement = async () => {
  if (document.head) return;

  const stack = new Error().stack;
  await new Promise((resolve, reject) => {
    try {
      const observer = new MutationObserver(
        wrapErrorHandler(
          function onHeadElementMutation() {
            if (!document.head) return;

            observer.disconnect();
            resolve();
          }.bind(this),
          true
        )
      );
      observer.observe(document.documentElement, { childList: true });
    } catch (ex) {
      appendErrorStack(stack, ex);
      reject(ex);
    }
  });
};

const waitForInjectedScript = async () => {
  const readyAttribute = 'data-ytal-injected-ready';
  if (document.documentElement?.hasAttribute(readyAttribute)) return true;

  return await new Promise((resolve) => {
    let timeoutId;
    const cleanup = (isReady) => {
      clearTimeout(timeoutId);
      document.removeEventListener('ytal-injected-ready', onReady);
      resolve(isReady);
    };
    const onReady = () => {
      if (!document.documentElement?.hasAttribute(readyAttribute)) return;
      cleanup(true);
    };

    document.addEventListener('ytal-injected-ready', onReady);
    timeoutId = setTimeout(() => cleanup(false), 5000);

    if (document.documentElement?.hasAttribute(readyAttribute)) {
      cleanup(true);
    }
  });
};

const captureResourceLoadingException = async (url, event) => {
  if (!extensionAPI?.runtime?.id) {
    setResourceWarning();
    return;
  }

  let error;
  try {
    const stack = new Error().stack;
    await new Promise((resolve, reject) => {
      try {
        const req = new XMLHttpRequest();
        req.onreadystatechange = () => {
          try {
            if (req.readyState == XMLHttpRequest.DONE) {
              if (req.status !== 200) {
                error = new Error(
                  `Cannot load ${url} (Status: ${req.statusText} ${req.status})`
                );
                appendErrorStack(stack, error);
              }
              resolve();
            }
          } catch (ex) {
            reject(ex);
          }
        };
        req.open('GET', url, true);
        req.send();
      } catch (ex) {
        appendErrorStack(stack, ex);
        reject(ex);
      }
    });
  } catch (ex) {
    error = ex;
  } finally {
    if (error) {
      error.details = event;
      ErrorReporter.captureException(error);
    }

    setResourceWarning(url);
  }
};

wrapErrorHandler(async function loadContentScript() {
  await waitForHtmlElement();
  await waitForHeadElement();

  // const addWebGLLint = () => {
  //   const s = document.createElement('script')
  //   s.src = 'https://greggman.github.io/webgl-lint/webgl-lint.js'
  //   s.setAttribute('data-gman-debug-helper', JSON.stringify({
  //     throwOnError: false
  //   }))
  //   s.onerror = function injectScriptOnError(ex) {
  //     console.error(ex)
  //   }.bind(this)
  //   document.body.appendChild(s)
  // }
  // addWebGLLint()

  if (!extensionAPI?.runtime?.id) {
    setResourceWarning();
    return;
  }

  let loaded = await new Promise((resolve) => {
    let url;
    try {
      url = extensionAPI.runtime.getURL('styles/content.css');
    } catch {
      setResourceWarning();
      resolve(false);
      return;
    }

    if (document.head.querySelector(`link[href="${url}"]`)) {
      resolve(true);
      return;
    }

    const style = document.createElement('link');
    style.href = url;
    style.rel = 'stylesheet';
    style.addEventListener(
      'error',
      async function injectStyleOnError(event) {
        await captureResourceLoadingException(style.href, event);
        resolve(false);
      }.bind(this)
    );
    style.addEventListener(
      'load',
      function injectStyleOnLoad() {
        resolve(true);
      }.bind(this)
    );
    document.head.appendChild(style);
  });
  if (!extensionAPI?.runtime?.id) {
    setResourceWarning();
    return;
  }
  if (!loaded) return;

  if (!(await waitForInjectedScript())) {
    setWarning(
      'The YouTube page integration did not start. Refresh this page and check Safari website access for YouTube.'
    );
  }

  await initContentMain();
})();
