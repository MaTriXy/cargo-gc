//! cargo-gc: generational garbage collection for Cargo build directories.
//!
//! `cargo gc build` runs `cargo build`, reads from Cargo's log which units the build
//! consulted, and removes the units, and incremental caches, that no recent generation used.
//! See the README for how generations are counted and what is kept.

mod cargo_log;
mod cli;
mod fingerprint;
mod gc;
mod layout;
mod lockfile;
mod objects;
mod outdated;
mod report;
mod state;
mod store;
mod wrapper;

use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::ffi::OsString;
use std::io;
use std::path::PathBuf;
use std::process::{Command, Stdio, exit};

use serde::Deserialize;

use crate::cli::{Options, Parsed};
use crate::gc::{RunEvidence, Settings};
use crate::layout::{ArtifactId, UnitId};
use crate::outdated::PackageVersion;
use crate::report::{Printer, Verbosity};
use crate::wrapper::CargoRun;

fn main() {
    let args: Vec<OsString> = env::args_os().skip(1).collect();
    let invocation = match cli::parse(args, |key| env::var(key).ok()) {
        Ok(Parsed::Help) => {
            print!("{}", cli::HELP);
            return;
        }
        Ok(Parsed::Version) => {
            println!("cargo-gc {}", env!("CARGO_PKG_VERSION"));
            return;
        }
        Ok(Parsed::Run(invocation)) => invocation,
        Err(err) => {
            eprintln!("error: {err}\n\nRun `cargo gc --help` for usage.");
            exit(1);
        }
    };
    match invocation.command {
        Some(command) => run_and_collect(&command, invocation.options),
        None => collect_workspace(invocation.options),
    }
}

fn settings(options: Options) -> Settings {
    Settings { retention: options.retention, dry_run: options.dry_run }
}

/// Runs the Cargo command, collects the profile directories it used, and exits like it.
fn run_and_collect(command: &[OsString], options: Options) -> ! {
    let run = match wrapper::run(command) {
        Ok(run) => run,
        Err(err) => {
            eprintln!("error: cargo-gc could not run cargo: {err}");
            exit(101);
        }
    };
    if !run.was_interrupted() {
        let verbosity = if options.verbose { Verbosity::Verbose } else { Verbosity::Quiet };
        collect_used(&run, command, settings(options), &Printer::new(verbosity));
    }
    wrapper::exit_like(run.status)
}

fn collect_used(run: &CargoRun, command: &[OsString], settings: Settings, printer: &Printer) {
    let mut used_by_profile: BTreeMap<PathBuf, BTreeSet<ArtifactId>> = BTreeMap::new();
    let mut packages: BTreeMap<UnitId, PackageVersion> = BTreeMap::new();
    for logged in &run.units {
        if let Some((profile, unit)) = layout::unit_of_fingerprint(&logged.fingerprint) {
            if let Some(package) = &logged.package {
                packages.insert(unit.clone(), package.version.clone());
            }
            used_by_profile.entry(profile).or_default().insert(ArtifactId::Unit(unit));
        }
    }
    let lockfiles = lockfile::above(run.units.iter().filter_map(|logged| logged.package.as_ref()?.dir.clone()));
    if used_by_profile.is_empty() {
        if !run.units.is_empty() {
            printer.warn("this Cargo lays out its build directory in a way cargo-gc does not know; nothing collected");
        } else if run.status.success() && builds_units(command) {
            printer.warn("Cargo's log named no units, so nothing was collected; is this Cargo newer than cargo-gc?");
        }
    }
    for (profile, used) in used_by_profile {
        let used_packages = used
            .iter()
            .filter_map(|artifact| match artifact {
                ArtifactId::Unit(unit) => Some((unit.clone(), packages.get(unit)?.clone())),
                ArtifactId::Incremental(_) => None,
            })
            .collect();
        let evidence =
            RunEvidence { used, packages: used_packages, lockfiles: lockfiles.clone(), started_at: run.started_at };
        match gc::collect_profile(&profile, Some(&evidence), settings) {
            Ok(report) => printer.report(&report),
            Err(err) => printer.warn(&format!("could not collect {}: {err}", profile.display())),
        }
    }
}

/// Whether `command` is one of Cargo's own that always plans a build.
fn builds_units(command: &[OsString]) -> bool {
    const BUILDING: [&str; 13] =
        ["build", "b", "check", "c", "test", "t", "bench", "run", "r", "doc", "d", "rustc", "rustdoc"];
    command
        .iter()
        .find(|arg| !arg.as_encoded_bytes().starts_with(b"+"))
        .is_some_and(|arg| BUILDING.iter().any(|b| arg == b))
}

/// Collects every profile directory in the current workspace's build directory.
fn collect_workspace(options: Options) -> ! {
    let verbosity = if options.verbose { Verbosity::Verbose } else { Verbosity::Summary };
    let printer = Printer::new(verbosity);
    let build_dir = match build_directory() {
        Ok(dir) => dir,
        Err(err) => {
            eprintln!("error: cargo-gc could not find the build directory: {err}");
            exit(101);
        }
    };
    let profiles = match layout::profile_dirs(&build_dir) {
        Ok(profiles) => profiles,
        Err(err) => {
            eprintln!("error: cargo-gc could not read {}: {err}", build_dir.display());
            exit(101);
        }
    };
    if profiles.is_empty() {
        eprintln!("{:>12} nothing built in {}", "Clean", build_dir.display());
    }
    let mut failed = false;
    for profile in profiles {
        match gc::collect_profile(&profile, None, settings(options)) {
            Ok(report) => printer.report(&report),
            Err(err) => {
                printer.warn(&format!("could not collect {}: {err}", profile.display()));
                failed = true;
            }
        }
    }
    exit(i32::from(failed))
}

/// The workspace's build directory, as `cargo metadata` reports it.
fn build_directory() -> io::Result<PathBuf> {
    #[derive(Deserialize)]
    struct Metadata {
        target_directory: PathBuf,
        /// Reported by Cargo versions with a separate `build.build-dir`.
        build_directory: Option<PathBuf>,
    }
    let cargo = env::var_os("CARGO").unwrap_or_else(|| "cargo".into());
    let output = Command::new(cargo)
        .args(["metadata", "--format-version", "1", "--no-deps"])
        .stdin(Stdio::null())
        .stderr(Stdio::inherit())
        .output()?;
    if !output.status.success() {
        return Err(io::Error::other("`cargo metadata` failed"));
    }
    let metadata: Metadata = serde_json::from_slice(&output.stdout).map_err(io::Error::other)?;
    Ok(metadata.build_directory.unwrap_or(metadata.target_directory))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn building_commands_are_recognized() {
        let args = |list: &[&str]| list.iter().map(OsString::from).collect::<Vec<_>>();
        assert!(builds_units(&args(&["build", "--release"])));
        assert!(builds_units(&args(&["+nightly", "t"])));
        assert!(!builds_units(&args(&["fmt"])));
        assert!(!builds_units(&args(&["nextest", "run"])));
    }
}
