class CargoGc < Formula
  desc "Generational garbage collection for Cargo build directories"
  homepage "https://cargo-gc.leostera.dev"
  version "0.2"
  license "MIT"
  head "https://github.com/leostera/cargo-gc.git", branch: "main"

  depends_on "rust" => :build if build.head?

  on_macos do
    on_arm do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.2/cargo-gc-v0.2-aarch64-apple-darwin.tar.gz"
      sha256 "1dd6e44687254c6e2d8581faaf655de76583465ad520135109809e73be99a846"
    end
    on_intel do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.2/cargo-gc-v0.2-x86_64-apple-darwin.tar.gz"
      sha256 "c37b356b112004f19a7702e4db724e8a37aa9698d78987f9dfffd330d807efac"
    end
  end

  on_linux do
    on_intel do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.2/cargo-gc-v0.2-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "d9c54f01095e39195173db70d97e792545a8d4745d30e80aabde33f2aa486601"
    end
    on_arm do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.2/cargo-gc-v0.2-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "4b7e766d5e603efb5bfa274ba4c5f67b3b9b531c48930899b173930fe349178c"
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
    assert_match(/^cargo-gc \d+\.\d+$/, shell_output("#{bin}/cargo-gc --version"))
  end
end
