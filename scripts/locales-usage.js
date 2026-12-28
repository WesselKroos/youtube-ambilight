// Collects the message keys that are used in the source code.
// Used by: node scripts/check-locales.js --usage
import { readdirSync, readFileSync } from 'fs';

const SCRIPTS_DIR = 'src/scripts';
const HTML_FILES = ['src/options.html'];
const MANIFEST_FILE = 'src/manifest.json';
const SETTINGS_CONFIG_FILE = 'src/scripts/libs/settings-config.js';

const getFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? getFiles(`${dir}/${entry.name}`)
      : entry.name.endsWith('.js')
        ? [`${dir}/${entry.name}`]
        : [],
  );

const getSettingKey = (name) => `setting_${name.replace(/\./g, '_')}`;

export const getUsedKeys = (messages) => {
  const used = new Set();
  const problems = [];
  const keys = Object.keys(messages);
  const addKeysStartingWith = (prefix) => {
    for (const key of keys) {
      if (key.startsWith(prefix)) used.add(key);
    }
  };

  for (const file of getFiles(SCRIPTS_DIR)) {
    const code = readFileSync(file, 'utf8');

    // Every string that looks like a key: 'warning_drm', "menu_reset_all"
    for (const match of code.matchAll(
      /['"`]([a-z]+(?:_[A-Za-z0-9]+)+)['"`]/g,
    )) {
      const key = match[1];
      if (key in messages) {
        used.add(key);
      } else if (
        new RegExp(`\\b(?:t|tOptional)\\(\\s*['"\`]${key}['"\`]`).test(code)
      ) {
        problems.push(`"${key}" is used in ${file} but missing`);
      }
    }

    // Keys without an underscore: t('locale')
    for (const match of code.matchAll(
      /\b(?:t|tOptional)\(\s*['"`]([A-Za-z0-9@]+)['"`]/g,
    )) {
      const key = match[1];
      if (key in messages) {
        used.add(key);
      } else {
        problems.push(`"${key}" is used in ${file} but missing`);
      }
    }

    // Keys with a dynamic part: `warning_theme_toggle_failed_${from}_to_${to}`
    for (const match of code.matchAll(/`([a-z]+(?:_[A-Za-z0-9]+)*_)\$\{/g)) {
      addKeysStartingWith(match[1]);
    }

    // Named imports of the English messages
    for (const match of code.matchAll(
      /import\s*\{([^}]+)\}\s*from\s*['"][^'"]*messages\.json(?:\?named)?['"]/g,
    )) {
      for (const name of match[1].split(',')) {
        const key = name.trim().split(/\s+as\s+/)[0];
        if (!key) continue;
        if (key in messages) {
          used.add(key);
        } else {
          problems.push(`"${key}" is imported in ${file} but missing`);
        }
      }
    }
  }

  for (const file of HTML_FILES) {
    const html = readFileSync(file, 'utf8');
    for (const match of html.matchAll(/data-i18n(?:-title|-alt)?="([^"]+)"/g)) {
      const key = match[1];
      if (key in messages) {
        used.add(key);
      } else {
        problems.push(`"${key}" is used in ${file} but missing`);
      }
    }

    // The markers of a message must have a matching element in the html
    for (const match of html.matchAll(
      /<([a-z0-9]+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g,
    )) {
      const [, , key, content] = match;
      const names = [...content.matchAll(/data-i18n-name="([^"]+)"/g)]
        .map((m) => m[1])
        .sort();
      const markers = [
        ...(messages[key]?.message ?? '').matchAll(/<([a-z][a-z0-9]*)>/g),
      ]
        .map((m) => m[1])
        .sort();
      if (names.join() !== markers.join())
        problems.push(
          `"${key}" has the markers [${markers}] but ${file} has the named elements [${names}]`,
        );
    }
  }

  const manifest = readFileSync(MANIFEST_FILE, 'utf8');
  for (const match of manifest.matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) {
    used.add(match[1]);
  }

  // The texts of the settings are looked up by the name of the setting
  const config = readFileSync(SETTINGS_CONFIG_FILE, 'utf8');
  const settingNames = [...config.matchAll(/^\s+name: '([^']+)',$/gm)].map(
    (match) => match[1],
  );
  if (!settingNames.length)
    problems.push(`no setting names found in ${SETTINGS_CONFIG_FILE}`);
  for (const name of settingNames) {
    const key = getSettingKey(name);
    if (!(`${key}_label` in messages))
      problems.push(`the setting "${name}" has no message "${key}_label"`);
    for (const suffix of ['label', 'description', 'help']) {
      if (`${key}_${suffix}` in messages) used.add(`${key}_${suffix}`);
    }
    addKeysStartingWith(`${key}_option_`);
  }

  return { used, problems };
};
