import { t } from './i18n';

const appendText = (elem, text) => {
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (i > 0) elem.appendChild(document.createElement('br'));
    if (line) elem.appendChild(document.createTextNode(line));
  });
};

/**
 * Replaces the content of the element with the message, in which a marker like
 * <name>text</name> is replaced by the existing child element that has the
 * attribute data-i18n-name="name". Only the text of that child is translated.
 * This way a message can contain links, while the links itself stay in the html
 */
const setMessageWithNamedElems = (elem, message) => {
  const namedElems = {};
  for (const namedElem of elem.querySelectorAll('[data-i18n-name]')) {
    namedElems[namedElem.dataset.i18nName] = namedElem;
  }

  elem.replaceChildren();
  let index = 0;
  for (const match of message.matchAll(/<([a-z][a-z0-9]*)>([^<]*)<\/\1>/g)) {
    const [marker, name, text] = match;
    appendText(elem, message.substring(index, match.index));
    index = match.index + marker.length;

    const namedElem = namedElems[name];
    if (namedElem) {
      namedElem.textContent = text;
      elem.appendChild(namedElem);
    } else {
      appendText(elem, text);
    }
  }
  appendText(elem, message.substring(index));
};

/**
 * Translates the elements with these attributes:
 * - data-i18n="key": The content of the element
 * - data-i18n-title="key": The title attribute
 * - data-i18n-alt="key": The alt attribute
 */
export const localizePage = (root = document) => {
  root.documentElement?.setAttribute('lang', t('locale'));

  for (const elem of root.querySelectorAll('[data-i18n]')) {
    const message = t(elem.dataset.i18n);
    if (elem.querySelector('[data-i18n-name]')) {
      setMessageWithNamedElems(elem, message);
    } else {
      elem.textContent = message;
    }
  }
  for (const elem of root.querySelectorAll('[data-i18n-title]')) {
    elem.title = t(elem.dataset.i18nTitle);
  }
  for (const elem of root.querySelectorAll('[data-i18n-alt]')) {
    elem.alt = t(elem.dataset.i18nAlt);
  }
};
