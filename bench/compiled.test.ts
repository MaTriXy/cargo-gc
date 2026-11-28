import { expect, test } from "bun:test";
import { compiled, warnings } from "./compiled";

test("crates compiled are read from Cargo's Compiling lines, with or without colors", () => {
  const log = "   Compiling serde v1.0.228\n\x1b[1m\x1b[32m   Compiling\x1b[0m app v0.1.0 (/w/app)\n    Finished `dev`\n";
  expect(compiled(log)).toEqual(["app v0.1.0", "serde v1.0.228"]);
});

// meilisearch's first 39 steps pinned Rust 1.98.1, whose units cargo-gc could not read before
// 5c5b2ec: every gc log ended with this warning, and the run measured nothing for them.
test("cargo-gc's warnings are found, so a run where it collected nothing is not trusted", () => {
  const warned = "    Finished `dev` profile\n\x1b[1m\x1b[33mwarning\x1b[0m: cargo-gc: Cargo's log named no units, so nothing was collected\n";
  expect(warnings(warned.replace(/\x1b\[[0-9;]*m/g, ""))).toEqual(["Cargo's log named no units, so nothing was collected"]);
  expect(warnings(warned)).toEqual(["Cargo's log named no units, so nothing was collected"]);
  expect(warnings("warning: unused variable: `x`\n   Collected 3 stale units, 1.0MiB in target/debug\n")).toEqual([]);
});
