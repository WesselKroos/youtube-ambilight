import { wrapErrorHandler } from '../errors/generic';
import { extensionId, isSameWindowMessage } from './utils';

class IsolatedScript {
  globalListener;
  listeners = [];

  addMessageListener = (type, handler) => {
    // console.log('content addMessageListener', type)
    if (!this.globalListener) {
      // console.log('content addMessageListenerGlobal')
      this.globalListener = wrapErrorHandler(
        function isolatedScriptMessageListenerGlobal(event) {
          if (!event.detail || typeof event.detail !== 'string') return;
          const detail = JSON.parse(event.detail);
          // console.log('received in mainScript', event.detail?.type, event.detail?.isolatedScript, event, '|', event.detail?.mainScript);
          if (
            !isSameWindowMessage ||
            detail?.isolatedScript !== extensionId ||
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
      function isolatedScriptMessageListener(detail) {
        // console.log('content message?', type, event.detail?.type)
        if (detail.type !== type) return;

        // console.log('content message!', type)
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
      // console.log('content removeMessageListener', index, listener)
      this.listeners.splice(index, 1);
    }

    if (this.globalListener && this.listeners.length === 0) {
      // console.log('content removeMessageListenerGlobal', this.globalListener)
      document.removeEventListener('ytal-message', this.globalListener, true);
      this.globalListener = undefined;
    }
  };

  postMessage = (type, message) => {
    const event = new CustomEvent('ytal-message', {
      detail: JSON.stringify({
        type,
        message,
        mainScript: extensionId,
      }),
    });
    // console.log('dispatched from mainScript', type, extensionId);
    return document.dispatchEvent(event);
  };
}
export const isolatedScript = new IsolatedScript();
