// Validates src/_locales/*/messages.json against the English catalogue.
//
// Errors fail the build. Warnings (missing translations) do not: a missing
// message falls back to English at runtime.
//
// Usage: node scripts/check-locales.js [--usage]
//   --usage  also verify that the keys used in the source code exist in the
//            English catalogue and that the catalogue has no unused keys
import { existsSync, readdirSync, readFileSync } from 'fs';

const LOCALES_DIR = 'src/_locales';
const DEFAULT_LOCALE = 'en';
const MAX_PLACEHOLDERS = 9;
const MAX_DESCRIPTION_LENGTH = 132;
// Rendered through CSS variables as quoted strings
const CSS_STRING_KEYS = ['badge_new', 'badge_experimental'];

const checkUsage = process.argv.includes('--usage');
const errors = [];
const warnings = [];
const error = (locale, message) => errors.push(`${locale}: ${message}`);
const warning = (locale, message) => warnings.push(`${locale}: ${message}`);

const readLocale = (locale) => {
  const path = `${LOCALES_DIR}/${locale}/messages.json`;
  if (!existsSync(path)) {
    error(locale, `${path} does not exist`);
    return;
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (ex) {
    error(locale, `${path} is not valid JSON: ${ex.message}`);
  }
};

const sorted = (values) => [...new Set(values)].sort().join(', ');
const getPlaceholders = (text) =>
  [...text.matchAll(/\$([A-Za-z0-9_@]+)\$/g)].map((m) => m[1].toLowerCase());
const getMarkers = (text) =>
  [...text.matchAll(/<(\/?)([a-z][a-z0-9]*)>/g)].map((m) => `${m[1]}${m[2]}`);

const checkEntry = (locale, key, entry) => {
  if (!/^[A-Za-z0-9_@]+$/.test(key)) error(locale, `invalid key "${key}"`);
  if (typeof entry?.message !== 'string' || !entry.message.length) {
    error(locale, `"${key}" has no message`);
    return false;
  }

  const { message, placeholders = {} } = entry;
  const used = getPlaceholders(message);
  const defined = Object.keys(placeholders).map((name) => name.toLowerCase());
  for (const name of used) {
    if (!defined.includes(name))
      error(locale, `"${key}" uses the undefined placeholder $${name}$`);
  }
  if (defined.length > MAX_PLACEHOLDERS)
    error(locale, `"${key}" has more than ${MAX_PLACEHOLDERS} placeholders`);

  // A literal dollar sign must be written as $$
  const withoutPlaceholders = message
    .replace(/\$\$/g, '')
    .replace(/\$[A-Za-z0-9_@]+\$/g, '');
  if (withoutPlaceholders.includes('$'))
    error(locale, `"${key}" contains an unescaped $ (write $$)`);

  if (CSS_STRING_KEYS.includes(key) && /["'\\\n\r]/.test(message))
    error(locale, `"${key}" may not contain quotes, backslashes or newlines`);

  if (
    key === 'extension_description' &&
    message.length > MAX_DESCRIPTION_LENGTH
  )
    error(
      locale,
      `"${key}" is ${message.length} characters (maximum ${MAX_DESCRIPTION_LENGTH})`,
    );

  return true;
};

const en = readLocale(DEFAULT_LOCALE);
if (en) {
  for (const [key, entry] of Object.entries(en)) {
    if (!checkEntry(DEFAULT_LOCALE, key, entry)) continue;
    if (!entry.description)
      error(DEFAULT_LOCALE, `"${key}" has no description for translators`);
  }

  const locales = readdirSync(LOCALES_DIR, { withFileTypes: true })
    .filter((dir) => dir.isDirectory() && dir.name !== DEFAULT_LOCALE)
    .map((dir) => dir.name)
    .sort();

  for (const locale of locales) {
    if (!/^[a-z]{2,3}(_[A-Z]{2}|_[0-9]{3})?$/.test(locale))
      error(locale, 'invalid locale folder name (expected e.g. nl or pt_BR)');

    const messages = readLocale(locale);
    if (!messages) continue;

    for (const [key, entry] of Object.entries(messages)) {
      if (!(key in en)) {
        error(locale, `unknown key "${key}"`);
        continue;
      }
      if (!checkEntry(locale, key, entry)) continue;

      const expected = sorted(getPlaceholders(en[key].message));
      const actual = sorted(getPlaceholders(entry.message));
      if (expected !== actual)
        error(
          locale,
          `"${key}" has the placeholders [${actual}] but English has [${expected}]`,
        );

      const expectedMarkers = getMarkers(en[key].message).sort().join(', ');
      const actualMarkers = getMarkers(entry.message).sort().join(', ');
      if (expectedMarkers !== actualMarkers)
        error(
          locale,
          `"${key}" has the markers [${actualMarkers}] but English has [${expectedMarkers}]`,
        );
    }

    const missing = Object.keys(en).filter((key) => !(key in messages));
    if (missing.length)
      warning(
        locale,
        `${missing.length} untranslated message(s), English will be shown: ${missing.join(', ')}`,
      );

    const expectedTag = locale.replace('_', '-');
    if (messages.locale && messages.locale.message !== expectedTag)
      error(locale, `"locale" must be "${expectedTag}"`);
  }

  if (checkUsage) {
    const { getUsedKeys } = await import('./locales-usage.js');
    const { used, problems } = getUsedKeys(en);
    for (const problem of problems) error(DEFAULT_LOCALE, problem);
    for (const key of used) {
      if (!(key in en)) error(DEFAULT_LOCALE, `"${key}" is used but missing`);
    }
    for (const key of Object.keys(en)) {
      if (!used.has(key)) error(DEFAULT_LOCALE, `"${key}" is never used`);
    }
  }
}

for (const message of warnings)
  console.warn(`\x1b[33mwarning\x1b[0m ${message}`);
for (const message of errors) console.error(`\x1b[31merror\x1b[0m ${message}`);
if (errors.length) {
  console.error(`check-locales: ${errors.length} error(s)`);
  process.exit(1);
}
console.log(
  `check-locales: ok${warnings.length ? ` (${warnings.length} warning(s))` : ''}`,
);
