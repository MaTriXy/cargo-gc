# Benchmarks

## Target growth

**Question.** How big does a build directory get as a project's history moves forward, with
plain Cargo and with cargo gc?

**Baseline.** Plain `cargo build`, the same Cargo, in its own target directory.

**Method.** `target-growth.ts` clones a project and replays its last N commits on the
first-parent history, oldest first: those that changed `Cargo.lock` (`--commits lockfile`, the
default), or every one (`--commits all`), as working on the project does. At each commit it
runs the command
once plain (`cargo build --locked`) and once through cargo gc (`cargo-gc gc build --locked`,
as Cargo runs it), each in its own target directory, one after the other. After each
command it records:

- the profile directory's allocated size (`du -sk`), and how much of it is `incremental/`,
- what changed since the previous step: whether `Cargo.lock` did, and how many `Cargo.toml`,
- its units: `build/<package>/<hash>/` directories, in Cargo's split layout (1.100 and newer),
- the command's exit code and wall-clock time, from one run.

It writes `results/<date>-<project>.json` after every step, with the configuration, the
cargo-gc commit and whether its sources were dirty, the Cargo and rustc versions, and the
machine. Each step's Cargo output goes to `<work>/<project>-logs/`.

```sh
cargo build --release --locked
bun install --cwd bench
bun bench/target-growth.ts --repo https://github.com/sharkdp/bat --commits all --steps 50 --cargo "$(command -v cargo)"
```

Each step checks out the commit with its submodules. Cargo runs in the workspace's directory, `--dir` (default `.`; `codex-rs` for codex), with
whatever toolchain the project pins there, as rustup picks it, and each step records its
`rustc --version`. A run whose first commit does not build stops after it.

Flags: `--steps`, `--dir`, `--command` (default `build --locked`), `--profile` (default `debug`),
`--keep` (default 8), `--cargo`, `--cargo-gc` (default `target/release/cargo-gc`) and
`--work` (default `/tmp/cargo-gc-bench`, where the clone and both target directories go; a
run refuses to reuse target directories). A run stops, and says why in `stoppedEarly`, when
the work directory's disk has less than `--min-free-gib` (default 10) free: plain Cargo's
build directory can fill a disk.

**Machines.** The macOS runs are on an Apple M4 Pro with 12 cores, on APFS. The Linux runs
are on an AMD Ryzen Threadripper 2990WX with 64 threads, Ubuntu 26.04, on ext4. The Windows
runs are on Windows 11 in a 16-core virtual machine on that same computer, on NTFS, with Git
for Windows' `du`. Linux and Windows results are named `-linux` and `-windows`; macOS ones
have no suffix. Each run replays the last 50 commits as of the day it ran, so different
systems' runs of a project can cover different commits.

`bun bench/compiled.ts <work>/<project>-commits-logs` compares, step by step, the crates each
build compiled plain and through cargo gc, from the `Compiling` lines of their logs, and fails
if any step differs.

`results/2026-11-27-overhead-nushell.json` holds the hyperfine runs behind the README's
overhead numbers, with their provenance.

Results before `schemaVersion` 2 have no `commits`, `changes`, `incrementalBytes` or
`stoppedEarly`; they were all `--commits lockfile` runs. Before 3 they have no `dir` or per-step
`rustc`, and count units in the split layout only.

**Caveats.**

- One machine per system, one run. Sizes are deterministic for a given Cargo, system and
  project history; times are not: the cargo gc build always runs second, with warm caches,
  and the Linux and Windows runs shared one computer at the same time. Times are recorded
  only to show that no step rebuilt much more through cargo gc.
- Replaying commits covers dependency updates, manifest changes and source edits, as they
  happened. Toolchain updates, profile changes and switching branches also grow a build
  directory; they are not replayed here.
- A commit that fails to build both ways, as one whose lock file `--locked` refuses, is
  still a step: both directories are measured after it.
- Units are counted for the split layout only.

The runs in `SOURCES` (sites/cargo-gc.leostera.dev/src/growth.ts) back the table on
https://cargo-gc.leostera.dev and the one in the README, which
`bun run --cwd sites/cargo-gc.leostera.dev readme-table` prints. They are `--commits all`
runs, shown after their first `COMMITS` (50) steps, and must share their command, profile and
`--keep`, as one caption describes them. nushell's run went on to 61 steps, until the disk
was short of space. It ran cargo-gc a0393d2, the others 505db3d; the commit between them,
adb4512, only skips looking again at what has not changed since the last run.
