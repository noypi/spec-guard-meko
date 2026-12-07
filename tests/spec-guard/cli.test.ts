import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(here, "../../bin/spec-guard.mjs");

function run(args: string[]) {
  return spawnSync("node", [BIN, ...args], { encoding: "utf8" });
}

// T1 — Scaffold package + `spec-guard --diff` entrypoint.
// Interface: `spec-guard --diff [--base <ref>]: exit 0 clean / 1 findings / 2 usage-git-error; stdout NDJSON findings`
// Spec refs: API-SG-001, RULE-SG-001, FR-SG-001..003 (CLI shell only).

describe("spec-guard --diff entrypoint (T1)", () => {
  it("exits 0 and prints an OK summary on a clean diff", () => {
    const r = run(["--diff"]);
    assert.equal(r.status, 0, `expected exit 0, stderr: ${r.stderr}`);
    assert.match(r.stdout, /OK/, "clean run must print an OK summary");
  });

  it("uses merge-base as the default base when --base is omitted", () => {
    // No --base flag at all: a usage/git error here (exit 2) would mean the
    // default base was not applied. Either a clean (0) or findings (1) exit
    // proves the default resolved; only exit 2 is a failure of this case.
    const r = run(["--diff"]);
    assert.notEqual(r.status, 2, `default base must resolve, stderr: ${r.stderr}`);
    assert.equal(r.stderr, "", `bin must run without crashing, stderr: ${r.stderr}`);
  });

  it("exits 1 and prints one NDJSON finding object per line when findings exist", () => {
    // Driven by fixture diff via --base pointing at a findings fixture ref.
    // The scaffold must surface scan findings on stdout as NDJSON, exit 1.
    const r = run(["--diff", "--base", "fixtures/with-findings"]);
    assert.equal(r.status, 1, `expected exit 1, stderr: ${r.stderr}`);
    const lines = r.stdout.trim().split("\n").filter(Boolean);
    assert.ok(lines.length >= 1, "must print at least one finding line");
    for (const line of lines) {
      assert.doesNotThrow(() => JSON.parse(line), `each line must be JSON: ${line}`);
    }
  });

  it("exits 2 when the required --diff flag is missing", () => {
    const r = run([]);
    assert.equal(r.status, 2, `expected exit 2, stdout: ${r.stdout} stderr: ${r.stderr}`);
  });

  it("exits 2 on an unknown flag", () => {
    const r = run(["--diff", "--frobnicate"]);
    assert.equal(r.status, 2, `expected exit 2, stdout: ${r.stdout} stderr: ${r.stderr}`);
  });

  it("exits 2 when the base ref is unreadable", () => {
    const r = run(["--diff", "--base", "refs/nonexistent/does-not-exist"]);
    assert.equal(r.status, 2, `expected exit 2, stdout: ${r.stdout} stderr: ${r.stderr}`);
  });
});
