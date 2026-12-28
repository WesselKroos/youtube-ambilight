import { defaultCrashOptions, storage } from './libs/storage';
import { syncStorage } from './libs/sync-storage';
import { getFeedbackFormLink, getPrivacyPolicyLink } from './libs/utils';
import SettingsConfig from './libs/settings-config';
import { on } from './libs/generic';
import { t } from './libs/i18n';
import { localizePage } from './libs/i18n-dom';

localizePage();

// The message of the error stays English for the console.
// The displayMessage is the translation that is displayed in the page
const createDisplayError = (message, key) => {
  const error = new Error(message);
  error.displayMessage = t(key);
  return error;
};

document.querySelector('#feedbackFormLink').href = getFeedbackFormLink();
document.querySelector('#privacyPolicyLink').href = getPrivacyPolicyLink();

let crashOptions;

const updateCrashReportOptions = () => {
  document.querySelector('[name="video"]').disabled = !crashOptions.crash;
  document.querySelector('[name="technical"]').disabled = !crashOptions.crash;
  document.querySelector('[name="crash"]').checked = crashOptions.crash;
  document.querySelector('[name="technical"]').checked =
    crashOptions.crash && crashOptions.technical;
  document.querySelector('[name="video"]').checked =
    crashOptions.crash && crashOptions.video;
};

const checkboxInputs = document.querySelectorAll('[type="checkbox"]');
for (const input of checkboxInputs) {
  input.addEventListener('change', async () => {
    try {
      crashOptions[input.name] = input.checked;
      await storage.set('crashOptions', crashOptions);
    } catch {
      alert(t('options_crash_changed_too_often'));
      input.checked = !input.checked;
      crashOptions[input.name] = input.checked;
    }
    updateCrashReportOptions();
  });
}
(async function initCrashReportOptions() {
  crashOptions = (await storage.get('crashOptions')) || defaultCrashOptions;
  updateCrashReportOptions();
})();
const toggles = document.querySelectorAll('.expandable__toggle');
for (const elem of toggles) {
  on(elem, 'click', () => {
    elem.closest('.expandable').classList.toggle('expanded');
  });
}

if (!chrome?.storage?.local?.onChanged) {
  const synchronizationWarning = document.createElement('div');
  synchronizationWarning.textContent = t('options_sync_warning');
  synchronizationWarning.classList.add('warning');
  document
    .querySelector('.warnings-container')
    .appendChild(synchronizationWarning);
}

const importExportStatus = document.querySelector('#importExportStatus');
const importExportStatusDetails = document.querySelector(
  '#importExportStatusDetails',
);
const STORAGE_FILE = 'file';
const STORAGE_CLOUD = 'cloud';
const createNothingToImportError = () =>
  createDisplayError(
    'No settings found to import',
    'options_import_nothing_found',
  );
