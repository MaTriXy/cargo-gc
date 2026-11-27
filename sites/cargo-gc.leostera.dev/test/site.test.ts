import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { BOTTOM, growthChart, HEIGHT, LEFT, RIGHT, TOP, WIDTH } from '../src/chart.ts';
import { growth, parseGrowth, RESULTS_PATH } from '../src/growth.ts';
import { brewInstall, brewTap, installCommand, onboardPrompt } from '../src/onboarding.ts';
import { handle } from '../src/worker.ts';

const results = JSON.parse(await readFile(new URL(`../../../${RESULTS_PATH}`, import.meta.url), 'utf8'));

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

test('the chart and its headline numbers are the benchmark’s last step', async () => {
  const page = await handle(new Request('https://x/'))!.text();
  const last = results.steps.at(-1);
  const gib = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1)} GiB`;
  expect(page).toContain(`<code>cargo build</code> <strong>${gib(last.plain.profileBytes)}</strong>`);
  expect(page).toContain(`<code>cargo gc build</code> <strong>${gib(last.gc.profileBytes)}</strong>`);
  expect(page).toContain(`last ${results.steps.length} dependency updates`);
  expect(page).toContain(`blob/main/${RESULTS_PATH}`);
  expect(page.match(/<tr><th scope="row">/g)).toHaveLength(results.steps.length);
});

test('the chart starts at zero and fits every point inside its axes', () => {
  const svg = growthChart(growth);
  expect(svg).toContain('>0</text>');
  expect(svg).toContain('>GiB</text>');
  const polylines = [...svg.matchAll(/<polyline class="line (\w+)" points="([^"]+)"/g)];
  expect(polylines.map((m) => m[1])).toEqual(['plain', 'gc']);
  for (const [, , points] of polylines) {
    const coordinates = points!.split(' ').map((pair) => pair.split(',').map(Number));
    expect(coordinates).toHaveLength(growth.points.length);
    for (const [x, y] of coordinates) {
      expect(x).toBeGreaterThanOrEqual(LEFT);
      expect(x).toBeLessThanOrEqual(WIDTH - RIGHT);
      expect(y).toBeGreaterThanOrEqual(TOP);
      expect(y).toBeLessThanOrEqual(HEIGHT - BOTTOM);
    }
  }
});

test('results the page cannot trust are refused, not drawn', () => {
  expect(() => parseGrowth({ ...results, schemaVersion: 2 })).toThrow('schemaVersion 2');
  expect(() => parseGrowth({ ...results, steps: [] })).toThrow('no steps');
  const failed = structuredClone(results);
  failed.steps[3].gc.exitCode = 101;
  expect(() => parseGrowth(failed)).toThrow('step 4 failed to build');
  const broken = structuredClone(results);
  broken.steps[0].plain.profileBytes = 'lots';
  expect(() => parseGrowth(broken)).toThrow('plain.profileBytes');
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

test('the README quotes the benchmark the site shows', async () => {
  const readme = await readFile(new URL('../../../README.md', import.meta.url), 'utf8');
  const last = growth.points.at(-1)!;
  const gib = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1)} GiB`;
  expect(readme).toContain(`last ${growth.points.length} dependency updates, \`target/${growth.profile}\` grew\nto ${gib(last.plainBytes)}`);
  expect(readme).toContain(`held ${gib(last.gcBytes)} with \`cargo gc build\``);
  expect(readme).toContain(RESULTS_PATH.replace(/^bench\//, 'bench/'));
});

test('the README and llms.txt install with what Formula/cargo-gc.rb provides', async () => {
  const readme = await readFile(new URL('../../../README.md', import.meta.url), 'utf8');
  const formula = await readFile(new URL('../../../Formula/cargo-gc.rb', import.meta.url), 'utf8');
  expect(readme).toContain(brewTap);
  expect(readme).toContain(brewInstall);
  // --HEAD is right only while the formula has no stable release to install.
  expect(formula).toContain('head "https://github.com/leostera/cargo-gc.git"');
  expect(formula.includes('sha256 ')).toBe(!brewInstall.includes('--HEAD'));
});
