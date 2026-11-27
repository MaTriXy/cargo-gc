//! cargo-gc against real Cargo builds of a small workspace: an `app` binary that depends on a
//! `dep` library, whose `extra` feature changes both units' hashes.
//!
//! Tests use the Cargo that runs them, or `CARGO_GC_TEST_CARGO`, to check another version
//! (and so the other build directory layout), for example:
//! `CARGO_GC_TEST_CARGO=$(rustup which --toolchain 1.99.1 cargo) cargo test`.

#[cfg(unix)]
use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

struct Project {
    dir: tempfile::TempDir,
}

impl Project {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let project = Self { dir };
        project.write("Cargo.toml", "[workspace]\nmembers = [\"app\", \"dep\"]\nresolver = \"2\"\n");
        project.write(
            "app/Cargo.toml",
            "[package]\nname = \"app\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\ndep = { path = \"../dep\" }\n\n[features]\nextra = [\"dep/extra\"]\n",
        );
        project.write("app/src/main.rs", "fn main() {\n    println!(\"{}\", dep::value());\n}\n");
        project.write(
            "dep/Cargo.toml",
            "[package]\nname = \"dep\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[features]\nextra = []\n",
        );
        project
            .write("dep/src/lib.rs", "pub fn value() -> u32 {\n    if cfg!(feature = \"extra\") { 2 } else { 1 }\n}\n");
        project
    }

    fn path(&self) -> &Path {
        self.dir.path()
    }

    fn write(&self, relative: &str, content: &str) {
        let path = self.path().join(relative);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    fn profile(&self) -> PathBuf {
        self.path().join("target/debug")
    }

    fn command(&self, program: impl AsRef<std::ffi::OsStr>) -> Command {
        let mut command = Command::new(program);
        command
            .current_dir(self.path())
            .env("CARGO", cargo())
            .env("CARGO_TARGET_DIR", self.path().join("target"))
            .env("CARGO_TERM_COLOR", "never")
            .env_remove("CARGO_BUILD_BUILD_DIR")
            .env_remove("CARGO_LOG")
            .env_remove("CARGO_GC_KEEP")
            .env_remove("CARGO_GC_MAX_SIZE")
            .env_remove("RUSTFLAGS");
        command
    }

    fn cargo_gc(&self, args: &[&str]) -> Run {
        Run(self.command(env!("CARGO_BIN_EXE_cargo-gc")).arg("gc").args(args).output().unwrap())
    }

    fn cargo(&self, args: &[&str]) -> Run {
        Run(self.command(cargo()).args(args).output().unwrap())
    }

    /// How many units of `package` are on disk, in either layout.
    fn units(&self, package: &str) -> usize {
        let is_hash = |name: &str| name.len() == 16 && name.bytes().all(|b| b.is_ascii_hexdigit());
        let names = |dir: PathBuf| -> Vec<String> {
            fs::read_dir(dir)
                .map(|entries| entries.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect())
                .unwrap_or_default()
        };
        let split = names(self.profile().join("build").join(package)).into_iter().filter(|name| is_hash(name)).count();
        let flat = names(self.profile().join(".fingerprint"))
            .into_iter()
            .filter(|name| name.strip_prefix(package).and_then(|rest| rest.strip_prefix('-')).is_some_and(is_hash))
            .count();
        split + flat
    }
}

#[cfg(unix)]
impl Project {
    /// The rustc invocations whose object files each unit holds, by unit: object files are
    /// `<crate>[-<hash>].<cgu>.<invocation>.rcgu.o`, in a unit's `out/` or the shared `deps/`.
    fn object_invocations(&self) -> BTreeMap<String, BTreeSet<String>> {
        let mut units: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        let mut add = |unit: String, name: &str| {
            let Some(stem) = name.strip_suffix(".rcgu.o") else { return };
            let Some((_, invocation)) = stem.rsplit_once('.') else { return };
            units.entry(unit).or_default().insert(invocation.to_owned());
        };
        let files = |dir: PathBuf| -> Vec<String> {
            fs::read_dir(dir)
                .map(|entries| entries.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect())
                .unwrap_or_default()
        };
        for package in files(self.profile().join("build")) {
            for hash in files(self.profile().join("build").join(&package)) {
                for name in files(self.profile().join("build").join(&package).join(&hash).join("out")) {
                    add(format!("{package}/{hash}"), &name);
                }
            }
        }
        for name in files(self.profile().join("deps")) {
            let unit = name.split('.').next().unwrap_or_default().to_owned();
            add(unit, &name);
        }
        units
    }
}