let importWarnings = [];
const importSettings = async (storageType, importJson) => {
  try {
    importExportStatus.textContent = '';
    importExportStatus.classList.remove('has-error');
    importExportStatusDetails.textContent = '';
    importExportStatusDetails.scrollTo(0, 0);

    const jsonString = await importJson();
    if (!jsonString) throw createNothingToImportError();

    let importedObject = JSON.parse(jsonString);
    if (typeof importedObject !== 'object') throw createNothingToImportError();

    // Temporarely import the setting blur as blur2
    // https://github.com/WesselKroos/youtube-ambilight/issues/191#issuecomment-1703792823
    if ('blur' in importedObject) {
      importedObject.blur2 = importedObject.blur;
      delete importedObject.blur;
    }

    importedObject = Object.keys(importedObject)
      .sort()
      .reduce((obj, key) => ((obj[key] = importedObject[key]), obj), {});

    const settings = {};
    for (const name in importedObject) {
      let value = importedObject[name];

      const setting = SettingsConfig.find((setting) => setting.name === name);
      if (!setting) {
        importWarnings.push(
          t('options_import_skipped_unknown', [name, JSON.stringify(value)]),
        );
        continue;
      }

      const { type, min = 0, step = 0.1, max } = setting;
      if (type === 'checkbox' || type === 'section') {
        if (typeof value !== 'boolean') {
          importWarnings.push(
            t('options_import_skipped_not_boolean', [
              name,
              JSON.stringify(value),
            ]),
          );
          continue;
        }
      } else if (type === 'list') {
        if (typeof value !== 'number') {
          importWarnings.push(
            t('options_import_skipped_not_number', [
              name,
              JSON.stringify(value),
            ]),
          );
          continue;
        }
        const valueRoundingLeft = ((value - min) * 1000) % (step * 1000);
        if (valueRoundingLeft !== 0) {
          importWarnings.push(
            t('options_import_rounded', [
              name,
              JSON.stringify(value),
              step,
              min,
            ]),
          );
          value = Math.round(value * 1000 - valueRoundingLeft) / 1000;
        }
        if (min !== undefined && value < min) {
          importWarnings.push(
            t('options_import_clipped_min', [name, JSON.stringify(value), min]),
          );
          value = min;
        }
        if (max !== undefined && value > max) {
          importWarnings.push(
            t('options_import_clipped_max', [name, JSON.stringify(value), max]),
          );
          value = max;
        }
      }

      settings[`setting-${name}`] = value;
    }

    if (!Object.keys(settings).length) throw createNothingToImportError();

    await storage.set(settings);

    importExportStatus.textContent = `${t(
      storageType === STORAGE_CLOUD
        ? 'options_imported_from_cloud'
        : 'options_imported_from_file',
      [Object.keys(settings).length],
    )}${
      importWarnings.length
        ? `\n\n${t('options_imported_warnings', [
            importWarnings.length,
          ])}\n- ${importWarnings.join('\n- ')}`
        : ''
    }`;
    if (importWarnings.length) {
      importExportStatus.classList.add('has-error');
    }
    importWarnings = [];

    importExportStatusDetails.textContent = `${t(
      'options_import_details_title',
    )}\n\n${Object.keys(settings)
      .map(
        (key) =>
          `${key.substring('setting-'.length)}: ${JSON.stringify(
            settings[key],
          )}`,
      )
      .join('\n')}`;
  } catch (ex) {
    console.error('Failed to import settings', ex);
    importExportStatus.classList.add('has-error');
    importExportStatus.textContent = t('options_import_failed', [
      ex?.displayMessage ?? ex?.message,
    ]);
  }
};
const exportSettings = async (storageType, exportJson) => {
  try {
    importExportStatus.textContent = '';
    importExportStatus.classList.remove('has-error');
    importExportStatusDetails.textContent = '';
    importExportStatusDetails.scrollTo(0, 0);

    const storageData = await storage.get(null);

    let exportObject = {};
    const settings = Object.keys(storageData).filter((key) =>
      key.startsWith('setting-'),
    );
    for (const key of settings) {
      const name = key.substring('setting-'.length);
      const existsInConfig = SettingsConfig.some(
        (setting) => setting.name === name,
      );
      if (!existsInConfig) continue;

      exportObject[name] = storageData[key];
    }
    if (!Object.keys(exportObject).length)
      throw createDisplayError(
        'Nothing to export. All settings still have their default values.',
        'options_export_nothing',
      );

    // Temporarely export the setting blur2 as blur
    // https://github.com/WesselKroos/youtube-ambilight/issues/191#issuecomment-1703792823
    if ('blur2' in exportObject) {
      exportObject.blur = exportObject.blur2;
      delete exportObject.blur2;
    }

    exportObject = Object.keys(exportObject)
      .sort()
      .reduce((obj, key) => ((obj[key] = exportObject[key]), obj), {});

    const jsonString = JSON.stringify(exportObject, null, 2);
    await exportJson(jsonString);
    importExportStatus.textContent = t(
      storageType === STORAGE_CLOUD
        ? 'options_exported_to_cloud'
        : 'options_exported_to_file',
      [Object.keys(exportObject).length],
    );
    importExportStatusDetails.textContent = `${t(
      'options_export_details_title',
    )}\n\n${Object.keys(exportObject)
      .map((key) => `${key}: ${JSON.stringify(exportObject[key])}`)
      .join('\n')}`;
  } catch (ex) {
    console.error('Failed to export settings', ex);
    importExportStatus.classList.add('has-error');
    importExportStatus.textContent = t('options_export_failed', [
      ex?.displayMessage ?? ex?.message,
    ]);
  }
};

