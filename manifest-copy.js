import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs';
import packageJson from './package.json' with { type: 'json' };

const hasFlag = (name) =>
  process.argv.includes(`--${name}`) || process.env[`npm_config_${name}`] === 'true';
const isFirefox = hasFlag('firefox');
const isChromium = hasFlag('chromium');

const fail = (message) => {
  console.error(`\x1b[31manifest-copy: ${message}\x1b[0m`);
  process.exit(1);
};

const validateMatches = (manifest) => {
  const { service_worker: serviceWorker, scripts } = manifest.background;
  if (Array.isArray(scripts) && scripts.length === 1 && scripts[0] === serviceWorker) return;

  fail(`background.scripts must be exactly ["${serviceWorker}"] to match background.service_worker`);
};

const validateDefaultLocale = (manifest) => {
  const path = `src/_locales/${manifest.default_locale}/messages.json`;
  if (!existsSync(path)) fail(`default_locale is "${manifest.default_locale}" but ${path} does not exist`);

  const messages = JSON.parse(readFileSync(path, 'utf8'));
  const usedKeys = [...JSON.stringify(manifest).matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)].map((match) => match[1]);
  const missing = usedKeys.filter((key) => !messages[key]?.message);
  if (missing.length > 0) fail(`${path} is missing the messages used in src/manifest.json: ${missing.join(', ')}`);
};

const validate = (manifest) => {
  const gecko = manifest.browser_specific_settings?.gecko;
  const checks = [
    ['default_locale', manifest.default_locale],
    ['minimum_chrome_version', manifest.minimum_chrome_version],
    ['background.service_worker', manifest.background?.service_worker],
    ['background.scripts', manifest.background?.scripts],
    ['browser_specific_settings.gecko', gecko],
    ['browser_specific_settings.gecko.id', gecko?.id],
    ['browser_specific_settings.gecko.strict_min_version', gecko?.strict_min_version],
    // ['browser_specific_settings.gecko.data_collection_permissions', gecko?.data_collection_permissions], // Outcomment when implemented
  ];

  const missing = checks.filter(([, value]) => value === undefined).map(([name]) => name);
  if (missing.length > 0) fail(`src/manifest.json is missing: ${missing.join(', ')}`);

  validateMatches(manifest);
  validateDefaultLocale(manifest);
};

const transformManifest = (manifest) => {
  manifest.version = packageJson.version;

  if (isFirefox) {
    delete manifest.background.service_worker;
    delete manifest.minimum_chrome_version;
    return manifest;
  }

  if (isChromium) {
    delete manifest.browser_specific_settings;
    delete manifest.background?.scripts;
  }
  return manifest;
};

if (!isFirefox && !isChromium) fail('specify either --firefox or --chromium.');
if (isFirefox && isChromium) fail('use either --firefox or --chromium, not both.');

const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
validate(manifest);
if (!existsSync('dist')) mkdirSync('dist');
writeFileSync('dist/manifest.json', JSON.stringify(transformManifest(manifest), null, 2) + '\n');