fn cargo() -> PathBuf {
    std::env::var_os("CARGO_GC_TEST_CARGO")
        .or_else(|| std::env::var_os("CARGO"))
        .unwrap_or_else(|| "cargo".into())
        .into()
}

struct Run(Output);

impl Run {
    fn stderr(&self) -> String {
        String::from_utf8_lossy(&self.0.stderr).into_owned()
    }

    fn stdout(&self) -> String {
        String::from_utf8_lossy(&self.0.stdout).into_owned()
    }

    fn ok(self) -> Self {
        assert!(self.0.status.success(), "failed: {}\n{}", self.0.status, self.stderr());
        self
    }
}

#[test]
fn units_no_recent_generation_used_are_collected() {
    let project = Project::new();
    project.cargo_gc(&["--keep", "1", "build"]).ok();
    assert_eq!(project.units("dep"), 1);

    // New hashes for both crates: a new generation, after which the old units are stale.
    let run = project.cargo_gc(&["--keep", "1", "build", "--features", "extra"]).ok();
    assert!(run.stderr().contains("Collected"), "{}", run.stderr());
    assert_eq!(project.units("dep"), 1);
    assert_eq!(project.units("app"), 1);

    // What the last build used is all still there.
    let rebuild = project.cargo(&["build", "--features", "extra"]).ok();
    assert!(!rebuild.stderr().contains("Compiling"), "{}", rebuild.stderr());
}

#[test]
fn switching_between_known_configurations_ages_nothing() {
    let project = Project::new();
    project.cargo_gc(&["build"]).ok();
    project.cargo_gc(&["build", "--features", "extra"]).ok();
    for _ in 0..3 {
        project.cargo_gc(&["--keep", "1", "build"]).ok();
        project.cargo_gc(&["--keep", "1", "build", "--features", "extra"]).ok();
    }
    assert_eq!(project.units("dep"), 2);
    let status = project.cargo_gc(&["--dry-run", "--keep", "2"]).ok();
    assert!(status.stderr().contains("generation 2"), "{}", status.stderr());
}

#[test]
fn cargo_output_is_unchanged_and_the_log_never_shows() {
    let project = Project::new();
    let run = project.cargo_gc(&["run"]).ok();
    let stderr = run.stderr();
    assert!(stderr.contains("Compiling dep"), "{stderr}");
    for leak in ["fingerprint", "Caused by", "DEBUG", " INFO "] {
        assert!(!stderr.contains(leak), "{leak:?} leaked:\n{stderr}");
    }
    assert_eq!(run.stdout(), "1\n");
}

#[test]
fn a_cargo_log_the_person_asked_for_is_shown() {
    let project = Project::new();
    let run = Run(project
        .command(env!("CARGO_BIN_EXE_cargo-gc"))
        .args(["gc", "build"])
        .env("CARGO_LOG", "cargo::compiler::fingerprint=info")
        .output()
        .unwrap())
    .ok();
    assert!(run.stderr().contains("fingerprint"), "{}", run.stderr());
}

#[test]
fn cargo_failures_exit_the_same_way() {
    let project = Project::new();
    project.write("dep/src/lib.rs", "pub fn value() -> u32 { nope }\n");
    let run = project.cargo_gc(&["build"]);
    assert_eq!(run.0.status.code(), Some(101), "{}", run.stderr());
    assert!(run.stderr().contains("error"), "{}", run.stderr());
}

