import { appendErrorStack, wrapErrorHandler } from './errors/generic';
import extensionAPI, { callExtensionApi } from './extension-api';

class Storage {
  async set(
    nameOrNamesAndValues,
    value = undefined,
    throwOnUninstalled = false
  ) {
    try {
      const multiple = typeof nameOrNamesAndValues !== 'string';
      const namesAndValues = multiple
        ? nameOrNamesAndValues
        : { [nameOrNamesAndValues]: value };
      const stack = new Error().stack;

      try {
        if (!extensionAPI?.runtime?.id) throw new Error('uninstalled');

        if (!multiple && value === undefined) {
          await callExtensionApi(
            extensionAPI.storage.local,
            extensionAPI.storage.local.remove,
            [nameOrNamesAndValues]
          );
        } else {
          await callExtensionApi(
            extensionAPI.storage.local,
            extensionAPI.storage.local.set,
            namesAndValues
          );
        }
      } catch (ex) {
        if (!extensionAPI?.runtime?.id) throw new Error('uninstalled');
        appendErrorStack(stack, ex);
        throw ex;
      }
    } catch (ex) {
      if (
        ex &&
        (throwOnUninstalled ||
          !(ex.message === 'uninstalled' || ex.message?.includes('QuotaExceededError')))
      )
        throw ex;
    }
  }

  async get(nameOrNames, throwOnUninstalled = false) {
    try {
      const multiple = typeof nameOrNames !== 'string';
      const names = multiple ? nameOrNames : [nameOrNames];
      const stack = new Error().stack;

      try {
        if (!extensionAPI?.runtime?.id) throw new Error('uninstalled');

        const result = await callExtensionApi(
          extensionAPI.storage.local,
          extensionAPI.storage.local.get,
          names
        );
        return multiple
          ? result
          : result[nameOrNames] === undefined
          ? null
          : result[nameOrNames];
      } catch (ex) {
        if (!extensionAPI?.runtime?.id) throw new Error('uninstalled');
        appendErrorStack(stack, ex);
        throw ex;
      }
    } catch (ex) {
      if (
        ex &&
        (throwOnUninstalled ||
          !(ex.message === 'uninstalled' || ex.message?.includes('QuotaExceededError')))
      )
        throw ex;
    }
  }

  onChangedListeners = [];

  addListener(handler) {
    try {
      const wrappedHandler = wrapErrorHandler(handler, true);
      extensionAPI.storage.local.onChanged.addListener(wrappedHandler);
      this.onChangedListeners.push({ handler, wrappedHandler });
    } catch (ex) {
      console.warn(
        "Failed to listen to storage changes. If any setting changes you'll have to manually refresh the page to update them."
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
          'Cannot remove a storage.local.onChange listener that has never been added'
        );

      extensionAPI.storage.local.onChanged.removeListener(entry.wrappedHandler);
      this.onChangedListeners.splice(this.onChangedListeners.indexOf(entry), 1);
    } catch {
      console.warn(
        "Failed to listen to storage changes. If any setting changes you'll have to manually refresh the page to update them."
      );
    }
  }
}

export const storage = new Storage();
