#!/usr/bin/env python3
"""Generate the Homebrew formula (Formula/cargo-gc.rb) from the release archives."""
import hashlib
import pathlib
import re
import sys

TARGETS = [
    "aarch64-apple-darwin",
    "x86_64-apple-darwin",
    "x86_64-unknown-linux-gnu",
    "aarch64-unknown-linux-gnu",
]


def formula(version: str, directory: pathlib.Path) -> str:
    if not re.fullmatch(r"[0-9]+\.[0-9]+", version):
        raise SystemExit("expected a release version, X.Y: cargo-gc has no patch versions")
    stanzas = {}
    for target in TARGETS:
        name = f"cargo-gc-v{version}-{target}.tar.gz"
        checksum = hashlib.sha256((directory / name).read_bytes()).hexdigest()
        stanzas[target] = (
            f'url "https://github.com/leostera/cargo-gc/releases/download/v{version}/{name}"\n'
            f'      sha256 "{checksum}"'
        )
    return f'''class CargoGc < Formula
  desc "Generational garbage collection for Cargo build directories"
  homepage "https://cargo-gc.leostera.dev"
  version "{version}"
  license "MIT"
  head "https://github.com/leostera/cargo-gc.git", branch: "main"

  depends_on "rust" => :build if build.head?

  on_macos do
    on_arm do
      {stanzas["aarch64-apple-darwin"]}
    end
    on_intel do
      {stanzas["x86_64-apple-darwin"]}
    end
  end

  on_linux do
    on_intel do
      {stanzas["x86_64-unknown-linux-gnu"]}
    end
    on_arm do
      {stanzas["aarch64-unknown-linux-gnu"]}
    end
  end

  def install
    if build.head?
      system "cargo", "install", *std_cargo_args(path: "crates/cargo-gc")
    else
      bin.install "cargo-gc"
    end
  end

  def caveats
    <<~EOS
      cargo-gc runs the Cargo on your PATH, such as rustup's.
      Put `cargo gc` in front of any Cargo command: `cargo gc build`, `cargo gc test`.
    EOS
  end

  test do
    # A HEAD build's version is HEAD-<commit>, so match any release number.
    assert_match(/^cargo-gc \\d+\\.\\d+$/, shell_output("#{{bin}}/cargo-gc --version"))
  end
end
'''


if __name__ == "__main__":
    print(formula(sys.argv[1], pathlib.Path(sys.argv[2])), end="")