#[test]
fn nothing_is_removed_while_cargo_holds_the_build_directory() {
    let project = Project::new();
    project.cargo_gc(&["build"]).ok();
    project.cargo_gc(&["build", "--features", "extra"]).ok();
    assert_eq!(project.units("dep"), 2);

    let lock = File::options().read(true).write(true).open(project.profile().join(".cargo-lock")).unwrap();
    lock.lock().unwrap();
    let busy = project.cargo_gc(&["--keep", "1"]).ok();
    assert!(busy.stderr().contains("Skipped"), "{}", busy.stderr());
    assert_eq!(project.units("dep"), 2);

    drop(lock);
    let collected = project.cargo_gc(&["--keep", "1"]).ok();
    assert!(collected.stderr().contains("Collected"), "{}", collected.stderr());
    assert_eq!(project.units("dep"), 1);
}

#[test]
fn a_dry_run_changes_nothing() {
    let project = Project::new();
    project.cargo_gc(&["build"]).ok();
    project.cargo_gc(&["build", "--features", "extra"]).ok();
    let state = project.profile().join(".cargo-gc/state.json");
    let before = fs::read(&state).unwrap();

    let dry = project.cargo_gc(&["--dry-run", "--keep", "1"]).ok();
    assert!(dry.stderr().contains("Would remove dep-"), "{}", dry.stderr());
    assert_eq!(project.units("dep"), 2);
    assert_eq!(fs::read(&state).unwrap(), before);
}

#[test]
fn builds_outside_cargo_gc_count_as_use_when_they_write_units() {
    let project = Project::new();
    project.cargo_gc(&["build"]).ok();
    // Plain Cargo builds new units; cargo-gc sees them written since it last looked.
    project.cargo(&["build", "--features", "extra"]).ok();
    project.cargo_gc(&["--keep", "1"]).ok();
    assert_eq!(project.units("dep"), 1);
    let rebuild = project.cargo(&["build", "--features", "extra"]).ok();
    assert!(!rebuild.stderr().contains("Compiling"), "{}", rebuild.stderr());
}

#[test]
fn a_size_cap_drops_the_oldest_generations_first() {
    let project = Project::new();
    project.cargo_gc(&["build"]).ok();
    project.cargo_gc(&["build", "--features", "extra"]).ok();
    let run = project.cargo_gc(&["--max-size", "1", "--keep", "100"]).ok();
    assert!(run.stderr().contains("Collected"), "{}", run.stderr());
    // The newest generation stays, whatever the cap.
    let rebuild = project.cargo(&["build", "--features", "extra"]).ok();
    assert!(!rebuild.stderr().contains("Compiling"), "{}", rebuild.stderr());
}

#[test]
fn unused_removes_what_no_tracked_command_used_and_nothing_else() {
    let project = Project::new();
    // Built before cargo-gc: two configurations.
    project.cargo(&["build"]).ok();
    project.cargo(&["build", "--features", "extra"]).ok();
    assert_eq!(project.units("dep"), 2);

    // Before any tracked command, nothing counts as unused.
    project.cargo_gc(&["--unused"]).ok();
    assert_eq!(project.units("dep"), 2);

    project.cargo_gc(&["build"]).ok();
    let run = project.cargo_gc(&["--unused", "-v"]).ok();
    assert!(run.stderr().contains("never used since tracked"), "{}", run.stderr());
    assert_eq!(project.units("dep"), 1);
    let rebuild = project.cargo(&["build"]).ok();
    assert!(!rebuild.stderr().contains("Compiling"), "{}", rebuild.stderr());
}

