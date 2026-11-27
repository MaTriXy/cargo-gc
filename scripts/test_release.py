"""Tests for the release helpers: formula, Scoop manifest and notes."""
import hashlib
import importlib.util
import json
import pathlib
import tempfile
import unittest


def load(name: str):
    path = pathlib.Path(__file__).with_name(f"{name}.py")
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


release_formula = load("release-formula")
release_scoop = load("release-scoop")
release_notes = load("release-notes")


class HomebrewFormula(unittest.TestCase):
    def test_every_release_archive_has_a_stanza_with_its_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            for target in release_formula.TARGETS:
                pathlib.Path(directory, f"cargo-gc-v1.2.3-{target}.tar.gz").write_bytes(target.encode())
            text = release_formula.formula("1.2.3", pathlib.Path(directory))
        for target in release_formula.TARGETS:
            self.assertIn(f"releases/download/v1.2.3/cargo-gc-v1.2.3-{target}.tar.gz", text)
            self.assertIn(hashlib.sha256(target.encode()).hexdigest(), text)
        linux = text[text.index("on_linux do"):]
        self.assertLess(linux.index("on_intel do"), linux.index("x86_64-unknown-linux-gnu"))
        self.assertLess(linux.index("on_arm do"), linux.index("aarch64-unknown-linux-gnu"))
        self.assertIn('shell_output("#{bin}/cargo-gc --version")', text)
        self.assertIn('std_cargo_args(path: "crates/cargo-gc")', text)

    def test_refuses_prereleases_and_missing_archives(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(SystemExit):
                release_formula.formula("1.2.3-rc.1", pathlib.Path(directory))
            with self.assertRaises(FileNotFoundError):
                release_formula.formula("1.2.3", pathlib.Path(directory))


    def test_matches_the_formula_that_builds_from_main(self):
        # Before the first release, Formula/cargo-gc.rb builds HEAD only; the release keeps that path.
        head = pathlib.Path(__file__).parents[1].joinpath("Formula/cargo-gc.rb").read_text()
        with tempfile.TemporaryDirectory() as directory:
            for target in release_formula.TARGETS:
                pathlib.Path(directory, f"cargo-gc-v1.2.3-{target}.tar.gz").write_bytes(b"x")
            text = release_formula.formula("1.2.3", pathlib.Path(directory))
        for line in [
            'head "https://github.com/leostera/cargo-gc.git", branch: "main"',
            'system "cargo", "install", *std_cargo_args(path: "crates/cargo-gc")',
            'assert_match(/^cargo-gc \\d+\\.\\d+\\.\\d+$/, shell_output("#{bin}/cargo-gc --version"))',
        ]:
            self.assertIn(line, head)
            self.assertIn(line, text)


class ScoopManifest(unittest.TestCase):
    def test_points_at_the_release_zip_with_its_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            pathlib.Path(directory, "cargo-gc-v1.2.3-x86_64-pc-windows-msvc.zip").write_bytes(b"zip bytes")
            manifest = json.loads(release_scoop.manifest("1.2.3", pathlib.Path(directory)))
        build = manifest["architecture"]["64bit"]
        self.assertEqual(manifest["version"], "1.2.3")
        self.assertEqual(
            build["url"],
            "https://github.com/leostera/cargo-gc/releases/download/v1.2.3/cargo-gc-v1.2.3-x86_64-pc-windows-msvc.zip",
        )
        self.assertEqual(build["hash"], hashlib.sha256(b"zip bytes").hexdigest())
        self.assertEqual(manifest["bin"], "cargo-gc.exe")

    def test_refuses_prereleases_and_missing_zips(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(SystemExit):
                release_scoop.manifest("1.2.3-rc.1", pathlib.Path(directory))
            with self.assertRaises(FileNotFoundError):
                release_scoop.manifest("1.2.3", pathlib.Path(directory))


class ReleaseNotes(unittest.TestCase):
    changelog = (
        "# Changelog\n\n## Unreleased\n\n## [1.2.3] — 2026-01-02\n\nFirst.\n\n"
        "## [1.2.2] — 2026-01-01\n\nOlder.\n\n[1.2.3]: https://example.com\n"
    )

    def test_takes_only_that_versions_entry(self):
        notes = release_notes.release_notes(self.changelog, "1.2.3")
        self.assertTrue(notes.startswith("First.\n"))
        self.assertNotIn("Older", notes)
        self.assertIn("blob/v1.2.3/CHANGELOG.md", notes)

    def test_fails_without_an_entry(self):
        with self.assertRaises(ValueError):
            release_notes.release_notes(self.changelog, "9.9.9")
        with self.assertRaises(ValueError):
            release_notes.release_notes("## [1.0.0] — 2026-01-01\n\n", "1.0.0")


if __name__ == "__main__":
    unittest.main()
