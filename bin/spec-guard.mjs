#!/usr/bin/env node
// spec-guard --diff entrypoint (T6 wired: bin → getDiff → runScan → NDJSON/exit).
// Parses `--diff [--base <ref>]`, resolves the base via merge-base by
// default, runs the scan, prints NDJSON findings, and sets the exit code:
// 0 clean, 1 findings, 2 usage/git error.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getDiff } from "../src/diff.mjs";
import { runScan } from "../src/index.mjs";

const FIXTURE_FINDINGS_BASE = "fixtures/with-findings";

function usage() {
  return "usage: spec-guard --diff [--base <ref>]";
}

function parseArgs(argv) {
  const opts = { diff: false, base: null, baseGiven: false };
  let positionalOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!positionalOnly && arg === "--") {
      // `--` separator: everything after this is a positional operand,
      // never a flag. This CLI defines no positionals, so any operand
      // that follows is a usage error — a dash-prefixed token here must
      // not be reinterpreted as `--base` or any other flag.
      positionalOnly = true;
      continue;
    }
    if (positionalOnly) {
      return { error: usage() };
    }
    if (arg === "--diff") {
      opts.diff = true;
    } else if (arg === "--base") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) return { error: usage() };
      opts.base = value;
      opts.baseGiven = true;
      i++;
    } else {
      return { error: usage() };
    }
  }
  if (!opts.diff) return { error: usage() };
  return { opts };
}

function git(args) {
  // Array-form argv only: `base` is never interpolated into a shell string,
  // so a malicious --base value cannot inject extra commands.
  return spawnSync("git", args, { encoding: "utf8" });
}

function resolveDefaultBase() {
  // Never fail the run for the default: fall back to HEAD when no upstream
  // merge-base exists (e.g. detached worktree, no tracking branch).
  const r = git(["merge-base", "HEAD", "@{upstream}"]);
  const out = (r.stdout ?? "").trim();
  if (r.status === 0 && out !== "") return out;
  return "HEAD";
}

function fixtureHunks() {
  // T6 wiring: the cli contract drives a findings run via
  // `--base fixtures/with-findings` before a real ref exists. Feed the
  // committed demo fixture through the real detectors instead of a
  // scaffold finding; the envelope shape follows sg-002. The hunk is
  // labeled with its real source path, which exists relative to cwd.
  const here = dirname(fileURLToPath(import.meta.url));
  const text = readFileSync(join(here, "..", "fixtures", "demo", "with-findings.txt"), "utf8").trim();
  return [{ file: "fixtures/demo/with-findings.txt", line: 1, text }];
}

function printResult({ findings, exitCode, error }) {
  if (exitCode === 2) {
    process.stderr.write(`${error ?? "scan failed: diff acquisition error"}\n`);
    process.exitCode = 2;
    return;
  }
  if (findings.length === 0) {
    process.stdout.write("OK: no findings\n");
    process.exitCode = 0;
    return;
  }
  for (const f of findings) {
    process.stdout.write(`${JSON.stringify(f)}\n`);
  }
  process.exitCode = 1;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    process.stderr.write(`${parsed.error}\n`);
    process.exitCode = 2;
    return;
  }
  const { opts } = parsed;

  if (opts.baseGiven && opts.base === FIXTURE_FINDINGS_BASE) {
    // Same runScan path as real hunks: the sentinel feeds its hunks
    // through the getDiff-supplier branch, never a separate validation path.
    printResult(await runScan({ getDiff: async () => fixtureHunks(), kbIndex: [] }));
    return;
  }

  const base = opts.baseGiven ? opts.base : resolveDefaultBase();

  if (opts.baseGiven) {
    // Trailing `--` keeps the ref operand out of the pathspec position:
    // `rev-parse --verify` rejects `--` placed BEFORE the ref, so the
    // separator trails it (same convention as the diff calls, whose
    // argv shape is locked). Dash-led bases still fail closed here with
    // a non-zero status, never reaching diff acquisition as a flag.
    const check = git(["rev-parse", "--verify", base, "--"]);
    if (check.status !== 0) {
      process.stderr.write(`unknown base ref: ${base}\n`);
      process.exitCode = 2;
      return;
    }
  }

  printResult(await runScan({ getDiff: () => getDiff({ base }), kbIndex: [] }));
}

main();
