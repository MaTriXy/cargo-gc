#!/usr/bin/env bun
/**
 * How big does a build directory get as a project takes its real dependency updates, with
 * plain Cargo and with cargo gc?
 *
 * Replays a project's last commits that changed Cargo.lock, oldest first. At each, it runs
 * the same Cargo command twice, in separate target directories: plain (`cargo <command>`)
 * and through cargo gc (`cargo-gc gc <command>`, as Cargo runs it). After each, it records
 * the profile directory's size on disk, how many units it holds, and how long the command
 * took. Results are written after every step, so an interrupted run still leaves data.
 *
 *   bun bench/target-growth.ts --repo https://github.com/sharkdp/bat --steps 24
 */
import { mkdirSync, readdirSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { cpus, totalmem, release, platform, arch } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

export const schemaVersion = 1;

export interface Measurement {
  exitCode: number;
  seconds: number;
  /** Bytes allocated to the profile directory, as `du -sk` counts them. */
  profileBytes: number;
  /** Units in the profile directory: `build/<package>/<hash>/` directories. */
  units: number;
}

export interface Step {
  step: number;
  commit: string;
  committedAt: string;
  subject: string;
  plain: Measurement;
  gc: Measurement;
}

export interface Results {
  schemaVersion: typeof schemaVersion;
  generatedAt: string;
  question: string;
  config: Config;
  provenance: {
    cargoGc: { version: string; commit: string; dirty: boolean };
    cargo: string;
    rustc: string;
    machine: { model: string; cpu: string; cores: number; memoryBytes: number; os: string };
    project: { repo: string; commits: number };
  };
  notes: string[];
  steps: Step[];
}

interface Config {
  name: string;
  repo: string;
  steps: number;
  command: string[];
  profile: string;
  keep: number;
  cargo: string;
  cargoGc: string;
  work: string;
}

function parseConfig(argv: string[]): Config {
  const { values } = parseArgs({
    args: argv,
    options: {
      repo: { type: "string" },
      name: { type: "string" },
      steps: { type: "string", default: "24" },
      command: { type: "string", default: "build --locked" },
      profile: { type: "string", default: "debug" },
      keep: { type: "string", default: "8" },
      cargo: { type: "string", default: "cargo" },
      "cargo-gc": { type: "string", default: resolve(import.meta.dir, "../target/release/cargo-gc") },
      work: { type: "string", default: "/tmp/cargo-gc-bench" },
    },
  });
  if (!values.repo) throw new Error("--repo <git url> is required");
  const positive = (flag: string, text: string) => {
    const value = Number(text);
    if (!Number.isInteger(value) || value < 1) throw new Error(`--${flag} must be a positive integer, not ${text}`);
    return value;
  };
  return {
    name: values.name ?? values.repo.replace(/\.git$/, "").split("/").at(-1)!,
    repo: values.repo,
    steps: positive("steps", values.steps!),
    command: values.command!.split(/\s+/).filter(Boolean),
    profile: values.profile!,
    keep: positive("keep", values.keep!),
    cargo: values.cargo!,
    cargoGc: resolve(values["cargo-gc"]!),
    work: resolve(values.work!),
  };
}

function run(command: string[], options: { cwd?: string; env?: Record<string, string> } = {}) {
  const started = performance.now();
  const result = Bun.spawnSync(command, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode,
    seconds: (performance.now() - started) / 1000,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}

function output(command: string[], cwd?: string): string {
  const result = run(command, { cwd });
  if (result.exitCode !== 0) throw new Error(`${command.join(" ")} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

function profileBytes(profile: string): number {
  if (!existsSync(profile)) return 0;
  const kib = Number(output(["du", "-sk", profile]).split(/\s+/)[0]);
  if (!Number.isFinite(kib)) throw new Error(`du -sk ${profile} printed no size`);
  return kib * 1024;
}

function units(profile: string): number {
  const build = join(profile, "build");
  if (!existsSync(build)) return 0;
  return readdirSync(build, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readdirSync(join(build, entry.name)).filter((name) => /^[0-9a-f]{16}$/.test(name)).length)
    .reduce((sum, count) => sum + count, 0);
}

function machine(): Results["provenance"]["machine"] {
  const sysctl = (key: string) => (platform() === "darwin" ? output(["sysctl", "-n", key]) : "");
  return {
    model: sysctl("hw.model"),
    cpu: cpus()[0]?.model ?? "",
    cores: cpus().length,
    memoryBytes: totalmem(),
    os: `${platform()} ${release()} ${arch()}`,
  };
}

function save(file: string, results: Results) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(results, null, 2) + "\n");
  renameSync(`${file}.tmp`, file);
}

/** One `git log --format=%H%x09%cI%x09%s` line. */
function parseCommit(line: string): { commit: string; committedAt: string; subject: string } {
  const [commit, committedAt, ...subject] = line.split("\t");
  if (!commit || !committedAt) throw new Error(`unexpected git log line: ${line}`);
  return { commit, committedAt, subject: subject.join("\t") };
}

function main() {
  const config = parseConfig(Bun.argv.slice(2));
  const root = resolve(import.meta.dir, "..");
  const checkout = join(config.work, config.name);
  if (!existsSync(checkout)) output(["git", "clone", "--quiet", config.repo, checkout]);
  const head = output(["git", "rev-parse", "origin/HEAD"], checkout);
  const commits = output(
    ["git", "log", "--first-parent", "--reverse", `-n${config.steps}`, "--format=%H%x09%cI%x09%s", head, "--", "Cargo.lock"],
    checkout,
  )
    .split("\n")
    .map(parseCommit);
  // `git log -n --reverse` limits first, so these are the latest commits, oldest first.

  const targets = { plain: join(config.work, `${config.name}-target-plain`), gc: join(config.work, `${config.name}-target-gc`) };
  for (const target of Object.values(targets)) {
    if (existsSync(target)) throw new Error(`${target} exists; remove it for a fresh run`);
  }
  const logs = join(config.work, `${config.name}-logs`);
  mkdirSync(logs, { recursive: true });

  const generatedAt = new Date().toISOString();
  const file = join(root, "bench/results", `${generatedAt.slice(0, 10)}-${config.name}.json`);
  const results: Results = {
    schemaVersion,
    generatedAt,
    question: `How big does ${config.profile}/ get across ${config.name}'s last ${commits.length} dependency updates, with plain Cargo and with cargo gc?`,
    // The binary relative to this repository, so results name no local home directory.
    config: { ...config, cargoGc: relative(root, config.cargoGc) },
    provenance: {
      cargoGc: {
        version: output([config.cargoGc, "gc", "--version"]),
        commit: output(["git", "rev-parse", "HEAD"], root),
        dirty: output(["git", "status", "--porcelain", "--", "crates", "Cargo.lock"], root) !== "",
      },
      cargo: output([config.cargo, "--version"]),
      rustc: output(["rustc", "--version"]),
      machine: machine(),
      project: { repo: config.repo, commits: commits.length },
    },
    notes: [
      "Each step checks out a commit that changed Cargo.lock on the first-parent history, then runs the command once plain and once through cargo gc, each in its own target directory, one after the other.",
      "Sizes are allocated bytes (du -sk) of the profile directory, after the command. Units are build/<package>/<hash>/ directories (Cargo's split layout).",
      "Times are wall-clock seconds of one run each, not repeated; they include compilation and, for cargo gc, its collection.",
      `cargo gc keeps artifacts for ${config.keep} generations after their last use (CARGO_GC_KEEP).`,
    ],
    steps: [],
  };

  for (const [index, { commit, committedAt, subject }] of commits.entries()) {
    output(["git", "checkout", "--quiet", "--detach", "--force", commit], checkout);
    const measure = (kind: "plain" | "gc", command: string[]): Measurement => {
      const result = run(command, {
        cwd: checkout,
        // CARGO is what Cargo sets for a subcommand: the Cargo cargo-gc runs.
        env: {
          CARGO: config.cargo,
          CARGO_TARGET_DIR: targets[kind],
          CARGO_GC_KEEP: String(config.keep),
          CARGO_TERM_COLOR: "never",
        },
      });
      writeFileSync(join(logs, `${String(index + 1).padStart(2, "0")}-${kind}.log`), result.stderr);
      const profile = join(targets[kind], config.profile);
      return { exitCode: result.exitCode, seconds: result.seconds, profileBytes: profileBytes(profile), units: units(profile) };
    };
    const plain = measure("plain", [config.cargo, ...config.command]);
    const gc = measure("gc", [config.cargoGc, "gc", ...config.command]);
    results.steps.push({ step: index + 1, commit, committedAt, subject, plain, gc });
    save(file, results);
    const gib = (bytes: number) => (bytes / 2 ** 30).toFixed(2);
    console.log(
      `${index + 1}/${commits.length} ${commit.slice(0, 8)} ` +
        `plain ${gib(plain.profileBytes)}GiB ${plain.units}u ${plain.seconds.toFixed(1)}s exit ${plain.exitCode} | ` +
        `gc ${gib(gc.profileBytes)}GiB ${gc.units}u ${gc.seconds.toFixed(1)}s exit ${gc.exitCode}  ${subject}`,
    );
  }
  console.log(`wrote ${file}`);
}

if (import.meta.main) main();
