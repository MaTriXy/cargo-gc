# Benchmarks

## Target growth

**Question.** How big does a build directory get as a project's history moves forward, with
plain Cargo and with cargo gc?

**Baseline.** Plain `cargo build`, the same Cargo, in its own target directory.

**Method.** `target-growth.ts` clones a project and replays its last N commits on the
first-parent history, oldest first: those that changed `Cargo.lock` (`--commits lockfile`, the
default), or every one (`--commits all`), as working on the project does. At each commit it
runs the command once plain (`cargo build --locked`) and once through cargo gc (`cargo-gc gc
build --locked`, as Cargo runs it), one after the other, each in its own checkout and target
directory: plain in the clone, cargo gc in a worktree of it. Build scripts can write into the
sources, as rustdesk's writes `src/version.rs`; in one shared checkout, the second build's
writes made the first build compile rustdesk again at the next step. `bun run --cwd bench
test` checks that they no longer do. After each command it records:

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

Each step checks out the commit with its submodules. Cargo runs in the workspace's directory,
`--dir` (default `.`; `codex-rs` for codex), with whatever toolchain the project pins there,
as rustup picks it, or 1.100.0 where it pins none, and each step records its
`rustc --version`. A run whose first commit does not build stops after it.

Flags: `--steps`, `--dir`, `--command` (default `build --locked`), `--profile` (default
`debug`), `--keep` (default 8), `--cargo`, `--cargo-gc` (default `target/release/cargo-gc`)
and `--work` (default `/tmp/cargo-gc-bench`, where the clone and both target directories go; a
run refuses to reuse target directories). A run stops, and says why in `stoppedEarly`, when
the work directory's disk has less than `--min-free-gib` (default 10) free: plain Cargo's
build directory can fill a disk.

**Machines.** The macOS runs of the CLI tools are on an Apple M4 Pro with 12 cores, and those
of the larger projects on an Apple M1 Ultra with 20, both on APFS. The Linux runs are on an
AMD Ryzen Threadripper 2990WX with 64 threads, Ubuntu 26.04, on ext4; the larger projects run
in a container built from `linux.Dockerfile`, which has the system libraries they link, with
the work directory mounted from that ext4 file system and 32 build jobs each. The Windows runs
are on Windows 11 in a 16-core virtual machine on that same computer, on NTFS, with Git for
Windows' `du`. Linux and Windows results are named `-linux` and `-windows`; macOS ones have no
suffix. Each run replays the last 50 commits as of the day it ran, so different systems' runs
of a project can cover different commits. The larger projects build several at a time on each
machine, so their times say little.

**What some projects need.** The results record the command, not the environment, so this is
where the rest is. Every build of a project, plain and through cargo gc, had the same.

- codex links V8 that openai publishes with its releases, as its CI's `setup-rusty-v8` action
  does: `RUSTY_V8_ARCHIVE` and `RUSTY_V8_SRC_BINDING_PATH` point at the `rusty-v8-v152.2.0`
  release's archive and binding for the target, checked against the release's sums. All 50
  commits use V8 152.2.0.
- rustdesk links vpx, yuv, opus, aom and jpeg from vcpkg: `VCPKG_ROOT` holds vcpkg at
  `9e593bb`, the commit rustdesk's CI pins, with its `vcpkg.json` installed for `arm64-osx`,
  `x64-linux` or `x64-windows-static`.
- deno links with `-fuse-ld=lld` on macOS, and the Mac's Homebrew lld did not start, so Rust's
  own lld, from the toolchain's `gcc-ld`, was first on `PATH`.
- On macOS, GStreamer, NASM and yasm are from Homebrew. On Windows, LLVM (`LIBCLANG_PATH`),
  CMake, NASM, protoc, Strawberry Perl, Ninja, Python and GStreamer (`PKG_CONFIG_PATH`) are
  from winget, with 12 build jobs, as the CLI tools' runs went on beside them.
- `HELIX_DISABLE_AUTO_GRAMMAR_BUILD=1`, so helix's build does not fetch tree-sitter grammars.
- vaultwarden builds no database backend by default, so it runs `build --locked --features
  sqlite`, as its build script says to.
- warp's protobuf build runs `protoc`. On macOS, Homebrew's could not load its abseil library,
  so warp had protoc 30.2 from protobuf's release (`protoc-30.2-osx-aarch_64.zip`, sha256
  `92728c650f6cf2b6c37891ae04ef5bc2d4b5f32c5fbbd101eda623f90bb95f63`) through `PROTOC`.
- bun is not benchmarked: its build asks Cargo only for the crates to build, ninja runs rustc
  on each, and Cargo's target directory stays empty, so cargo gc has nothing to collect there.

`bun bench/compiled.ts <work>/<project>-commits-logs` compares, step by step, the crates each
build compiled plain and through cargo gc, from the `Compiling` lines of their logs, and fails
if any step differs.

`results/2026-11-27-overhead-nushell.json` holds the hyperfine runs behind the README's
overhead numbers, with their provenance.

Results before `schemaVersion` 2 have no `commits`, `changes`, `incrementalBytes` or
`stoppedEarly`; they were all `--commits lockfile` runs. Before 3 they have no `dir` or
per-step `rustc`, and count units in the split layout only.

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
