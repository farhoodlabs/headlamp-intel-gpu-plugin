// Read literal t() keys with the project's TypeScript parser. Keep existing
// translations in their original order so new strings stand out in a review.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const keys = new Set();
const files = ts.sys.readDirectory('src', ['.ts', '.tsx'], ['**/*.test.*', '**/test/**']);
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 't'
    ) {
      const key = node.arguments[0];
      if (!key || !ts.isStringLiteralLike(key))
        throw new Error('Expected a literal t() key in ' + file);
      keys.add(key.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (!keys.size) throw new Error('No translation keys found in src');

const checking = process.argv.includes('--check');
const placeholders = text => (text.match(/{{\w+}}/g) ?? []).sort().join(',');
const { headlamp } = JSON.parse(readFileSync('package.json', 'utf8'));
for (const locale of headlamp.i18n) {
  const dir = 'locales/' + locale;
  const file = dir + '/translation.json';
  const original = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
  const saved = JSON.parse(original);
  const ordered = new Set([...Object.keys(saved).filter(key => keys.has(key)), ...keys]);
  const entries = Array.from(ordered, key => {
    const value = locale === 'en' ? key : Object.hasOwn(saved, key) ? saved[key] : '';
    if (checking && (!value.trim() || placeholders(value) !== placeholders(key))) {
      throw new Error('Check translation in ' + file + ' for ' + key);
    }
    return [key, value];
  });
  const json = JSON.stringify(Object.fromEntries(entries), null, 2) + '\n';
  if (checking) {
    if (json !== original) throw new Error('Run pnpm run i18n and commit ' + file);
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, json);
  }
  console.log(locale, keys.size, 'strings');
}
