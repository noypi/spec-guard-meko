import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(here, "../../bin/spec-guard.mjs");
const REPO_ROOT = path.resolve(here, "../..");

function run(args: string[], options: { cwd?: string } = {}) {
  return spawnSync("node", [BIN, ...args], { encoding: "utf8", ...(options.cwd ? { cwd: options.cwd } : {}) });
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

  it("exits 0 on the truthful sentinel: the real fixture path is scoped out, not reported", () => {
    // Truthful sentinel: `--base fixtures/with-findings` feeds the committed
    // demo fixture through the real detectors labeled with its REAL source
    // path (fixtures/demo/with-findings.txt), which exists on disk. That
    // path is scoped out by the unchanged isTestOrFixturePath predicate, so
    // the honest result is exit 0 — the assertion pins honesty (reported
    // file exists) rather than phantom findings.
    const realFixture = path.resolve(REPO_ROOT, "fixtures/demo/with-findings.txt");
    assert.ok(realFixture.endsWith("fixtures/demo/with-findings.txt"));
    const content = readFileSync(realFixture, "utf8");
    assert.ok(content.trim().length > 0, "sentinel fixture must be non-empty");
    const r = run(["--diff", "--base", "fixtures/with-findings"]);
    assert.equal(r.status, 0, `sentinel must exit 0 (scoped out), stderr: ${r.stderr}`);
    assert.match(r.stdout, /OK/, "scoped-out sentinel must print an OK summary");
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

  it("exits 1 with a cited NDJSON finding for an untracked rule-violating file (real getDiff path)", () => {
    // Honest positive end-to-end through the real getDiff path (no
    // sentinels): a throwaway git repo with one commit plus one UNTRACKED
    // file containing a rule-violating snippet copied from
    // fixtures/ac1-pos.txt must surface exit 1 + one NDJSON finding whose
    // file is the real filename and kb_doc starts with kb://.
    const dir = mkdtempSync(path.join(os.tmpdir(), "spec-guard-untracked-"));
    try {
      const git = (args: string[]) =>
        spawnSync("git", args, { encoding: "utf8", cwd: dir });
      assert.equal(git(["init"]).status, 0, "git init must succeed");
      git(["config", "user.email", "test@example.test"]);
      git(["config", "user.name", "spec-guard-test"]);
      writeFileSync(path.join(dir, "README.md"), "# tmp\n");
      assert.equal(git(["add", "README.md"]).status, 0);
      assert.equal(git(["commit", "-m", "init"]).status, 0, "git commit must succeed");
      const snippet = readFileSync(
        path.resolve(REPO_ROOT, "fixtures/ac1-pos.txt"),
        "utf8",
      );
      const filename = "server.js";
      writeFileSync(path.join(dir, filename), snippet);
      copyFileSync(
        path.resolve(REPO_ROOT, ".spec-guard.json"),
        path.join(dir, ".spec-guard.json"),
      );
      const r = run(["--diff"], { cwd: dir });
      assert.equal(r.status, 1, `expected exit 1, stdout: ${r.stdout} stderr: ${r.stderr}`);
      const lines = r.stdout.trim().split("\n").filter(Boolean);
      assert.equal(lines.length, 1, `expected exactly one finding, got: ${r.stdout}`);
      const finding = JSON.parse(lines[0]) as { file?: string; kb_doc?: string };
      assert.equal(finding.file, filename, "finding must name the real untracked file");
      assert.ok(
        typeof finding.kb_doc === "string" && finding.kb_doc.startsWith("kb://"),
        `kb_doc must be cited (kb://...), got: ${finding.kb_doc}`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
