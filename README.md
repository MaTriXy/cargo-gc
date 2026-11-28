# cargo-gc

Generational garbage collection for Cargo build directories.

`cargo gc build` runs `cargo build`, then removes the build artifacts your dependencies have
moved on from, and those no recent generation of builds used. `target/` stops growing with every dependency bump, feature change and
toolchain update, and what you build next stays fresh. On macOS, Linux and Windows.

```sh
cargo install --git https://github.com/leostera/cargo-gc --locked
cargo gc build
```

Or with Homebrew, which builds it from main until the first release:

```sh
brew tap leostera/cargo-gc https://github.com/leostera/cargo-gc
brew install --HEAD leostera/cargo-gc/cargo-gc
```

Across [bat](https://github.com/sharkdp/bat)'s last 24 dependency updates, `target/debug` grew
to 6.6 GiB with `cargo build`, and held 2.8 GiB with `cargo gc build`
([chart](https://cargo-gc.leostera.dev), [method](bench/README.md),
[data](bench/results/2026-11-27-bat.json)).

To set it up with a coding agent, ask it to read https://cargo-gc.leostera.dev/llms.txt.

## Why

Cargo names every compilation unit with a hash of how it was built. Bump a dependency, flip a
feature or change `RUSTFLAGS`, and the units it touches get new hashes; the old ones stay on
disk forever. One 15GB project here had 28 builds of the same binary in `target/debug`. The
only built-in remedy, `cargo clean`, removes everything, including what the next build needs.

## Use

Put `cargo gc` in front of any Cargo command:

```sh
cargo gc build --release
cargo gc test
cargo gc clippy --all-targets
cargo gc nextest run
```

The command runs as usual, with the same output, colors, progress bar and exit code. After it,
cargo-gc removes what is stale and prints one line when it does:

```
   Collected 7 stale units and 2 incremental caches, 14.0MiB in target/debug
```

`cargo gc` on its own collects the current workspace's build directory without building.

To reclaim space right away in a build directory that grew before cargo-gc, run the commands
you use through it once, then remove whatever none of them used:

```sh
cargo gc build && cargo gc test --no-run && cargo gc clippy --all-targets
cargo gc --unused --dry-run   # see what would go
cargo gc --unused
```

## Options

Options go before the Cargo command; everything after it is Cargo's.

| Option | | |
|---|---|---|
| `-k, --keep <N>` | Keep artifacts for N generations after their last use. | `CARGO_GC_KEEP`, default 8 |
| `--max-size <SIZE>` | Past SIZE per profile directory (like `20G`), also remove the oldest generations, never the newest. | `CARGO_GC_MAX_SIZE` |
| `-u, --unused` | Also remove what no command run through cargo gc has used yet. | |
| `-n, --dry-run` | Show what would be removed; change nothing. | |
| `-v, --verbose` | List every artifact removed. | |

## GitHub Actions

```yaml
- uses: actions/checkout@v4
- uses: leostera/cargo-gc@main
  with:
    cache-target: true # restore target/ from this job's last run, save it at the end
    max-size: 4G       # optional: also cap each profile directory
- run: cargo gc test --locked
```

The action builds cargo-gc on the first run for each runner OS and caches the binary. With
`cache-target`, each run restores the newest build directory the job saved, and saves its own
when the job succeeds. Run Cargo through `cargo gc`, and the cache stays the size of what
recent runs used instead of growing with every dependency bump. Give matrix entries or
toolchains that share a job their own `cache-key`, and point `target-dir` elsewhere if the
build directory is not `target`. If you also use Swatinem/rust-cache, set its
`cache-targets: false`, as it caches and prunes `target/` its own way.

## How it works

**Which units a build uses.** While planning a build, Cargo checks every unit in the graph,
fresh or not. With `CARGO_LOG=cargo::compiler::fingerprint[prepare_target]=debug`, it logs
each unit's fingerprint path to stderr. cargo-gc sets that, reads Cargo's stderr, and removes
those lines before they reach you. On macOS and Linux, Cargo's stderr is a pseudo-terminal, so
colors and progress bars behave as they do without cargo-gc. On Windows, it is a pipe, and
cargo-gc tells Cargo what a console would: colors, a progress bar, and its width. Units that builds outside cargo-gc wrote since it last looked
count as used too.

**Outdated units.** Cargo builds against what `Cargo.lock` says. A unit built from a package
version no lock file lists any more, or by a toolchain no build uses any more, is only used
again if an old lock file comes back, and so is everything built on it. After every run,
cargo-gc removes those: the old version of a bumped dependency, every crate built on it,
workspace crates included, and their incremental caches, whatever `--keep` says. It reads this
from what Cargo already writes: its log names each unit's package and version, each unit's
fingerprint names the rustc that built it and the units it was built on, and the lock files
are those above the packages a run built from source. What it cannot read, it leaves to
generations. Replaying 61 consecutive commits of
[nushell](https://github.com/nushell/nushell), `target/debug` ended at 6.9 GiB through
cargo-gc, and never went above 8.6 GiB, against 32.0 GiB with plain Cargo; a clean build takes
6.1 GiB.

**Generations.** This borrows the generational store from
[oxc_cache](https://github.com/oxc-project/oxc/pull/30098): every artifact carries the newest
generation that used it, and collection drops what no generation in the last `--keep` used,
then whole generations, oldest first, while a profile directory is over `--max-size`. The
current generation is always kept.

A generation is a run that used a unit no earlier run used. New hashes are what grow a build
directory, so they are what ages artifacts: recompiling after an edit, or switching between
configurations cargo-gc has already seen, ages nothing. Generations collect what outdated
units do not cover, like the units of a feature or `RUSTFLAGS` no recent generation used.

**Object files of earlier compiles.** On macOS, debug builds keep each codegen unit's object
file next to a unit's outputs, for debuggers and backtraces (`split-debuginfo=unpacked`), and
with incremental compilation rustc names them per invocation and never deletes the old ones.
So every recompile after a source change leaves another full set of objects in a unit that is
still in use: in [nushell](https://github.com/nushell/nushell), 46 commits that only changed
source grew `target/debug` by 5.9 GiB without adding a unit; with cargo gc, by none. cargo-gc
removes the sets of earlier invocations from every unit it keeps, as soon as a later one
finished. A set is current when one of its objects was written after the unit's last compile
started; when that cannot be told, everything is kept.

**Safety.** The worst a removal can do is cost a rebuild: Cargo checks every unit's
fingerprint, and rebuilds whatever is missing.

- Artifacts are removed only while cargo-gc holds Cargo's locks on the profile directory, and
  never while Cargo is building in it. Each unit is moved out in one rename, its fingerprint
  first, so Cargo never sees half a unit.
- Only units and incremental caches it recognizes are touched, and inside units it keeps,
  only object files of earlier rustc invocations: never uplifted binaries, `target/doc`, or
  anything else in `target/`.
- What cargo-gc knows is kept in `<profile>/.cargo-gc/`. If that is lost or unreadable,
  cargo-gc starts over: it adopts what is on disk and removes nothing until it has seen
  generations of its own.

Both build directory layouts are supported: `build/<package>/<hash>/` in newer Cargo, and
`.fingerprint/`, `deps/` and `build/<package>-<hash>/` in older ones.

## Overhead

A no-op `cargo build --locked` of nushell, with 917 units and 6.9 GiB in `target/debug`, takes
952ms through cargo-gc against 945ms without (medians of 60 runs each, in 4 alternating
rounds, on an Apple M4 Pro with 12 cores, with other processes busy). A run that built no new
units lists the profile directory and reads a few files; after one that did, cargo-gc also
reads the fingerprint of every unit. Any build that compiles something hides it.

## Limitations

- On Windows, programs that `cargo run` and `cargo test` start see a pipe for stderr, not a
  console, and `--max-size` counts file lengths rather than allocated space.
- It relies on the wording of one Cargo debug log line. If a Cargo release changes it,
  cargo-gc warns that it saw no units, and removes nothing.
- Units that only commands outside cargo-gc use, and that those commands do not rebuild, age
  out and are rebuilt when next needed. The usual case is rust-analyzer's `cargo check`; give
  it its own directory with `"rust-analyzer.cargo.targetDir": true`, or run its check through
  `cargo gc` with `rust-analyzer.check.overrideCommand`.
- A binary built before a crate it uses was recompiled, and not rebuilt since, loses the
  debug info of that crate's code, as its objects go: rebuild it to debug it.
- Switching to a branch whose `Cargo.lock` differs removes what only the other lock file can
  use, so switching back rebuilds it. Give a long-lived branch its own worktree.
- Building one target directory with two toolchains, say stable and nightly, removes what the
  other one built on each switch. Give the second toolchain its own `--target-dir`.
- Units built before cargo-gc tracked a directory have no known package version, so only
  generations and `--unused` remove them.
- An incremental cache counts as used when rustc writes it. A crate that is not recompiled
  for `--keep` generations loses its cache, and compiles once from scratch when next edited.
  rustc's cache names cannot be traced to units, so a crate keeps as many caches as it has
  units left, the newest: when two crates share a name, a wrong guess costs the same.
- The `cargo-gc` name on crates.io is held by a placeholder, so install from Git.

## License

MIT
