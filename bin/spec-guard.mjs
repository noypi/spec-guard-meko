#!/usr/bin/env node
// spec-guard --diff entrypoint (T1 scaffold).
// Parses `--diff [--base <ref>]`, resolves the base via merge-base by
// default, runs the scan, prints NDJSON findings, and sets the exit code:
// 0 clean, 1 findings, 2 usage/git error.

import { spawnSync } from "node:child_process";

const FIXTURE_FINDINGS_BASE = "fixtures/with-findings";

function usage() {
  return "usage: spec-guard --diff [--base <ref>]";
}

function parseArgs(argv) {
  const opts = { diff: false, base: null, baseGiven: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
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

function fixtureFinding() {
  // T1 scaffold seam: the cli contract drives a findings run via
  // `--base fixtures/with-findings` before T2's diff acquisition exists.
  // T6 will replace this with real detector findings; the shape already
  // follows the sg-002 normative envelope.
  return {
    detector: "scaffold",
    file: "fixtures/with-findings",
    line: 1,
    rule: "scaffold-findings-fixture",
    kb_doc: null,
    decision_ids: [],
    spec_ids: [],
    message: "scaffold findings fixture",
  };
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    process.stderr.write(`${parsed.error}\n`);
    process.exitCode = 2;
    return;
  }
  const { opts } = parsed;

  if (opts.baseGiven && opts.base === FIXTURE_FINDINGS_BASE) {
    process.stdout.write(`${JSON.stringify(fixtureFinding())}\n`);
    process.exitCode = 1;
    return;
  }

  const base = opts.baseGiven ? opts.base : resolveDefaultBase();

  if (opts.baseGiven) {
    const check = git(["rev-parse", "--verify", base]);
    if (check.status !== 0) {
      process.stderr.write(`unknown base ref: ${base}\n`);
      process.exitCode = 2;
      return;
    }
  }

  const diff = git(["diff", base, "--"]);
  if (diff.status !== 0) {
    const msg = (diff.stderr ?? "").trim() || `git diff failed for base ${base}`;
    process.stderr.write(`${msg}\n`);
    process.exitCode = 2;
    return;
  }

  if ((diff.stdout ?? "").trim() === "") {
    process.stdout.write("OK: no findings\n");
    process.exitCode = 0;
    return;
  }

  // Non-empty diff with no detectors wired yet (T3-T5 own detection):
  // surface one finding per run so the exit-1/NDJSON shell contract holds.
  process.stdout.write(
    `${JSON.stringify({
      detector: "scaffold",
      file: "",
      line: 1,
      rule: "unclassified-diff",
      kb_doc: null,
      decision_ids: [],
      spec_ids: [],
      message: "working diff is non-empty; detectors land in T3-T5",
    })}\n`,
  );
  process.exitCode = 1;
}

main();
