#!/usr/bin/env python3
"""Fail if a release's version, X.Y, does not match the workspace's, X.Y.0.

cargo-gc releases are 0.1, 0.2 and so on, tagged v0.1, v0.2: there are no patch versions.
Cargo needs three numbers, so the workspace version of release X.Y is X.Y.0.
"""
import pathlib
import re
import sys
import tomllib

release = sys.argv[1]
if not re.fullmatch(r"[0-9]+\.[0-9]+", release):
    raise SystemExit(f"release {release} is not X.Y: cargo-gc has no patch versions")
version = tomllib.loads(pathlib.Path("Cargo.toml").read_text())["workspace"]["package"]["version"]
if version != f"{release}.0":
    raise SystemExit(f"release {release} needs the Cargo workspace at {release}.0, not {version}")
