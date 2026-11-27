/**
 * The benchmark the page shows: a build directory across a project's real dependency updates,
 * with plain Cargo and with cargo gc. Read from bench/results, as bench/target-growth.ts wrote it.
 */
import raw from '../../../bench/results/2026-11-27-bat.json' with { type: 'json' };

export const RESULTS_PATH = 'bench/results/2026-11-27-bat.json';

export interface Point {
  step: number;
  commit: string;
  plainBytes: number;
  gcBytes: number;
  plainUnits: number;
  gcUnits: number;
}

export interface Growth {
  project: string;
  repo: string;
  profile: string;
  keep: number;
  cargo: string;
  machine: string;
  points: Point[];
}

function fail(why: string): never {
  throw new Error(`${RESULTS_PATH}: ${why}`);
}

function object(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${what} is not an object`);
  return value as Record<string, unknown>;
}

function string(value: unknown, what: string): string {
  if (typeof value !== 'string' || value === '') fail(`${what} is not a string`);
  return value;
}

function count(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) fail(`${what} is not a count`);
  return value;
}

/** The benchmark, or an error naming what is wrong with it: the page shows nothing it cannot read. */
export function parseGrowth(json: unknown): Growth {
  const results = object(json, 'the results');
  if (results.schemaVersion !== 1) fail(`schemaVersion ${String(results.schemaVersion)} is not 1`);
  const config = object(results.config, 'config');
  const provenance = object(results.provenance, 'provenance');
  const machine = object(provenance.machine, 'provenance.machine');
  if (!Array.isArray(results.steps) || results.steps.length === 0) fail('there are no steps');
  const points = results.steps.map((value, index): Point => {
    const step = object(value, `step ${index + 1}`);
    const plain = object(step.plain, `step ${index + 1} plain`);
    const gc = object(step.gc, `step ${index + 1} gc`);
    if (plain.exitCode !== 0 || gc.exitCode !== 0) fail(`step ${index + 1} failed to build`);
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
    project: string(config.name, 'config.name'),
    repo: string(config.repo, 'config.repo'),
    profile: string(config.profile, 'config.profile'),
    keep: count(config.keep, 'config.keep'),
    cargo: string(provenance.cargo, 'provenance.cargo'),
    machine: string(machine.cpu, 'provenance.machine.cpu'),
    points,
  };
}

export const growth = parseGrowth(raw);

export function gib(bytes: number): string {
  return `${(bytes / 2 ** 30).toFixed(1)} GiB`;
}
