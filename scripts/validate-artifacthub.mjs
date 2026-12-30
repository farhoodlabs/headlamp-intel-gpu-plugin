#!/usr/bin/env node
/**
 * Validates artifacthub-pkg.yml against package.json, so a release cannot publish
 * metadata that points at a different version than the one being released.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const errors = [];
const pkg = parse(read('artifacthub-pkg.yml')) ?? {};
const npm = JSON.parse(read('package.json'));

for (const field of ['version', 'name', 'displayName', 'description', 'homeURL', 'createdAt']) {
  if (!pkg[field]) errors.push(`Missing required field: ${field}`);
}

const version = String(pkg.version ?? '');
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  errors.push(`version '${version}' is not SemVer (expected X.Y.Z)`);
}
if (version !== npm.version) {
  errors.push(`version '${version}' does not match package.json ('${npm.version}')`);
}
if (Number.isNaN(Date.parse(pkg.createdAt))) {
  errors.push(`createdAt '${pkg.createdAt}' is not a valid date`);
}

const annotations = pkg.annotations ?? {};
const archiveUrl = String(annotations['headlamp/plugin/archive-url'] ?? '');
const checksum = String(annotations['headlamp/plugin/archive-checksum'] ?? '');
if (!archiveUrl.includes(`/releases/download/v${version}/`)) {
  errors.push(`archive-url does not point at the v${version} release: '${archiveUrl}'`);
}
if (!/^sha256:[0-9a-f]{64}$/.test(checksum)) {
  errors.push(`archive-checksum '${checksum}' is not sha256:<64 hex characters>`);
}
if (!Array.isArray(pkg.changes) || pkg.changes.length === 0) {
  errors.push('changes must list what this version changed');
}

// Only the reviewed synthetic examples can appear in public listings. Changing a
// digest requires a visual review of the entire image, including navigation chrome.
const screenshots = new Map([
  ['nodes.png', '37dd2322b1974a96ebe57da165bac3b5a7a679485e1d7fee18740fd929da69f7'],
  ['pods.png', 'b354203417761e93876956b997baa996b022fccd34e0b2a19ae6abdd5e594eba'],
  ['metrics.png', '9db77c3ab14dbb8608228ec3994c5090a8d4beee8e8856ff3131202455eab7d2'],
]);
const dir = new URL('../docs/screenshots/', import.meta.url);
const raw = 'https://raw.githubusercontent.com/farhoodlabs/headlamp-intel-gpu-plugin/main/docs/screenshots/';
const files = readdirSync(dir);
if ([...screenshots.keys()].some(name => !files.includes(name))) {
  errors.push('A reviewed screenshot is missing.');
}
for (const name of files) {
  const png = readFileSync(new URL(name, dir));
  if (!screenshots.has(name) || createHash('sha256').update(png).digest('hex') !== screenshots.get(name)) {
    errors.push('Unreviewed screenshot. Check for private data before updating the allowlist.');
    continue;
  }
  for (let offset = 8; offset < png.length; offset += 12 + png.readUInt32BE(offset)) {
    if (!['IHDR', 'IDAT', 'IEND'].includes(png.toString('ascii', offset + 4, offset + 8))) {
      errors.push('Export screenshots without metadata or ancillary chunks.');
    }
  }
}
const expected = [...screenshots.keys()].sort();
const listed = (pkg.screenshots ?? []).map(item => item.url).sort();
if (JSON.stringify(listed) !== JSON.stringify(expected.map(name => raw + name))) {
  errors.push('Artifact Hub screenshots must use the reviewed repository URLs.');
}
const readme = read('README.md');
const examples = [...readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)]
  .map(match => match[1])
  .filter(url => !url.startsWith('https://img.shields.io/') && !url.endsWith('/badge.svg'))
  .sort();
if (JSON.stringify(examples) !== JSON.stringify(expected.map(name => 'docs/screenshots/' + name))
    || /<img\b|!\[[^\]]*\]\[/i.test(readme)) {
  errors.push('README screenshots must use the reviewed repository files.');
}
// Reject likely accidental copy/pastes without echoing their contents into CI.
const internal = /\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.(?:\d+\.){1,2}\d+\b|\.(?:internal|local|lan)\b|\b(?:bearer\s+[\w.-]{12,}|(?:ghp_|github_pat_)\w+)|\/Users\/|\/home\//i;
for (const file of ['README.md', 'artifacthub-pkg.yml', 'CHANGELOG.md',
  ...readdirSync(new URL('../src/', import.meta.url), { recursive: true })
    .filter(path => /\.(?:ts|tsx|json)$/.test(path)).map(path => 'src/' + path)]) {
  if (internal.test(read(file))) errors.push(`Check ${file} for private sample data.`);
}

if (errors.length > 0) {
  for (const error of errors) console.error(`::error file=artifacthub-pkg.yml::${error}`);
  process.exit(1);
}
console.log(`artifacthub-pkg.yml valid: ${pkg.name} ${version}`);
