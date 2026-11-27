# Until the first release, this formula builds cargo-gc from main:
#   brew tap leostera/cargo-gc https://github.com/leostera/cargo-gc
#   brew install --HEAD leostera/cargo-gc/cargo-gc
# The release workflow replaces it with one that installs the release archives.
class CargoGc < Formula
  desc "Generational garbage collection for Cargo build directories"
  homepage "https://cargo-gc.leostera.dev"
  license "MIT"
  head "https://github.com/leostera/cargo-gc.git", branch: "main"

  depends_on "rust" => :build

  def install
    system "cargo", "install", *std_cargo_args(path: "crates/cargo-gc")
  end

  def caveats
    <<~EOS
      cargo-gc runs the Cargo on your PATH, such as rustup's.
      Put `cargo gc` in front of any Cargo command: `cargo gc build`, `cargo gc test`.
    EOS
  end

  test do
    # A HEAD build's version is HEAD-<commit>, so match any release number.
    assert_match(/^cargo-gc \d+\.\d+\.\d+$/, shell_output("#{bin}/cargo-gc --version"))
  end
end
