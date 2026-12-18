const extensionAPI = globalThis.browser || globalThis.chrome;

export const callExtensionApi = (namespace, method, ...args) => {
  if (extensionAPI === globalThis.browser) {
    return method.apply(namespace, args);
  }

  return new Promise((resolve, reject) => {
    try {
      method.call(namespace, ...args, (result) => {
        const error = extensionAPI?.runtime?.lastError;
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      });
    } catch (error) {
      reject(error);
    }
  });
};

export default extensionAPI;
