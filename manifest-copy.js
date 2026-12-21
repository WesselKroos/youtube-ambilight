import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs';
import packageJson from './package.json' with { type: 'json' };

const hasFlag = (name) =>
  process.argv.includes(`--${name}`) || process.env[`npm_config_${name}`] === 'true';
const isFirefox = hasFlag('firefox');
const isChromium = hasFlag('chromium');
const isSafari = hasFlag('safari');

const fail = (message) => {
  console.error(`\x1b[31manifest-copy: ${message}\x1b[0m`);
  process.exit(1);
};

const validateMatches = (manifest) => {
  const { service_worker: serviceWorker, scripts } = manifest.background;
  if (Array.isArray(scripts) && scripts.length === 1 && scripts[0] === serviceWorker) return;

  fail(`background.scripts must be exactly ["${serviceWorker}"] to match background.service_worker`);
};

const validate = (manifest) => {
  const gecko = manifest.browser_specific_settings?.gecko;
  const checks = [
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
};

const transformManifest = (manifest) => {
  manifest.version = packageJson.version;

  if (isFirefox) {
    delete manifest.background.service_worker;
    delete manifest.minimum_chrome_version;
    return manifest;
  }

  if (isSafari) {
    delete manifest.background?.scripts;
    if (manifest.options_ui) delete manifest.options_ui.open_in_tab;
    return manifest;
  }

  if (isChromium) {
    delete manifest.browser_specific_settings;
    delete manifest.background?.scripts;
  }
  return manifest;
};

if (!isFirefox && !isChromium && !isSafari)
  fail('specify one of --firefox, --chromium or --safari.');
if ([isFirefox, isChromium, isSafari].filter(Boolean).length > 1)
  fail('use only one of --firefox, --chromium or --safari.');

const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
validate(manifest);
if (!existsSync('dist')) mkdirSync('dist');
writeFileSync('dist/manifest.json', JSON.stringify(transformManifest(manifest), null, 2) + '\n');