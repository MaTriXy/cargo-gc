#!/usr/bin/env python3
"""Generate the Scoop manifest (bucket/cargo-gc.json) from the Windows release zip."""
import hashlib
import json
import pathlib
import re
import sys


def manifest(version: str, directory: pathlib.Path) -> str:
    if not re.fullmatch(r"[0-9]+\.[0-9]+", version):
        raise SystemExit("expected a release version, X.Y: cargo-gc has no patch versions")
    name = f"cargo-gc-v{version}-x86_64-pc-windows-msvc.zip"
    checksum = hashlib.sha256((directory / name).read_bytes()).hexdigest()
    return json.dumps(
        {
            "version": version,
            "description": "Generational garbage collection for Cargo build directories",
            "homepage": "https://cargo-gc.leostera.dev",
            "license": "MIT",
            "notes": [
                "cargo-gc runs the Cargo on your PATH, such as rustup's.",
                "Put `cargo gc` in front of any Cargo command: `cargo gc build`, `cargo gc test`.",
            ],
            "architecture": {
                "64bit": {
                    "url": f"https://github.com/leostera/cargo-gc/releases/download/v{version}/{name}",
                    "hash": checksum,
                }
            },
            "bin": "cargo-gc.exe",
        },
        indent=4,
    ) + "\n"


if __name__ == "__main__":
    print(manifest(sys.argv[1], pathlib.Path(sys.argv[2])), end="")
