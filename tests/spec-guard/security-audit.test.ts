// Security-audit hermetic unit tests — run/dsh-1 @ 7fb6d37, verdict PASS ea9c5f45.
// Covers the 6 audit requests against src/ as implemented. Hermetic: bogus
// refs only (git rev-parse fails before live-tree read), inline hunks,
// injected exec doubles. No network, no secrets, no live config.
//
// Prod behavior sources (read before writing):
//  (1) src/diff.mjs defaultExec + bin/spec-guard.mjs git(): spawnSync("git", argv-array)
//  (2) bin/spec-guard.mjs parseArgs: `--base` value undefined or startsWith("--") => usage error
//  (3) src/index.mjs isTestOrFixturePath(): fixtures/** skipped only with extension
//  (4) bin parseArgs errors => stderr usage + exit 2; runScan diff failure => exit 2, generic stderr
//  (5) src/detectors/ac3.mjs detectAC3: text.includes(row.pattern), empty patterns filtered
//  (6) src/spec-guard/citations/gate.ts isResolvableKbDoc: kb:// + length > 5
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDiff } from "../../src/diff.mjs";
import { detectAC3 } from "../../src/detectors/ac3.mjs";
import { runScan, isTestOrFixturePath } from "../../src/index.mjs";
import { validateFinding, auditFindings } from "../../src/spec-guard/citations/gate.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(here, "../../bin/spec-guard.mjs");

function run(args: string[]) {
  return spawnSync("node", [BIN, ...args], { encoding: "utf8" });
}

function noStack(stderr: string) {
  assert.ok(!stderr.includes("    at "), "stderr must not carry a stack trace");
  assert.equal(stderr.includes("ECONNREFUSED"), false, "stderr must not leak transport internals");
}

