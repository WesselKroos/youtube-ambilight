import { getBrowser, getFeedbackFormLink } from './libs/utils';
import extensionAPI, { callExtensionApi } from './libs/extension-api';

extensionAPI.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER') {
    (async () => {
      try {
        await callExtensionApi(
          extensionAPI.runtime,
          extensionAPI.runtime.openOptionsPage,
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await callExtensionApi(
          extensionAPI.runtime,
          extensionAPI.runtime.sendMessage,
          {
            type: 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER_CONTINUE',
          },
        );
      } catch (ex) {
        console.warn(`${ex?.name}: ${ex?.message}`, ex);
      }
      sendResponse?.(true);
    })();
    return true; // Signals to wait for sendResponse call
  }

  return false;
});

extensionAPI.runtime.onInstalled.addListener(function (details) {
  if (details.reason !== 'install' && details.reason !== 'update') return;

  if (extensionAPI.runtime.setUninstallURL) {
    extensionAPI.runtime.setUninstallURL(getFeedbackFormLink());
  }

  if (details.reason === 'install' && getBrowser() === 'Firefox') {
    callExtensionApi(
      extensionAPI.runtime,
      extensionAPI.runtime.openOptionsPage,
    );
  }
});

extensionAPI.action.onClicked.addListener(function () {
  callExtensionApi(extensionAPI.runtime, extensionAPI.runtime.openOptionsPage);
});
