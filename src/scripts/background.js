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

  if (message.type === 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER') {
    (async () => {
      await chrome.runtime.openOptionsPage();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await chrome.runtime.sendMessage({
        type: 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER_CONTINUE',
      });
    })();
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