describe("security audit (run/dsh-1 @7fb6d37)", () => {
  it("(1) diff acquisition travels as array-form argv, base as one literal element", async () => {
    const seen: string[][] = [];
    await assert.rejects(
      getDiff({
        base: "; rm -rf /",
        exec: (cmd: string[]) => {
          seen.push(cmd);
          assert.ok(Array.isArray(cmd), "exec must receive an argv array, never a shell string");
          return Promise.reject(new Error("fatal: bad revision"));
        },
      }),
    );
    assert.equal(seen.length, 1, "staged diff attempted once before failing");
    assert.ok(seen[0].includes("; rm -rf /"), "hostile base must be one literal argv element");
    assert.equal(seen[0].length, 4, "staged argv shape is [diff, base, --cached, --]");
  });

  it("(1b) unstaged diff call carries no base and no shell string", async () => {
    const seen: string[][] = [];
    const ok = "diff --git a/src/a.ts b/src/a.ts\n@@ -1,0 +1 @@\n+ok\n";
    await getDiff({
      base: "HEAD",
      exec: async (cmd: string[]) => {
        seen.push(cmd);
        return ok;
      },
    });
    assert.deepEqual(seen[1], ["diff", "--"], "unstaged call must be a fixed argv array");
  });

  it("(2) CLI rejects dash-prefixed --base values with exit 2 usage", () => {
    for (const evil of ["--diff", "--base", "--help"]) {
      const r = run(["--diff", "--base", evil]);
      assert.equal(r.status, 2, `dash-prefixed base must exit 2, got ${r.status}: ${evil}`);
      assert.equal(r.stdout, "", "usage error must print no findings on stdout");
      assert.match(r.stderr, /usage/, "stderr must be the generic usage line");
      noStack(r.stderr);
    }
    // Single-dash passes parseArgs (only "--" prefix is rejected there) but
    // fails closed at rev-parse: still exit 2 with a generic literal message.
    const single = run(["--diff", "--base", "-x"]);
    assert.equal(single.status, 2, "single-dash base must exit 2");
    assert.equal(single.stdout, "", "must print no findings on stdout");
    assert.match(single.stderr, /unknown base ref/, "stderr must name the literal ref generically");
    noStack(single.stderr);
  });

  it("(3) fixture-path bypass cannot escape: extension-bearing fixtures stay unscanned", async () => {
    assert.equal(isTestOrFixturePath("fixtures/with-findings"), false, "bare sentinel still scans");
    assert.equal(isTestOrFixturePath("fixtures/evil.ts"), true, "fixtures with extension are skipped");
    assert.equal(isTestOrFixturePath("fixtures/../src/api.ts"), true, "traversal-styled fixture path is skipped");
    const kbIndex = [
      { pattern: "EVIL-PATTERN-123", kb_doc: "kb://t/d", decision_ids: ["D1"], spec_ids: ["S1"] },
    ];
    const scoped = await runScan({
      hunks: [{ file: "fixtures/evil.ts", line: 1, text: "EVIL-PATTERN-123" }],
      kbIndex,
    });
    assert.deepEqual(scoped.findings, [], "finding in fixtures/evil.ts must be scoped out");
    const prod = await runScan({
      hunks: [{ file: "src/api.ts", line: 1, text: "EVIL-PATTERN-123" }],
      kbIndex,
    });
    assert.equal(prod.findings.length, 1, "same pattern in prod path must still fire");
  });

  it("(4) usage errors exit 2 with generic message, no stack or leak on stdout", () => {
    for (const args of [[], ["--bogus"], ["--diff", "--base"], ["--base", "HEAD"]]) {
      const r = run(args);
      assert.equal(r.status, 2, `usage error must exit 2 for ${JSON.stringify(args)}`);
      assert.equal(r.stdout, "", "usage error must print nothing on stdout");
      assert.match(r.stderr, /usage/, "stderr must be the generic usage line");
      noStack(r.stderr);
    }
  });

  it("(4b) runScan diff failure resolves exit 2 with no findings", async () => {
    const r = await runScan({
      getDiff: async () => {
        throw new Error("Error: connect ECONNREFUSED 10.0.0.9:5432\n    at TCPConnectWrap.afterConnect");
      },
    });
    assert.equal(r.exitCode, 2, "diff failure must resolve exit 2");
    assert.deepEqual(r.findings, [], "diff failure must yield no findings");
  });

  it("(5) AC3 uses literal includes semantics, never regex", () => {
    const evil = ".*)(";
    const kbIndex = [{ pattern: evil, kb_doc: "kb://t/d", decision_ids: ["D1"], spec_ids: ["S1"] }];
    const literal = detectAC3([{ file: "src/a.ts", line: 1, text: `prefix ${evil} suffix` }], kbIndex);
    assert.equal(literal.length, 1, "literal occurrence must match");
    const regexWould = detectAC3([{ file: "src/a.ts", line: 1, text: "anything at all" }], kbIndex);
    assert.deepEqual(regexWould, [], "plain text must not match .* )( as a regex");
  });

  it("(5b) AC3 ignores empty patterns and empty KB", () => {
    assert.deepEqual(
      detectAC3([{ file: "src/a.ts", line: 1, text: "x" }], []),
      [],
      "empty KB must yield no findings",
    );
    assert.deepEqual(
      detectAC3(
        [{ file: "src/a.ts", line: 1, text: "x" }],
        [{ pattern: "", kb_doc: "kb://t/d", decision_ids: ["D1"], spec_ids: ["S1"] }],
      ),
      [],
      "empty pattern rows must be filtered",
    );
  });

  it("(6) gate rejects non-kb:// kb_doc values", () => {
    const base = {
      detector: "t",
      file: "src/a.ts",
      line: 1,
      rule: "r",
      decision_ids: ["D1"],
      spec_ids: ["S1"],
      message: "m",
    };
    for (const kb_doc of ["", "https://kb/x", "kb://", "kb:/x", "KB://upper"]) {
      const r = validateFinding({ ...base, kb_doc } as never);
      assert.equal(r.ok, false, `kb_doc ${JSON.stringify(kb_doc)} must not validate`);
      assert.ok(r.missing.includes("kb_doc"), "kb_doc must be listed missing");
    }
    const ok = validateFinding({ ...base, kb_doc: "kb://spec-guard/x" } as never);
    assert.deepEqual(ok, { ok: true, missing: [] }, "well-formed kb:// must validate");
    const audit = auditFindings([{ ...base, kb_doc: "https://kb/x" } as never]);
    assert.equal(audit.exit, 1, "malformed cite must force exit 1");
    assert.equal(audit.defects[0].rule, "citation-unresolved", "malformed cite keeps loud-path rule");
  });
});
