//! Runs a Cargo command as if it were run directly, and reads which units it consulted.
//!
//! The command gets cargo-gc's stdin and stdout, and a stderr that cargo-gc reads through a
//! [`LogFilter`]: a pseudo-terminal when cargo-gc's stderr is a terminal, a pipe otherwise.
//! `CARGO_LOG` asks Cargo to log each unit's fingerprint path, and the filter removes those
//! lines. Ctrl-C reaches Cargo from the terminal as usual; cargo-gc waits for it to exit and
//! exits the same way.

use std::ffi::{OsStr, OsString};
use std::io::{self, IsTerminal, Write};
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::os::unix::process::ExitStatusExt;
use std::path::PathBuf;
use std::process::{Command, ExitStatus, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::thread;
use std::time::SystemTime;

use crate::cargo_log::{self, Echo, LogFilter};
use crate::pty;

/// What a wrapped Cargo command did.
pub struct CargoRun {
    pub status: ExitStatus,
    /// Every fingerprint path Cargo logged, fresh units included.
    pub fingerprints: Vec<PathBuf>,
    pub started_at: SystemTime,
}

impl CargoRun {
    /// Whether the command was stopped by a signal, like Ctrl-C, rather than finishing.
    pub fn was_interrupted(&self) -> bool {
        self.status.signal().is_some()
    }
}

/// Runs `cargo <args>`.
pub fn run(args: &[OsString]) -> io::Result<CargoRun> {
    let started_at = SystemTime::now();
    let (echo, cargo_log) = cargo_log_setting(std::env::var_os("CARGO_LOG"));
    let mut command = Command::new(cargo_program(args));
    command.args(args).env("CARGO_LOG", cargo_log);

    let stderr = io::stderr();
    let (mut child, reader): (_, OwnedFd) = if stderr.is_terminal() {
        let pty = pty::open_like(stderr.as_fd())?;
        command.stderr(Stdio::from(pty.secondary));
        let child = command.spawn()?;
        (child, pty.primary)
    } else {
        command.stderr(Stdio::piped());
        let mut child = command.spawn()?;
        let pipe = child.stderr.take().expect("stderr is piped");
        (child, OwnedFd::from(pipe))
    };
    // The command holds our copy of the pseudo-terminal's secondary side: close it, so
    // reading ends when Cargo and its children close theirs.
    drop(command);
    signals::forward_to(child.id());

    let exited = Arc::new(AtomicBool::new(false));
    let forwarding = {
        let exited = Arc::clone(&exited);
        thread::spawn(move || forward_stderr(reader, echo, &exited))
    };
    let status = child.wait()?;
    exited.store(true, Ordering::SeqCst);
    let fingerprints = forwarding.join().map_err(|_| io::Error::other("stderr forwarding panicked"))?;
    Ok(CargoRun { status, fingerprints, started_at })
}

/// The `CARGO_LOG` to run Cargo with, and whether its lines reach the terminal: if the
/// person set `CARGO_LOG`, they see everything it asks for, and cargo-gc's lines too.
fn cargo_log_setting(existing: Option<OsString>) -> (Echo, OsString) {
    match existing.filter(|value| !value.is_empty()) {
        Some(mut value) => {
            value.push(",");
            value.push(cargo_log::DIRECTIVE);
            (Echo::Keep, value)
        }
        None => (Echo::Strip, OsString::from(cargo_log::DIRECTIVE)),
    }
}

/// The Cargo to run: the one that ran `cargo gc`, unless the command picks a toolchain with
/// `+toolchain`, which only rustup's `cargo` understands.
fn cargo_program(args: &[OsString]) -> OsString {
    let picks_toolchain = args.first().is_some_and(|arg| arg.as_encoded_bytes().starts_with(b"+"));
    match std::env::var_os("CARGO") {
        Some(cargo) if !picks_toolchain => cargo,
        _ => OsStr::new("cargo").to_owned(),
    }
}

/// Reads Cargo's stderr until it closes, or until Cargo exited and nothing more arrives,
/// which a background process that inherited it would otherwise delay forever.
fn forward_stderr(reader: OwnedFd, echo: Echo, exited: &AtomicBool) -> Vec<PathBuf> {
    const QUIET_AFTER_EXIT_MS: libc::c_int = 100;
    let mut filter = LogFilter::new(echo);
    let mut buffer = [0u8; 16 * 1024];
    let mut out = Vec::with_capacity(buffer.len());
    let mut terminal = io::stderr();
    loop {
        let mut poll = libc::pollfd { fd: reader.as_raw_fd(), events: libc::POLLIN, revents: 0 };
        // SAFETY: one valid pollfd.
        let ready = unsafe { libc::poll(&mut poll, 1, QUIET_AFTER_EXIT_MS) };
        if ready < 0 {
            if io::Error::last_os_error().kind() == io::ErrorKind::Interrupted {
                continue;
            }
            break;
        }
        if ready == 0 {
            if exited.load(Ordering::SeqCst) {
                break;
            }
            continue;
        }
        // SAFETY: reading into a buffer we own, up to its length.
        let read = unsafe { libc::read(reader.as_raw_fd(), buffer.as_mut_ptr().cast(), buffer.len()) };
        if read < 0 {
            match io::Error::last_os_error().kind() {
                io::ErrorKind::Interrupted | io::ErrorKind::WouldBlock => continue,
                // A pseudo-terminal reports EIO once every writer closed it.
                _ => break,
            }
        }
        if read == 0 {
            break;
        }
        out.clear();
        filter.feed(&buffer[..read as usize], &mut out);
        // Our stderr going away must not stop Cargo, so keep reading regardless.
        let _ = terminal.write_all(&out);
    }
    out.clear();
    filter.finish(&mut out);
    let _ = terminal.write_all(&out);
    filter.fingerprints().to_vec()
}

/// Exits the way `status` says the command exited: with its code, or by its signal.
pub fn exit_like(status: ExitStatus) -> ! {
    if let Some(signal) = status.signal() {
        signals::reraise(signal);
    }
    std::process::exit(status.code().unwrap_or(1))
}

mod signals {
    //! While Cargo runs, Ctrl-C and Ctrl-\ reach it from the terminal directly, so cargo-gc
    //! only outlives them, to report and exit like Cargo did. A termination or hangup sent to
    //! cargo-gc alone is passed on to Cargo.

    use std::sync::atomic::Ordering;

    use super::AtomicI32;

    static CHILD: AtomicI32 = AtomicI32::new(0);

    extern "C" fn outlive(_: libc::c_int) {}

    extern "C" fn pass_on(signal: libc::c_int) {
        let child = CHILD.load(Ordering::SeqCst);
        if child > 0 {
            // SAFETY: kill is async-signal-safe.
            unsafe { libc::kill(child, signal) };
        }
    }

    pub fn forward_to(child: u32) {
        CHILD.store(child as i32, Ordering::SeqCst);
        for (signal, handler) in [
            (libc::SIGINT, outlive as extern "C" fn(libc::c_int)),
            (libc::SIGQUIT, outlive),
            (libc::SIGTERM, pass_on),
            (libc::SIGHUP, pass_on),
        ] {
            // SAFETY: both handlers are async-signal-safe. Handlers, unlike ignored signals,
            // are reset when a child execs, so nothing Cargo starts inherits them.
            unsafe { libc::signal(signal, handler as libc::sighandler_t) };
        }
    }

    /// Dies by `signal`, as the child did.
    pub fn reraise(signal: libc::c_int) -> ! {
        // SAFETY: restoring the default action and raising are always allowed.
        unsafe {
            libc::signal(signal, libc::SIG_DFL);
            libc::raise(signal);
        }
        std::process::exit(128 + signal)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cargo_log_the_person_set_is_kept_and_shown() {
        let (echo, value) = cargo_log_setting(Some("cargo::ops=trace".into()));
        assert_eq!(echo, Echo::Keep);
        assert_eq!(value, OsString::from(format!("cargo::ops=trace,{}", cargo_log::DIRECTIVE)));
        assert_eq!(cargo_log_setting(Some("".into())).0, Echo::Strip);
        assert_eq!(cargo_log_setting(None), (Echo::Strip, OsString::from(cargo_log::DIRECTIVE)));
    }

    #[test]
    fn toolchain_overrides_go_through_rustup() {
        assert_eq!(cargo_program(&["+nightly".into(), "build".into()]), OsString::from("cargo"));
    }
}
