import { spawnSync } from 'child_process';
import packageJson from './package.json' with { type: 'json' };

const args = [
  'dotenvx', 'run', '-f', '.env', '-f', '.env.local', '--overload', '--',
  'sentry-cli', 'sourcemaps', 'upload', './sourcemaps',
  `--release=${packageJson.version}`,
];

const result = spawnSync('npx', args, { stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);