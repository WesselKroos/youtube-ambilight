export const { catchError, setErrorHandler } = (() => {
  let handler = (ex) => console.error(ex);
  const catchError = (ex) => handler(ex);
  const setErrorHandler = (newHandler) => {
    handler = newHandler;
  };
  return { catchError, setErrorHandler };
})();

let displayErrorHandler;
export const setDisplayErrorHandler = (handler) => {
  displayErrorHandler = handler;
};

export const appendErrorStack = (stack, ex) => {
  try {
    const stackToAppend = stack?.substring(stack?.indexOf('\n') + 1);
    const stackToSearch = stackToAppend?.substring(
      stackToAppend?.indexOf('\n') + 1,
    ); // The first line in the stack trace can contain an extra function name
    const alreadyContainsStack =
      (ex?.stack || ex?.message || ex?.toString())?.indexOf(stackToSearch) !==
      -1;
    if (!alreadyContainsStack) {
      ex.stack = `${ex.stack || ex.message || ex.toString()}\n${stackToAppend}`;
    }
  } catch (ex) {
    console.warn(ex);
  }
};

const wrapErrorHandlerHandleError = (stack, ex, reportOnce, reported) => {
  if (reportOnce) {
    if (reported.includes(ex.message)) return;
    reported.push(ex.message);
  }
  appendErrorStack(stack, ex);
  catchError(ex);
  if (displayErrorHandler) displayErrorHandler(ex);
};

const withErrorHandler = (callback, reportOnce, stackHolder, reported) => {
  const callbackName = callback.name || 'anonymous';
  const container = {
    [callbackName]: (...args) => {
      try {
        return callback(...args);
      } catch (ex) {
        wrapErrorHandlerHandleError(
          stackHolder.stack,
          ex,
          reportOnce,
          reported,
        );
      }
    },
  };
  return container[callbackName];
};

const withAsyncErrorHandler = (callback, reportOnce, stackHolder, reported) => {
  const callbackName = callback.name || 'anonymous';
  const container = {
    [callbackName]: async (...args) => {
      try {
        return await callback(...args);
      } catch (ex) {
        wrapErrorHandlerHandleError(
          stackHolder.stack,
          ex,
          reportOnce,
          reported,
        );
      }
    },
  };
  return container[callbackName];
};

export const wrapErrorHandler = (() => {
  const AsyncFunction = (async () => {}).constructor;
  const container = {
    _: (callback, reportOnce = false) =>
      (callback instanceof AsyncFunction
        ? withAsyncErrorHandler
        : withErrorHandler)(
        callback,
        reportOnce,
        new Error(),
        reportOnce ? [] : undefined,
      ),
  };
  return container['_'];
})();
