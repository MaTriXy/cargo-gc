//! A pseudo-terminal for Cargo's stderr, so a wrapped build looks like an unwrapped one.
//!
//! Cargo, rustc and the programs `cargo run` and `cargo test` start all check whether stderr
//! is a terminal to choose colors, progress bars and widths. Reading stderr through a pipe
//! would turn those off, so when cargo-gc's own stderr is a terminal, Cargo's is the
//! secondary side of a pseudo-terminal of the same size, which cargo-gc reads and forwards.
//! Output processing is turned off on it, so bytes arrive exactly as written. Only stderr
//! goes through it: stdin and stdout stay the real terminal.

use std::io;
use std::os::fd::{AsRawFd, BorrowedFd, FromRawFd, OwnedFd, RawFd};

/// A pseudo-terminal: cargo-gc reads `primary`; the child writes to `secondary`.
pub struct Pty {
    pub primary: OwnedFd,
    pub secondary: OwnedFd,
}

/// Opens a pseudo-terminal as large as the terminal `like` is on.
pub fn open_like(like: BorrowedFd<'_>) -> io::Result<Pty> {
    // SAFETY: winsize is plain data; zeroes mean "unknown" when `like` has no size.
    let mut size: libc::winsize = unsafe { std::mem::zeroed() };
    // SAFETY: TIOCGWINSZ writes a winsize through the pointer, which is valid and aligned.
    unsafe { libc::ioctl(like.as_raw_fd(), libc::TIOCGWINSZ, &mut size) };

    let mut primary: RawFd = -1;
    let mut secondary: RawFd = -1;
    // SAFETY: the pointers are valid; a null name and termios are allowed. The size is taken
    // as `*mut` on macOS and `*const` on Linux, which a `*mut` pointer satisfies.
    let opened = unsafe {
        libc::openpty(&mut primary, &mut secondary, std::ptr::null_mut(), std::ptr::null_mut(), &raw mut size)
    };
    if opened != 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: openpty succeeded, so both are open descriptors that nothing else owns.
    let pty = unsafe { Pty { primary: OwnedFd::from_raw_fd(primary), secondary: OwnedFd::from_raw_fd(secondary) } };
    close_on_exec(&pty.primary)?;
    // The child gets the secondary as its stderr through dup2, which clears this flag.
    close_on_exec(&pty.secondary)?;
    without_output_processing(&pty.secondary)?;
    Ok(pty)
}

fn close_on_exec(fd: &OwnedFd) -> io::Result<()> {
    // SAFETY: fd is open; F_SETFD takes an int.
    if unsafe { libc::fcntl(fd.as_raw_fd(), libc::F_SETFD, libc::FD_CLOEXEC) } == -1 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

/// Turns off output processing, which would turn every `\n` into `\r\n`.
fn without_output_processing(fd: &OwnedFd) -> io::Result<()> {
    // SAFETY: termios is plain data, filled by tcgetattr before it is read.
    let mut termios: libc::termios = unsafe { std::mem::zeroed() };
    // SAFETY: fd is an open terminal and the pointer is valid.
    if unsafe { libc::tcgetattr(fd.as_raw_fd(), &mut termios) } != 0 {
        return Err(io::Error::last_os_error());
    }
    termios.c_oflag &= !libc::OPOST;
    // SAFETY: as above.
    if unsafe { libc::tcsetattr(fd.as_raw_fd(), libc::TCSANOW, &termios) } != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}
