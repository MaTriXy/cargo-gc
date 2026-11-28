//! What cargo-gc tells the person, on stderr, in Cargo's style.

use std::env;
use std::io::{self, IsTerminal, Write};
use std::path::Path;

use crate::gc::{LastUsed, Report, Why};
use crate::layout::ArtifactId;

/// How much to say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verbosity {
    /// Only when something was, or would have been, removed: for wrapped commands.
    Quiet,
    /// One line per profile directory, even when nothing was removed.
    Summary,
    /// Every artifact removed, too.
    Verbose,
}

pub struct Printer {
    color: bool,
    verbosity: Verbosity,
}

impl Printer {
    pub fn new(verbosity: Verbosity) -> Self {
        Self { color: use_color(), verbosity }
    }

    pub fn report(&self, report: &Report) {
        for warning in &report.warnings {
            self.warn(&format!("{}: {warning}", display(&report.profile)));
        }
        let profile = display(&report.profile);
        let (units, caches): (Vec<_>, Vec<_>) =
            report.removals.iter().partition(|removal| matches!(removal.artifact, ArtifactId::Unit(_)));
        let objects: usize = report.superseded.iter().map(|set| set.files.len()).sum();
        let bytes: u64 = report.removals.iter().map(|removal| removal.bytes).sum::<u64>()
            + report.superseded.iter().map(|set| set.bytes).sum::<u64>();
        let what = describe(units.len(), caches.len(), objects, bytes);

        if report.dry_run || self.verbosity == Verbosity::Verbose {
            for removal in &report.removals {
                let status = if report.dry_run { "Would remove" } else { "Removing" };
                let last_used = match removal.why {
                    Why::Aged(LastUsed::GenerationsAgo(1)) => "last used 1 generation ago".to_owned(),
                    Why::Aged(LastUsed::GenerationsAgo(n)) => format!("last used {n} generations ago"),
                    Why::Aged(LastUsed::Never) => "never used since tracked".to_owned(),
                    Why::Outdated => "built from versions no Cargo.lock has, or another toolchain".to_owned(),
                    Why::ExtraCache => "more caches than its crate's units".to_owned(),
                };
                self.status(status, &format!("{} ({}, {last_used})", removal.artifact, size(removal.bytes)));
            }
            for set in &report.superseded {
                let status = if report.dry_run { "Would remove" } else { "Removing" };
                let files = set.files.len();
                let noun = if files == 1 { "object file" } else { "object files" };
                self.status(status, &format!("{files} superseded {noun} of {} ({})", set.unit, human_bytes(set.bytes)));
            }
        }
        let generation = report.generation.get();
        let kept = report.kept;
        if report.removals.is_empty() && report.superseded.is_empty() {
            if self.verbosity != Verbosity::Quiet || report.dry_run {
                self.status(
                    "Clean",
                    &format!("{profile}: nothing to collect ({kept} artifacts, generation {generation})"),
                );
            }
        } else if report.busy {
            self.status("Skipped", &format!("collecting {what} in {profile}: Cargo is using it"));
        } else if report.dry_run {
            self.status("Would collect", &format!("{what} in {profile} (keeping {kept}, generation {generation})"));
        } else {
            self.status("Collected", &format!("{what} in {profile}"));
        }
    }

    pub fn warn(&self, message: &str) {
        let label = if self.color { "\x1b[1m\x1b[33mwarning\x1b[0m" } else { "warning" };
        let _ = writeln!(io::stderr(), "{label}: cargo-gc: {message}");
    }

    fn status(&self, status: &str, message: &str) {
        let line = if self.color {
            format!("\x1b[1m\x1b[92m{status:>12}\x1b[0m {message}")
        } else {
            format!("{status:>12} {message}")
        };
        let _ = writeln!(io::stderr(), "{line}");
    }
}

fn describe(units: usize, caches: usize, objects: usize, bytes: u64) -> String {
    let plural = |n: usize, one: &str, many: &str| format!("{n} {}", if n == 1 { one } else { many });
    let mut parts = Vec::new();
    if units > 0 {
        parts.push(plural(units, "stale unit", "stale units"));
    }
    if caches > 0 {
        parts.push(plural(caches, "incremental cache", "incremental caches"));
    }
    if objects > 0 {
        parts.push(plural(objects, "superseded object file", "superseded object files"));
    }
    let listed = match parts.split_last() {
        Some((last, [])) => last.clone(),
        Some((last, rest)) => format!("{} and {last}", rest.join(", ")),
        None => String::new(),
    };
    format!("{listed}, {}", human_bytes(bytes))
}

/// Like Cargo: `1.4GiB`.
pub fn human_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KiB", "MiB", "GiB", "TiB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 { format!("{bytes}B") } else { format!("{value:.1}{}", UNITS[unit]) }
}

/// An artifact's size, or `empty`: Cargo can leave a unit's directory with nothing allocated in it.
fn size(bytes: u64) -> String {
    if bytes == 0 { "empty".to_owned() } else { human_bytes(bytes) }
}

/// `path` relative to the current directory when it is inside it.
fn display(path: &Path) -> String {
    let relative = env::current_dir().ok().and_then(|cwd| {
        let cwd = cwd.canonicalize().unwrap_or(cwd);
        path.strip_prefix(&cwd).ok().map(Path::to_path_buf)
    });
    relative.unwrap_or_else(|| path.to_path_buf()).display().to_string()
}

/// Colors as Cargo would: `CARGO_TERM_COLOR`, else when stderr is a terminal.
fn use_color() -> bool {
    match env::var("CARGO_TERM_COLOR").as_deref() {
        Ok("always") => true,
        Ok("never") => false,
        _ => io::stderr().is_terminal() && env::var_os("NO_COLOR").is_none_or(|value| value.is_empty()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bytes_read_like_cargo() {
        assert_eq!(human_bytes(512), "512B");
        assert_eq!(human_bytes(1536), "1.5KiB");
        assert_eq!(human_bytes(3 << 29), "1.5GiB");
    }

    #[test]
    fn an_artifact_with_nothing_allocated_is_empty() {
        assert_eq!(size(0), "empty");
        assert_eq!(size(1), "1B");
    }

    #[test]
    fn removals_are_described_by_kind() {
        assert_eq!(describe(1, 0, 0, 1024), "1 stale unit, 1.0KiB");
        assert_eq!(describe(3, 2, 0, 0), "3 stale units and 2 incremental caches, 0B");
        assert_eq!(describe(0, 0, 256, 1 << 20), "256 superseded object files, 1.0MiB");
        assert_eq!(describe(3, 1, 1, 0), "3 stale units, 1 incremental cache and 1 superseded object file, 0B");
    }
}
