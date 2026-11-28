---
name: cargo-gc
description: Run Cargo commands through cargo gc, so Rust build directories stop growing with every dependency, feature and toolchain change. Use whenever you build, test, check, lint or run a Rust project with Cargo, and when a target/ directory takes too much disk.
---

# cargo gc

`cargo gc <command>` runs any Cargo command unchanged (same output, colors, progress bar and
exit code), then removes the build artifacts in its build directory that the current
`Cargo.lock` and toolchain can no longer use, and those no recent generation of builds used. Removing an artifact only ever costs a rebuild: Cargo rebuilds what is missing.

## Run Cargo through it

Put `cargo gc` in front of the Cargo commands you run:

```sh
cargo gc build
cargo gc test
cargo gc clippy --all-targets -- -D warnings
cargo gc nextest run
cargo gc +nightly build        # toolchain overrides go right after gc
cargo gc run -p app -- --flag  # everything after the command is Cargo's, as usual
```

cargo-gc's own options go before the Cargo command: `cargo gc --keep 4 build`. A project
sets them for everyone in `.cargo/config.toml`, and a person for every project in
`~/.cargo/config.toml`:

```toml
[gc]
keep = 4
max-size = "20G"
```

`CARGO_GC_KEEP` and `CARGO_GC_MAX_SIZE` override config files, and flags override both.

After a command, cargo-gc prints one line when it removed something, such as
`Collected 7 stale units and 2 incremental caches, 14.0MiB in target/debug`. It is not an
error, and it does not change the command's exit code.

## Free space

- `cargo gc` with no command collects the current workspace's build directory without building.
- Do not reach for `cargo clean` to free space: it removes what the next build needs.
- In a build directory that grew before cargo-gc, run the commands the project uses through
  it once, then remove what none of them used:

  ```sh
  cargo gc build && cargo gc test --no-run && cargo gc clippy --all-targets
  cargo gc --unused --dry-run   # what would go, and how much
  cargo gc --unused
  ```

- `--max-size 20G` also removes the oldest generations while a profile directory is over 20G.
  It never removes the newest generation, or anything the last run used: a build that needs
  more than the cap stays over it.

## In GitHub Actions

Install it with the action, and run Cargo through it in later steps:

```yaml
- uses: leostera/cargo-gc@main
  with:
    cache-target: true # cache target/ between runs, collected by cargo gc
- run: cargo gc test --locked
```

`max-size` (like `4G`) also caps each profile directory; `cache-key` separates matrix entries
that share a job. Do not also cache `target/` with another action.

## Know what it does not do

- It collects one build directory: the workspace's, as `cargo metadata` reports it (`target/`
  unless `CARGO_TARGET_DIR`, `build.target-dir` or `build.build-dir` say otherwise). Each Git
  worktree has its own `target/` unless they share one.
- Builds that do not go through cargo gc still count as used when it next runs, but
  artifacts that only they use age out. rust-analyzer's `cargo check` is the usual one.
- If it warns that Cargo built units its log did not name, it removed nothing. Report the
  warning with `cargo --version`; do not work around it.
