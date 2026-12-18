import { getBrowser, getFeedbackFormLink } from './libs/utils';
import extensionAPI from './libs/extension-api';

extensionAPI.runtime.onInstalled.addListener(function (details) {
  if (details.reason !== 'install' && details.reason !== 'update') return;

  if (extensionAPI.runtime.setUninstallURL) {
    extensionAPI.runtime.setUninstallURL(getFeedbackFormLink());
  }

  if (details.reason === 'install' && getBrowser() === 'Firefox') {
    extensionAPI.runtime.openOptionsPage();
  }
});

extensionAPI.action.onClicked.addListener(function () {
  extensionAPI.runtime.openOptionsPage();
});
