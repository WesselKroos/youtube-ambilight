import { appendErrorStack, wrapErrorHandler } from './errors/generic';
import extensionAPI, { callExtensionApi } from './extension-api';

class SyncStorage {
  async set(nameOrNamesAndValues, value = undefined) {
    const multiple = typeof nameOrNamesAndValues !== 'string';
    const namesAndValues = multiple
      ? nameOrNamesAndValues
      : { [nameOrNamesAndValues]: value };
    const stack = new Error().stack;

    try {
      if (!extensionAPI?.storage?.sync) {
        throw new Error('Sync storage is not available in this browser');
      }

      if (!multiple && value === undefined) {
        await callExtensionApi(
          extensionAPI.storage.sync,
          extensionAPI.storage.sync.remove,
          [nameOrNamesAndValues]
        );
      } else {
        await callExtensionApi(
          extensionAPI.storage.sync,
          extensionAPI.storage.sync.set,
          namesAndValues
        );
      }
    } catch (ex) {
      appendErrorStack(stack, ex);
      throw ex;
    }
  }

  async get(nameOrNames) {
    const multiple = typeof nameOrNames !== 'string';
    const names = multiple ? nameOrNames : [nameOrNames];
    const stack = new Error().stack;

    try {
      if (!extensionAPI?.storage?.sync) {
        throw new Error('Sync storage is not available in this browser');
      }

      const result = await callExtensionApi(
        extensionAPI.storage.sync,
        extensionAPI.storage.sync.get,
        names
      );
      return multiple
        ? result
        : result[nameOrNames] === undefined
        ? null
        : result[nameOrNames];
    } catch (ex) {
      appendErrorStack(stack, ex);
      throw ex;
    }
  }

  onChangedListeners = [];

  addListener(handler) {
    try {
      const wrappedHandler = wrapErrorHandler(handler, true);
      extensionAPI.storage.sync.onChanged.addListener(wrappedHandler);
      this.onChangedListeners.push({ handler, wrappedHandler });
    } catch (ex) {
      console.warn(
        'Failed to listen to sync-storage changes. If any setting changes you will have to manually refresh them.'
      );
      console.debug(ex);
    }
  }

  removeListener(handler) {
    try {
      const entry = this.onChangedListeners.find(
        (entry) => entry.handler === handler
      );
      if (!entry)
        throw new Error(
          'Cannot remove a storage.sync.onChange listener that has never been added'
        );

      extensionAPI.storage.sync.onChanged.removeListener(entry.wrappedHandler);
      this.onChangedListeners.splice(this.onChangedListeners.indexOf(entry), 1);
    } catch {
      console.warn(
        'Failed to listen to sync-storage changes. If any setting changes you will have to manually refresh them.'
      );
    }
  }
}

export const syncStorage = new SyncStorage();
