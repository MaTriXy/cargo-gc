#!/usr/bin/env bun
/**
 * Whether cargo gc made any build compile more: for each step of a target-growth.ts run, the
 * crates Cargo compiled plain and through cargo gc, from the `Compiling` lines of their logs.
 *
 *   bun bench/compiled.ts <work>/<project>-commits-logs
 *
 * Prints a line per step that differs and a total, and exits 1 if any step differs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The `<name> v<version>` of every `Compiling` line, sorted; colors and progress bars removed. */
export function compiled(log: string): string[] {
  const text = log.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  return [...text.matchAll(/Compiling (\S+ v\S+)/g)].map((m) => m[1]!).sort();
}

function main() {
  const dir = Bun.argv[2];
  if (!dir) throw new Error("usage: bun bench/compiled.ts <logs dir>");
  const steps = [...new Set(readdirSync(dir).map((file) => file.slice(0, 3)))].sort();
  let total = 0;
  const differ: string[] = [];
  for (const step of steps) {
    const plain = compiled(readFileSync(join(dir, `${step}-plain.log`), "utf8"));
    const gc = compiled(readFileSync(join(dir, `${step}-gc.log`), "utf8"));
    total += plain.length;
    if (plain.join("\n") !== gc.join("\n")) {
      differ.push(step);
      console.log(`step ${Number(step)}: plain compiled ${plain.length}, through cargo gc ${gc.length}`);
    }
  }
  console.log(`${steps.length} steps, ${total} crates compiled plain, ${differ.length} steps differ`);
  process.exit(differ.length === 0 ? 0 : 1);
}

if (import.meta.main) main();
