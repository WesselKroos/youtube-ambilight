import SentryReporter from './libs/errors/sentry-reporter';
import { getBrowser, getFeedbackFormLink } from './libs/utils';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'error') {
    (async () => {
      try {
        await SentryReporter.captureException(message.payload);
        sendResponse(true);
      } catch (ex) {
        console.warn(`${ex?.name}: ${ex?.message}`, ex);
        sendResponse(false);
      }
    })();
    return true; // Signals to wait for sendResponse call
  }
  return false;
});

chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason !== 'install' && details.reason !== 'update') return;

  if (chrome.runtime.setUninstallURL) {
    chrome.runtime.setUninstallURL(getFeedbackFormLink());
  }

  if (details.reason === 'install' && getBrowser() === 'Firefox') {
    chrome.runtime.openOptionsPage();
  }
});

chrome.action.onClicked.addListener(function () {
  chrome.runtime.openOptionsPage();
});
