// The English messages are bundled as a fallback for when chrome.i18n is not
// available anymore (the extension has been updated, reloaded or uninstalled).
// rollup.config.js converts the file to { key: 'text with $1 placeholders' }
import en from '../../_locales/en/messages.json';

const MAX_SUBSTITUTIONS = 9;

// Messages that have been cached with precache()
const cache = new Map();
const getCacheToken = (index) => `[[%${index}%]]`;
const cacheTokenRegex = /\[\[%([1-9])%\]\]/g;
const englishTokenRegex = /\$([1-9])/g;

const format = (text, substitutions, tokenRegex) => {
  if (text === undefined) return;

  return text.replace(
    tokenRegex,
    (_, index) => substitutions[parseInt(index, 10) - 1] ?? '',
  );
};

const toSubstitutions = (substitutions) => {
  if (substitutions === undefined) return [];
  return (Array.isArray(substitutions) ? substitutions : [substitutions]).map(
    (substitution) => `${substitution}`,
  );
};

const getBrowserMessage = (key, substitutions) => {
  try {
    return chrome.i18n.getMessage(key, substitutions) || undefined;
  } catch {
    // The extension context has been invalidated
  }
};

/**
 * Returns the message in the language of the browser,
 * or the English message when it is not available
 */
export const t = (key, substitutions) => {
  const values = toSubstitutions(substitutions);

  const cached = cache.get(key);
  if (cached !== undefined) return format(cached, values, cacheTokenRegex);

  return (
    getBrowserMessage(key, values) ??
    format(en[key], values, englishTokenRegex) ??
    key
  );
};

/** Returns undefined when the message does not exist */
export const tOptional = (key, substitutions) =>
  key in en ? t(key, substitutions) : undefined;

/**
 * Caches the messages that have to be displayed after the extension context
 * has been invalidated, because chrome.i18n does not work anymore at that time
 */
export const precache = (keys) => {
  const tokens = Array.from({ length: MAX_SUBSTITUTIONS }, (_, i) =>
    getCacheToken(i + 1),
  );
  for (const key of keys) {
    if (cache.has(key)) continue;

    const message = getBrowserMessage(key, tokens);
    if (message !== undefined) cache.set(key, message);
  }
};

export const getSettingKey = (name) => `setting_${name.replace(/\./g, '_')}`;

export const getSettingOptionKey = (name, value) =>
  `${getSettingKey(name)}_option_${`${value}`
    .replace('-', 'm')
    .replace('.', '_')}`;
