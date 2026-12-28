import fs from 'fs';
import path from 'path';
import resolve from '@rollup/plugin-node-resolve';
import babel from '@rollup/plugin-babel';
import eslint from '@rollup/plugin-eslint';
import dotenvx from '@dotenvx/dotenvx';
dotenvx.config();
dotenvx.config({
  path: '.env.local',
  override: true,
  overload: true,
});
// import { sentryRollupPlugin } from '@sentry/rollup-plugin';
// import packageJson from './package.json' with { type: 'json' };

const NOISE_START = '/* ytal-noise:start */';
const NOISE_END = '/* ytal-noise:end */';
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const injectNoiseVars = () => {
  const cssPath = './dist/styles/content.css';
  if (!fs.existsSync(cssPath)) {
    throw new Error(
      'dist/styles/content.css not found. Run "npm run build:styles" before rollup.',
    );
  }

  const declarations = [1, 2, 3]
    .map((i) => {
      const base64 = fs
        .readFileSync(`./src/images-inline/noise-${i}.png`)
        .toString('base64');
      return `--ytal-noise-${i}: url('data:image/png;base64,${base64}');`;
    })
    .join('\n  ');

  const css = fs.readFileSync(cssPath, 'utf8');
  const marker = new RegExp(
    `${escapeRegExp(NOISE_START)}[\\s\\S]*?${escapeRegExp(NOISE_END)}`,
  );

  if (!marker.test(css)) {
    throw new Error(
      `Markers not found in ${cssPath}. Check content.scss and that Sass output is not compressed.`,
    );
  }

  fs.writeFileSync(
    cssPath,
    css.replace(
      marker,
      () => `${NOISE_START}\n  ${declarations}\n  ${NOISE_END}`,
    ),
  );
};
injectNoiseVars();

// Bundles a _locales/*/messages.json file as { key: 'text with $1 placeholders' }.
// The descriptions for translators are left out and the named placeholders
// are replaced by their positional content.
// - import messages from '.../messages.json'
//   The default export contains all messages
// - import { key } from '.../messages.json?named'
//   One named export per message, so that the unused messages are tree-shaken
const LOCALE_MESSAGES_REGEX =
  /[\\/]_locales[\\/][^\\/]+[\\/]messages\.json(\?named)?$/;
const LOCALE_MESSAGES_NAMED_SUFFIX = '?named';
const localeMessages = () => ({
  name: 'locale-messages',
  resolveId(source, importer) {
    if (
      !importer ||
      !source.endsWith(`messages.json${LOCALE_MESSAGES_NAMED_SUFFIX}`)
    )
      return null;

    const file = source.slice(0, -LOCALE_MESSAGES_NAMED_SUFFIX.length);
    return `${path.resolve(path.dirname(importer), file)}${LOCALE_MESSAGES_NAMED_SUFFIX}`;
  },
  load(id) {
    if (
      !LOCALE_MESSAGES_REGEX.test(id) ||
      !id.endsWith(LOCALE_MESSAGES_NAMED_SUFFIX)
    )
      return null;

    return fs.readFileSync(
      id.slice(0, -LOCALE_MESSAGES_NAMED_SUFFIX.length),
      'utf8',
    );
  },
  transform(code, id) {
    if (!LOCALE_MESSAGES_REGEX.test(id)) return null;

    const texts = Object.fromEntries(
      Object.entries(JSON.parse(code)).map(
        ([key, { message, placeholders = {} }]) => {
          const contents = Object.fromEntries(
            Object.entries(placeholders).map(([name, { content }]) => [
              name.toLowerCase(),
              content,
            ]),
          );
          const text = message
            .replace(
              /\$([A-Za-z0-9_@]+)\$/g,
              (match, name) => contents[name.toLowerCase()] ?? match,
            )
            .replaceAll('$$', '$');
          return [key, text];
        },
      ),
    );

    const named = id.endsWith(LOCALE_MESSAGES_NAMED_SUFFIX);
    return {
      code: named
        ? Object.entries(texts)
            .map(
              ([key, text]) => `export const ${key} = ${JSON.stringify(text)};`,
            )
            .join('\n')
        : `export default ${JSON.stringify(texts, null, 2)};`,
      map: { mappings: '' },
    };
  },
});

const common = {
  context: 'window',
  plugins: [
    resolve(),
    localeMessages(),
    eslint({
      overrideConfigFile: './eslint.config.js',
      include: ['src/**/*.js'],
    }),
    babel({
      babelHelpers: 'bundled',
      comments: false,
      sourceMaps: true,
      plugins: [
        ['@babel/plugin-proposal-class-properties', { loose: true }],
        '@babel/plugin-proposal-optional-chaining',
        [
          'babel-plugin-transform-replace-expressions',
          {
            replace: {
              'globalThis.BARDETECTION_EDGE_RANGE': '32',
              'globalThis.SENTRY_DSN': `'${process.env.SENTRY_DSN}'`,
            },
          },
        ],
      ],
    }),
    // sentryRollupPlugin({
    //   bundleSizeOptimizations: {
    //     excludeDebugStatements: true,
    //     excludeReplayIframe: true,
    //     excludeReplayShadowDom: true,
    //     excludeReplayWorker: true,
    //     excludeTracing: true,
    //   },
    //   release: {
    //     name: packageJson.version,
    //   },

    //   sourcemaps: {
    //     disable: true,
    //   },
    //   telemetry: false,

    //   // org: 'wessel-kroos',
    //   // project: '1524536',
    //   // // Auth tokens can be obtained from https://sentry.io/orgredirect/organizations/:orgslug/settings/auth-tokens/
    //   // authToken: process.env.SENTRY_AUTH_TOKEN,
    // }),
  ],
};

const scripts = [
  'background',
  'options',
  'content-isolated',
  'content-main',
  'live-chat',
];

export default scripts.map((script) =>
  Object.assign(
    {},
    {
      input: `./src/scripts/${script}.js`,
      output: {
        file: `./dist/scripts/${script}.js`,
        format: 'iife',
        sourcemap: true,
        intro: fs
          .readFileSync('./src/scripts/intros/console.js', 'utf8')
          .replaceAll(/.*\/\/ eslint-disable.*/g, ''),
      },
    },
    common,
  ),
);
