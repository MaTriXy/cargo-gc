import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { diskTable } from '../src/disk.ts';
import {
  COMMITS,
  finalSizes,
  gib,
  growths,
  parseGrowth,
  readmeTable,
  saving,
  setup,
  sharedSetup,
  SOURCES,
  staysNearClean,
} from '../src/growth.ts';
import { claim, TAGLINE } from '../src/landing.ts';
import { brewInstall, brewTap, installCommand, onboardPrompt } from '../src/onboarding.ts';
import { handle } from '../src/worker.ts';

const repoFile = (path: string) => readFile(new URL(`../../../${path}`, import.meta.url), 'utf8');
const results = JSON.parse(await repoFile(SOURCES[0]!.path));

test('the page onboards an agent from llms.txt and copies a real install command', async () => {
  const response = handle(new Request('https://cargo-gc.leostera.dev/'))!;
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
  const page = await response.text();
  expect(page).toContain('<h1 id="title">cargo-gc</h1>');
  expect(onboardPrompt).toContain('https://cargo-gc.leostera.dev/llms.txt');
  expect(page).toContain(`data-copy="${onboardPrompt}"`);
  expect(installCommand).toBe('cargo install --git https://github.com/leostera/cargo-gc --locked');
  expect(page).toContain(`data-copy="${installCommand}"`);
  for (const agent of ['claude', 'codex', 'opencode', 'pi']) expect(page).toContain(`/logos/${agent}.svg`);
  // The page's script and styles are files, as the content security policy requires.
  expect(page).not.toMatch(/<script>|<style>| style="/);
});

test('every published run is a row of the table, with its sizes and saving', async () => {
  const page = await handle(new Request('https://x/'))!.text();
  const rows = [...page.matchAll(/<tr>\s*<th scope="row"><a href="([^"]+)">/g)].map((m) => m[1]);
  expect(rows).toEqual(growths.map((run) => run.repo));
  for (const run of growths) {
    const { cleanBytes, plainBytes, gcBytes } = finalSizes(run);
    const row = page.slice(page.indexOf(`<a href="${run.repo}">${run.project}</a>`)).split('</tr>')[0]!;
    expect(row).toContain(`<td class="size clean"><span>${gib(cleanBytes)}</span>`);
    expect(row).toContain(`<td class="size plain"><span>${gib(plainBytes)}</span>`);
    expect(row).toContain(`<td class="size gc"><span>${gib(gcBytes)}</span>`);
    expect(row).toContain(`<td class="less">${(saving(run) * 100).toFixed(1)}%</td>`);
  }
  expect(page).toContain(`after ${setup.steps} commits`);
});

test('the headline is the first run in numbers, and the tagline holds for every run', async () => {
  const page = await handle(new Request('https://x/'))!.text();
  const { cleanBytes, plainBytes, gcBytes } = finalSizes(growths[0]!);
  expect(claim).toBe(
    `Building ${growths[0]!.project}'s last ${setup.steps} commits takes target/ from ${gib(cleanBytes)} to ${gib(plainBytes)}. Through cargo gc, it stays at ${gib(gcBytes)}, with no extra rebuilds.`,
  );
  expect(page).toContain(`<strong>${gib(plainBytes)}</strong>`);
  expect(page).toContain(`<strong>${gib(gcBytes)}</strong>, with no extra rebuilds`);
  expect(page).toContain(`<p class="tagline">${TAGLINE}</p>`);
  // "near the size of a clean build": nearer it than plain Cargo's, in every published run.
  for (const run of growths) expect([run.project, staysNearClean(run)]).toEqual([run.project, true]);
});

test('bars are relative to plain Cargo, and a run that grew is shown as more', () => {
  const run = (cleanBytes: number, plainBytes: number, gcBytes: number) => ({
    ...growths[0]!,
    points: [
      { ...growths[0]!.points[0]!, plainBytes: cleanBytes },
      { ...growths[0]!.points[0]!, plainBytes, gcBytes },
    ],
  });
  const caption = { heading: 'Disk use', note: 'n', href: '/', footnote: 'f' };
  const html = diskTable([run(200, 1000, 250)], caption);
  expect(html).toContain('<rect class="bar clean" width="20.00"');
  expect(html).toContain('<rect class="bar plain" width="100.00"');
  expect(html).toContain('<rect class="bar gc" width="25.00"');
  expect(html).toContain('<td class="less">75.0%</td>');
  expect(diskTable([run(200, 1000, 1100)], caption)).toContain('<td class="more">10.0% more</td>');
  expect(staysNearClean(run(200, 1000, 599))).toBe(true);
  expect(staysNearClean(run(200, 1000, 600))).toBe(false);
});

test('results the page cannot trust are refused, not drawn', () => {
  const path = SOURCES[0]!.path;
  expect(() => parseGrowth({ ...results, schemaVersion: 1 }, path)).toThrow('schemaVersion 1');
  expect(() => parseGrowth({ ...results, config: { ...results.config, commits: 'lockfile' } }, path)).toThrow(
    'replays lockfile commits',
  );
  expect(() => parseGrowth({ ...results, steps: [] }, path)).toThrow('no steps');
  expect(() => parseGrowth({ ...results, steps: results.steps.slice(0, 3) }, path, 4)).toThrow('3 steps, not 4');
  const failed = structuredClone(results);
  failed.steps[3].plain.exitCode = 0;
  failed.steps[3].gc.exitCode = 101;
  expect(() => parseGrowth(failed, path)).toThrow(`${path}: step 4 failed to build one way only`);
  // A commit neither could build, like one whose lock file --locked refuses, is still a step.
  failed.steps[3].plain.exitCode = 101;
  expect(parseGrowth(failed, path).points).toHaveLength(COMMITS);
  const broken = structuredClone(results);
  broken.steps[0].plain.profileBytes = 'lots';
  expect(() => parseGrowth(broken, path)).toThrow('plain.profileBytes');
});

test('runs that one caption cannot describe are refused', () => {
  const base = growths[0]!;
  expect(() => sharedSetup([base, { ...base, source: 'other.json', keep: base.keep + 1 }])).toThrow(
    'other.json was run differently',
  );
  expect(() => sharedSetup([])).toThrow('no benchmark runs');
});

test('llms.txt tells an agent how to check, install, set up and use cargo-gc', async () => {
  const response = handle(new Request('https://x/llms.txt'))!;
  expect(response.headers.get('content-type')).toContain('text/plain');
  const text = await response.text();
  for (const section of ['## Check', '## Install', '## Set up', '## Use']) expect(text).toContain(section);
  expect(text).toContain(installCommand);
  expect(text).toContain(brewTap);
  expect(text).toContain(brewInstall);
  expect(text).toContain('Do not run `cargo install cargo-gc`');
  expect(text).toContain('cargo gc --unused --dry-run');
  expect(text).toContain('cargo gc +nightly build');
  expect(text).toContain('uses: leostera/cargo-gc@main');
  // The skill's front matter is for skill loaders, not for this page.
  expect(text).not.toContain('description: Run Cargo commands through cargo gc');
  expect(text).not.toContain('/Users/');
});

test('only GET and HEAD reach the pages, and assets fall through', async () => {
  expect(handle(new Request('https://x/', { method: 'POST' }))!.status).toBe(405);
  const head = handle(new Request('https://x/llms.txt', { method: 'HEAD' }))!;
  expect(head.status).toBe(200);
  expect(await head.text()).toBe('');
  expect(handle(new Request('https://x/site.css'))).toBeNull();
});

test('the README has the results table the data gives (bun run readme-table)', async () => {
  expect(await repoFile('README.md')).toContain(readmeTable(growths));
});

test('the README and llms.txt install with what Formula/cargo-gc.rb provides', async () => {
  const readme = await repoFile('README.md');
  const formula = await repoFile('Formula/cargo-gc.rb');
  expect(readme).toContain(brewTap);
  expect(readme).toContain(brewInstall);
  // --HEAD is right only while the formula has no stable release to install.
  expect(formula).toContain('head "https://github.com/leostera/cargo-gc.git"');
  expect(formula.includes('sha256 ')).toBe(!brewInstall.includes('--HEAD'));
});

test('the README and skill show the action with inputs it has', async () => {
  const action = await repoFile('action.yml');
  for (const input of ['cache-target', 'target-dir', 'cache-key', 'keep', 'max-size']) {
    expect(action).toContain(`\n  ${input}:\n`);
  }
  for (const doc of [await repoFile('README.md'), await repoFile('skills/cargo-gc/SKILL.md')]) {
    expect(doc).toContain('uses: leostera/cargo-gc@main');
    for (const [, input] of doc.matchAll(/^\s{4}([a-z-]+): /gm)) expect(action).toContain(`\n  ${input}:\n`);
  }
});
