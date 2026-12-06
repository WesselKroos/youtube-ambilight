import { appendErrorStack, wrapErrorHandler } from './errors/generic';

class Storage {
  async set(
    nameOrNamesAndValues,
    value = undefined,
    throwOnUninstalled = false,
  ) {
    try {
      const multiple = typeof nameOrNamesAndValues !== 'string';
      const namesAndValues = multiple
        ? nameOrNamesAndValues
        : { [nameOrNamesAndValues]: value };

      const stackHolder = new Error();
      return await new Promise(function storageSet(resolve, reject) {
        try {
          if (!chrome?.runtime?.id) throw new Error('uninstalled');

          const setCallback = () => {
            try {
              if (chrome.runtime.lastError) throw chrome.runtime.lastError;
              resolve();
            } catch (ex) {
              if (!chrome?.runtime?.id) return reject(new Error('uninstalled'));
              appendErrorStack(stackHolder.stack, ex);
              reject(ex);
            }
          };
          if (!multiple && value === undefined) {
            chrome.storage.local.remove([nameOrNamesAndValues], setCallback);
          } else {
            chrome.storage.local.set(namesAndValues, setCallback);
          }
        } catch (ex) {
          if (!chrome?.runtime?.id) return reject(new Error('uninstalled'));
          appendErrorStack(stackHolder.stack, ex);
          reject(ex);
        }
      });
    } catch (ex) {
      if (
        ex &&
        (throwOnUninstalled ||
          !(
            ex.message === 'uninstalled' ||
            ex.message?.includes('QuotaExceededError')
          ))
      )
        throw ex;
    }
  }

  async get(nameOrNames, throwOnUninstalled = false) {
    try {
      const multiple = typeof nameOrNames !== 'string';
      const names = multiple ? nameOrNames : [nameOrNames];
      const stackHolder = new Error();
      return await new Promise(function storageGet(resolve, reject) {
        try {
          if (!chrome?.runtime?.id) throw new Error('uninstalled');

          chrome.storage.local.get(names, function getCallback(result) {
            try {
              if (chrome.runtime.lastError) throw chrome.runtime.lastError;
              resolve(
                multiple
                  ? result
                  : result[nameOrNames] === undefined
                    ? null
                    : result[nameOrNames],
              );
            } catch (ex) {
              if (!chrome?.runtime?.id) return reject(new Error('uninstalled'));
              appendErrorStack(stackHolder.stack, ex);
              reject(ex);
            }
          });
        } catch (ex) {
          if (!chrome?.runtime?.id) return reject(new Error('uninstalled'));
          appendErrorStack(stackHolder.stack, ex);
          reject(ex);
        }
      });
    } catch (ex) {
      if (
        ex &&
        (throwOnUninstalled ||
          !(
            ex.message === 'uninstalled' ||
            ex.message?.includes('QuotaExceededError')
          ))
      )
        throw ex;
    }
  }

  onChangedListeners = [];

  addListener(handler) {
    try {
      const wrappedHandler = wrapErrorHandler(handler, true);
      chrome.storage.local.onChanged.addListener(wrappedHandler);
      this.onChangedListeners.push({ handler, wrappedHandler });
    } catch (ex) {
      console.warn(
        "Failed to listen to storage changes. If any setting changes you'll have to manually refresh the page to update them.",
      );
      console.debug(ex);
    }
  }

  removeListener(handler) {
    try {
      const entry = this.onChangedListeners.find(
        (entry) => entry.handler === handler,
      );
      if (!entry)
        throw new Error(
          'Cannot remove a storage.local.onChange listener that has never been added',
        );

      chrome.storage.local.onChanged.removeListener(entry.wrappedHandler);

      this.onChangedListeners.splice(this.onChangedListeners.indexOf(entry), 1);
    } catch {
      console.warn(
        "Failed to listen to storage changes. If any setting changes you'll have to manually refresh the page to update them.",
      );
    }
  }
}

export const storage = new Storage();

export const defaultCrashOptions = {
  video: false,
  technical: true,
  crash: true,
};
