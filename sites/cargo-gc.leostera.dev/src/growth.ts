/**
 * The benchmarks the page shows: a build directory as a project's commits are built one after
 * another, with plain Cargo and with cargo gc. Read from bench/results, as bench/target-growth.ts
 * wrote them with `--commits all`. Add a run to SOURCES to publish it.
 */
import nushell from '../../../bench/results/2026-11-27-nushell-commits.json' with { type: 'json' };
import starship from '../../../bench/results/2026-11-28-starship-commits.json' with { type: 'json' };
import delta from '../../../bench/results/2026-11-28-delta-commits.json' with { type: 'json' };
import just from '../../../bench/results/2026-11-27-just-commits.json' with { type: 'json' };
import bat from '../../../bench/results/2026-11-27-bat-commits.json' with { type: 'json' };
import ripgrep from '../../../bench/results/2026-11-28-ripgrep-commits.json' with { type: 'json' };
import fd from '../../../bench/results/2026-11-28-fd-commits.json' with { type: 'json' };

/** How many consecutive commits every published run is shown after. */
export const COMMITS = 50;

/** The published runs, largest build directory first. The page's headline is the first. */
export const SOURCES: { path: string; json: unknown }[] = [
  { path: 'bench/results/2026-11-27-nushell-commits.json', json: nushell },
  { path: 'bench/results/2026-11-28-starship-commits.json', json: starship },
  { path: 'bench/results/2026-11-28-delta-commits.json', json: delta },
  { path: 'bench/results/2026-11-27-just-commits.json', json: just },
  { path: 'bench/results/2026-11-27-bat-commits.json', json: bat },
  { path: 'bench/results/2026-11-28-ripgrep-commits.json', json: ripgrep },
  { path: 'bench/results/2026-11-28-fd-commits.json', json: fd },
];

export interface Point {
  step: number;
  commit: string;
  plainBytes: number;
  gcBytes: number;
  plainUnits: number;
  gcUnits: number;
}

export interface Growth {
  /** Where the results are, relative to the repository. */
  source: string;
  project: string;
  repo: string;
  command: string;
  profile: string;
  keep: number;
  cargo: string;
  machine: string;
  points: Point[];
}

/**
 * The benchmark after its first `commits` steps, or an error naming what is wrong with it: the page
 * shows nothing it cannot read. A commit that failed to build both ways alike, as one whose lock
 * file `--locked` refuses, is a step like any other; one that failed only one way is not.
 */
export function parseGrowth(json: unknown, source: string, commits: number = COMMITS): Growth {
  const fail = (why: string): never => {
    throw new Error(`${source}: ${why}`);
  };
  const object = (value: unknown, what: string): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : fail(`${what} is not an object`);
  const string = (value: unknown, what: string): string =>
    typeof value === 'string' && value !== '' ? value : fail(`${what} is not a string`);
  const count = (value: unknown, what: string): number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fail(`${what} is not a count`);

  const results = object(json, 'the results');
  if (results.schemaVersion !== 2) fail(`schemaVersion ${String(results.schemaVersion)} is not 2`);
  const config = object(results.config, 'config');
  if (config.commits !== 'all') fail(`it replays ${String(config.commits)} commits, not all of them`);
  const provenance = object(results.provenance, 'provenance');
  const machine = object(provenance.machine, 'provenance.machine');
  const command = Array.isArray(config.command) ? config.command : fail('config.command is not a list');
  const steps: unknown[] = Array.isArray(results.steps) ? results.steps : fail('steps is not a list');
  if (steps.length === 0) fail('there are no steps');
  if (steps.length < commits) fail(`it has ${steps.length} steps, not ${commits}`);
  const points = steps.slice(0, commits).map((value: unknown, index: number): Point => {
    const step = object(value, `step ${index + 1}`);
    const plain = object(step.plain, `step ${index + 1} plain`);
    const gc = object(step.gc, `step ${index + 1} gc`);
    if (plain.exitCode !== gc.exitCode) fail(`step ${index + 1} failed to build one way only`);
    return {
      step: count(step.step, 'step'),
      commit: string(step.commit, 'commit'),
      plainBytes: count(plain.profileBytes, 'plain.profileBytes'),
      gcBytes: count(gc.profileBytes, 'gc.profileBytes'),
      plainUnits: count(plain.units, 'plain.units'),
      gcUnits: count(gc.units, 'gc.units'),
    };
  });
  return {
    source,
    project: string(config.name, 'config.name'),
    repo: string(config.repo, 'config.repo'),
    command: command.map((arg, i) => string(arg, `config.command[${i}]`)).join(' '),
    profile: string(config.profile, 'config.profile'),
    keep: count(config.keep, 'config.keep'),
    cargo: string(provenance.cargo, 'provenance.cargo'),
    machine: string(machine.cpu, 'provenance.machine.cpu'),
    points,
  };
}

export const growths = SOURCES.map(({ path, json }) => parseGrowth(json, path));

/** What every published run shares, so one caption describes them all; an error if they differ. */
export function sharedSetup(runs: Growth[]): { steps: number; command: string; profile: string; keep: number } {
  const [first, ...rest] = runs;
  if (!first) throw new Error('no benchmark runs to show');
  const setup = { steps: first.points.length, command: first.command, profile: first.profile, keep: first.keep };
  for (const run of rest) {
    const other = { steps: run.points.length, command: run.command, profile: run.profile, keep: run.keep };
    if (JSON.stringify(other) !== JSON.stringify(setup))
      throw new Error(`${run.source} was run differently from ${first.source}`);
  }
  return setup;
}

export const setup = sharedSetup(growths);

/**
 * The sizes after the last commit shown, and the clean build's: plain Cargo's build directory after
 * the first commit, built from scratch.
 */
export function finalSizes(run: Growth): { cleanBytes: number; plainBytes: number; gcBytes: number } {
  const last = run.points.at(-1)!;
  return { cleanBytes: run.points[0]!.plainBytes, plainBytes: last.plainBytes, gcBytes: last.gcBytes };
}

/** Whether cargo gc's build directory ended nearer the clean build's size than plain Cargo's. */
export function staysNearClean(run: Growth): boolean {
  const { cleanBytes, plainBytes, gcBytes } = finalSizes(run);
  return gcBytes - cleanBytes < plainBytes - gcBytes;
}

/** The fraction of the plain build directory that cargo gc saved after the last commit shown. */
export function saving(run: Growth): number {
  const { plainBytes, gcBytes } = finalSizes(run);
  return plainBytes === 0 ? 0 : (plainBytes - gcBytes) / plainBytes;
}

export function gib(bytes: number): string {
  return `${(bytes / 2 ** 30).toFixed(1)} GiB`;
}

/** The README's results table, from the same runs. */
export function readmeTable(runs: Growth[]): string {
  const rows = runs.map((run) => {
    const { cleanBytes, plainBytes, gcBytes } = finalSizes(run);
    return `| [${run.project}](${run.repo}) | ${gib(cleanBytes)} | ${gib(plainBytes)} | ${gib(gcBytes)} | ${(saving(run) * 100).toFixed(1)}% | [data](${run.source}) |`;
  });
  return [
    `| Project | Clean build | \`cargo build\` | \`cargo gc build\` | Less | |`,
    `|---|--:|--:|--:|--:|---|`,
    ...rows,
  ].join('\n');
}