const importFileButton = document.querySelector('#importFileBtn');
const importFileInput = document.querySelector('[name="import-settings-file"]');
const onFilePickerClosedPopupWindow = () => {
  // Browser does not support opening the file dialog on the options popup, without closing the popup.
  // Opening the options page instead so that the user can try it there.
  chrome.runtime.sendMessage({
    type: 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER',
  });
};
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'CLOSED_POPUP_WINDOW_ON_FILE_PICKER_CONTINUE') {
    importExportStatus.classList.add('has-error');
    importExportStatus.textContent = t('options_import_failed', [
      t('options_import_popup_unsupported'),
    ]);
  }
});

on(importFileInput, 'change', async (e) => {
  const files = e.target.files || importFileInput.files;
  if (!files.length) return;

  await importSettings(STORAGE_FILE, async () => {
    return await new Promise((resolve, reject) => {
      try {
        const reader = new FileReader();
        on(reader, 'load', (e) => resolve(e.target.result));
        reader.readAsText(files[0]);
      } catch (ex) {
        reject(ex);
      }
      importFileInput.value = '';
    });
  });
});

on(importFileButton, 'click', () => {
  window.addEventListener('unload', onFilePickerClosedPopupWindow, {
    once: true,
  });
  importFileInput.click();
  setTimeout(
    () =>
      window.removeEventListener('unload', onFilePickerClosedPopupWindow, {
        once: true,
      }),
    1000,
  );
});

let exportedSettingsLink;
const exportFileButton = document.querySelector('#exportFileBtn');
on(exportFileButton, 'click', async () => {
  await exportSettings(STORAGE_FILE, (jsonString) => {
    const blob = new Blob([jsonString], { type: 'text/plain' });

    const link = (exportedSettingsLink =
      exportedSettingsLink ?? document.createElement('a'));
    link.setAttribute('href', URL.createObjectURL(blob));
    link.setAttribute('download', 'ambient-light-for-youtube-settings.json');
    link.setAttribute('title', t('options_download_blocked_tooltip'));
    link.style.display = 'block';
    link.style.marginTop = '0';
    link.style.marginBottom = '4px';
    link.textContent = 'ambient-light-for-youtube-settings.json';
    importExportStatusDetails.parentElement.insertBefore(
      link,
      importExportStatusDetails,
    );

    link.click();
  });
});

const importAccountButton = document.querySelector('#importAccountBtn');
on(importAccountButton, 'click', async () => {
  await importSettings(STORAGE_CLOUD, async () => {
    return await syncStorage.get('settings');
  });
});

const exportAccountButton = document.querySelector('#exportAccountBtn');
on(exportAccountButton, 'click', async () => {
  await exportSettings(STORAGE_CLOUD, async (jsonString) => {
    await syncStorage.set('settings', jsonString);
    await syncStorage.set('settings-date', new Date().toJSON());
  });
});

const importableAccountStatus = document.querySelector(
  '#importableAccountStatus',
);
const updateImportableAccountStatus = async () => {
  const jsonString = await syncStorage.get('settings-date');
  if (jsonString) {
    const settingsDate = new Date(jsonString);
    importableAccountStatus.textContent = t('options_last_cloud_export', [
      settingsDate.toLocaleDateString(),
      settingsDate.toLocaleTimeString(),
    ]);
    importAccountButton.disabled = false;
  } else {
    importableAccountStatus.textContent = '';
    importAccountButton.disabled = true;
  }
};
updateImportableAccountStatus();

if (chrome?.storage?.sync?.onChanged) {
  syncStorage.addListener(updateImportableAccountStatus);
  on(window, 'beforeunload', () => {
    syncStorage.removeListener(updateImportableAccountStatus);
  });
}
