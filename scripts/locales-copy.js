// Copies src/_locales to dist/_locales and creates the alias locales.
//
// A browser language without its own folder falls back to English, not to a
// related language. An alias gives such a language a copy of a related
// translation. An alias is skipped when src/_locales contains a real
// translation for that locale.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';

const SOURCE_DIR = 'src/_locales';
const TARGET_DIR = 'dist/_locales';
const ALIASES = {
  pt_PT: 'pt_BR',
};

rmSync(TARGET_DIR, { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync(SOURCE_DIR, TARGET_DIR, { recursive: true });

for (const [alias, source] of Object.entries(ALIASES)) {
  if (existsSync(`${SOURCE_DIR}/${alias}`)) continue;

  const sourcePath = `${SOURCE_DIR}/${source}/messages.json`;
  if (!existsSync(sourcePath)) {
    console.error(
      `\x1b[31mlocales-copy: cannot create ${alias}, ${sourcePath} does not exist\x1b[0m`,
    );
    process.exit(1);
  }

  const messages = JSON.parse(readFileSync(sourcePath, 'utf8'));
  if (messages.locale) messages.locale.message = alias.replace('_', '-');

  mkdirSync(`${TARGET_DIR}/${alias}`, { recursive: true });
  writeFileSync(
    `${TARGET_DIR}/${alias}/messages.json`,
    JSON.stringify(messages, null, 2) + '\n',
  );
}
