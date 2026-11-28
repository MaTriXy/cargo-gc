class CargoGc < Formula
  desc "Generational garbage collection for Cargo build directories"
  homepage "https://cargo-gc.leostera.dev"
  version "0.1"
  license "MIT"
  head "https://github.com/leostera/cargo-gc.git", branch: "main"

  depends_on "rust" => :build if build.head?

  on_macos do
    on_arm do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.1/cargo-gc-v0.1-aarch64-apple-darwin.tar.gz"
      sha256 "af96596951d1bb49a0c140caf29be11f61b1f2d89c75faf77d9556e9b74a4594"
    end
    on_intel do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.1/cargo-gc-v0.1-x86_64-apple-darwin.tar.gz"
      sha256 "6320eb9eedaff27b1ce4772da9b87c6898f05e4f6895959309ac9a238f3172fe"
    end
  end

  on_linux do
    on_intel do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.1/cargo-gc-v0.1-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "29476ae8128827cda3e3a3ed9b46bbe482966ecdd8d7eaf2543f54d88a3db260"
    end
    on_arm do
      url "https://github.com/leostera/cargo-gc/releases/download/v0.1/cargo-gc-v0.1-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "74291a050e0d2c258eebed7979b80e0d65b6f6684ff7cb03b6650f5a85ed1470"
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