/// In a terminal, Cargo's stderr goes through a pseudo-terminal: Cargo still sees a terminal,
/// so it colors its output, and the log lines are still removed.
#[cfg(unix)]
#[test]
fn in_a_terminal_cargo_still_colors_its_output() {
    use std::io::Read;
    use std::os::fd::{FromRawFd, OwnedFd};
    use std::process::Stdio;

    let project = Project::new();
    let (mut primary, mut secondary) = (-1, -1);
    // SAFETY: valid pointers; a null name, termios and size are allowed.
    let opened = unsafe {
        libc::openpty(&mut primary, &mut secondary, std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut())
    };
    assert_eq!(opened, 0, "openpty failed");
    // SAFETY: openpty returned two open descriptors that nothing else owns.
    let (primary, secondary) = unsafe { (File::from_raw_fd(primary), OwnedFd::from_raw_fd(secondary)) };

    let mut command = project.command(env!("CARGO_BIN_EXE_cargo-gc"));
    command.args(["gc", "build"]).env_remove("CARGO_TERM_COLOR").stderr(Stdio::from(secondary));
    let mut child = command.spawn().unwrap();
    drop(command);
    let reader = std::thread::spawn(move || {
        let mut primary = primary;
        let mut out = Vec::new();
        let mut buffer = [0u8; 4096];
        // Reading fails with EIO once nothing has the secondary side open.
        while let Ok(read @ 1..) = primary.read(&mut buffer) {
            out.extend_from_slice(&buffer[..read]);
        }
        String::from_utf8_lossy(&out).into_owned()
    });
    assert!(child.wait().unwrap().success());
    let stderr = reader.join().unwrap();
    assert!(stderr.contains("\x1b["), "no colors: {stderr:?}");
    assert!(stderr.contains("Compiling"), "{stderr:?}");
    for leak in ["fingerprint", "Caused by", "DEBUG"] {
        assert!(!stderr.contains(leak), "{leak:?} leaked: {stderr:?}");
    }
}

/// With incremental compilation and `split-debuginfo=unpacked`, both macOS's defaults for debug
/// builds, every recompile leaves the previous invocation's object files in the unit. cargo gc removes those, keeps the
/// current ones, and the program still builds and runs.
#[cfg(unix)]
#[test]
fn object_files_of_earlier_compiles_are_collected() {
    let project = Project::new();
    let unpacked = |program: PathBuf, args: &[&str]| {
        Run(project
            .command(program)
            .args(args)
            .env("CARGO_PROFILE_DEV_SPLIT_DEBUGINFO", "unpacked")
            .env("CARGO_INCREMENTAL", "1")
            .output()
            .unwrap())
    };
    let gc = || PathBuf::from(env!("CARGO_BIN_EXE_cargo-gc"));
    unpacked(cargo(), &["build"]).ok();
    project.write("app/src/main.rs", "fn main() {\n    println!(\"{}\", dep::value() * 10);\n}\n");
    project.write("dep/src/lib.rs", "pub fn value() -> u32 {\n    if cfg!(feature = \"extra\") { 3 } else { 4 }\n}\n");
    unpacked(cargo(), &["build"]).ok();
    let before = project.object_invocations();
    let accumulated = before.values().filter(|invocations| invocations.len() > 1).count();
    if accumulated == 0 {
        // rustc deletes earlier objects on this platform, or names them all alike.
        if cfg!(target_os = "macos") {
            panic!("macOS rustc should leave earlier objects: {before:?}");
        }
        return;
    }

    let dry = unpacked(gc(), &["gc", "--dry-run"]).ok();
    assert!(dry.stderr().contains("superseded object file"), "{}", dry.stderr());
    assert_eq!(project.object_invocations(), before);

    let collected = unpacked(gc(), &["gc", "build"]).ok();
    assert!(collected.stderr().contains("superseded object file"), "{}", collected.stderr());
    let after = project.object_invocations();
    assert_eq!(after.keys().collect::<Vec<_>>(), before.keys().collect::<Vec<_>>(), "a unit lost all its objects");
    for (unit, invocations) in &after {
        assert_eq!(invocations.len(), 1, "{unit} still has objects of {invocations:?}");
        assert!(before[unit].contains(invocations.iter().next().unwrap()));
    }

    let run = unpacked(gc(), &["gc", "run"]).ok();
    assert_eq!(run.stdout(), "40\n");
    assert!(!run.stderr().contains("Compiling"), "collecting objects made Cargo rebuild:\n{}", run.stderr());
}
