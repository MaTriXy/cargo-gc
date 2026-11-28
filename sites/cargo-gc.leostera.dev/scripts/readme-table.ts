// Writes the results tables from bench/results into README.md and bench/README.md, between their
// `<!-- results: ... -->` and `<!-- /results -->` lines; the site's tests check both have them.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { benchTables, platforms, readmeTables } from '../src/growth.ts';

const root = resolve(import.meta.dir, '../../..');
for (const [file, tables] of [
  ['README.md', readmeTables(platforms)],
  ['bench/README.md', benchTables(platforms)],
] as const) {
  const path = resolve(root, file);
  const text = readFileSync(path, 'utf8');
  const block = /(<!-- results: [^\n]*-->\n)[\s\S]*?(<!-- \/results -->)/;
  if (!block.test(text)) throw new Error(`${file} has no <!-- results: --> block`);
  writeFileSync(path, text.replace(block, (_, open: string, close: string) => `${open}${tables}\n${close}`));
  console.log(`wrote the results tables in ${file}`);
}
