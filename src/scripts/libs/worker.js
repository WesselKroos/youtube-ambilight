export const workerFromCode = (func) => {
  class FallbackWorker {
    isFallbackWorker = true;
    constructor(func) {
      const globalScope = (this.globalScope = {
        postMessage: (data) => {
          if (this.onmessage)
            this.onmessage({
              data,
            });
        },
        onmessage: () => console.error('onmessage not implemented'),
        isFallbackWorker: true,
      });
      func.bind(globalScope)();
    }

    onerror = (error) => {
      console.error(error);
    };

    postMessage = (data) => {
      try {
        this.globalScope.onmessage({
          data,
        });
      } catch (error) {
        this.onerror(error);
      }
    };
  }

  return new FallbackWorker(func);
};
