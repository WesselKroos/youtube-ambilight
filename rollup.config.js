import fs from 'fs';
import resolve from '@rollup/plugin-node-resolve';
import babel from '@rollup/plugin-babel';
import eslint from '@rollup/plugin-eslint';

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

const common = {
  context: 'window',
  plugins: [
    resolve(),
    eslint({
      overrideConfigFile: './eslint.config.js',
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
            },
          },
        ],
      ],
    }),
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
