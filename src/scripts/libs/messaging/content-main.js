import { wrapErrorHandler } from '../errors/generic';
import { extensionId, isSameWindowMessage } from './utils';

class MainScript {
  globalListener;
  listeners = [];

  addMessageListener = (type, handler) => {
    // console.log('injected addMessageListener', type)
    if (!this.globalListener) {
      // console.log('injected addMessageListenerGlobal')
      this.globalListener = wrapErrorHandler(
        function mainScriptMessageListenerGlobal(event) {
          if (!event.detail || typeof event.detail !== 'string') return;
          const detail = JSON.parse(event.detail);
          // console.log('received in isolatedScript', event.detail?.type, event.detail?.mainScript, event, '|', event.detail?.isolatedScript);
          if (
            !isSameWindowMessage ||
            detail?.mainScript !== extensionId ||
            !detail?.type
          )
            return;

          for (const listener of this.listeners) {
            listener(detail);
          }
        }.bind(this),
        true,
      );
      document.addEventListener('ytal-message', this.globalListener);
    }

    const listener = wrapErrorHandler(
      function mainScriptMessageListener(detail) {
        // console.log('injected message?', type, event.detail?.type)
        if (detail.type !== type) return;

        // console.log('injected message!', type)
        handler(detail?.message);
      }.bind(this),
      true,
    );

    this.listeners.push(listener);
    return listener;
  };

  removeMessageListener = (listener) => {
    const index = this.listeners.indexOf(listener);
    if (index !== -1) {
      // console.log('injected removeMessageListener', index, listener)
      this.listeners.splice(index, 1);
    }

    if (this.globalListener && this.listeners.length === 0) {
      // console.log('injected removeMessageListenerGlobal', this.globalListener)
      document.removeEventListener('ytal-message', this.globalListener);
      this.globalListener = undefined;
    }
  };

  postMessage(type, message) {
    const event = new CustomEvent('ytal-message', {
      // bubbles: true,
      detail: JSON.stringify({
        type,
        message,
        isolatedScript: extensionId,
      }),
    });
    // console.log('dispatched from isolatedScript', type, extensionId);
    return document.dispatchEvent(event);
  }

  receiveMessage = (type, timeout = 3000) =>
    new Promise(function receiveMessagePromise(resolve, reject) {
      try {
        const receivedMessage = function reveicedMessage(message) {
          clearTimeout(timeoutId);
          mainScript.removeMessageListener(changedListener);
          resolve(message);
        }.bind(this);

        const receiveMessageTimeout = function receiveMessageTimeout() {
          console.warn(
            `Never received a response message for "${type}" after ${timeout}ms`,
          );
          receivedMessage();
        }.bind(this);

        const timeoutId = setTimeout(receiveMessageTimeout, timeout); // Fallback in case messaging fails
        const changedListener = mainScript.addMessageListener(
          type,
          receivedMessage,
        );
      } catch (ex) {
        reject(ex);
      }
    });

  postAndReceiveMessage = async (type, message, timeout) => {
    const receiveMessagePromise = this.receiveMessage(type, timeout);
    this.postMessage(type, message);
    return await receiveMessagePromise;
  };
}
export const mainScript = new MainScript();
