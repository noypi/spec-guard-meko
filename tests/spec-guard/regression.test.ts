import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { detectAC3 } from "../../src/detectors/ac3.mjs";
import {
  makePattern,
  makeKbDoc,
  makeKbDocJson,
  makeHunk,
  CLEAN_HUNK,
  REMOVED_ONLY_HUNK,
} from "./helpers/regression-harness.ts";
import { loadBugPatterns } from "../../src/spec-guard/regression/patterns.ts";
import { matchHunk } from "../../src/spec-guard/regression/match.ts";

// T5 — AC3 KB-regression detector (TC-SG-003).
// Interface: `detectAC3(hunks: Hunk[], kbIndex: Array<{pattern,kb_doc,decision_ids,spec_ids}>): Finding[] detector="AC3-kb-regression"; empty KB => []`
// Spec refs: FR-SG-003, AC-SG-003. AC-SG-004 excluded (peer scope): kb_doc /
// decision_ids / spec_ids values below are synthetic passthrough rows only.
// Hermetic: inline hunks + synthetic in-memory KB rows only; never spawns the
// bin; never reads the live tree; never touches a real KB.

function hunk(file, line, text) {
  return { file, line, text };
}

function kbRow() {
  return {
    pattern: "string-concat-sql-query",
    kb_doc: "kb://synthetic/BUG-001",
    decision_ids: ["DECISION-SYN-001"],
    spec_ids: ["SPEC-SYN-001"],
  };
}

describe("detectAC3 (T5 AC-SG-003)", () => {
  it("fires with the exact kb_doc cite when a hunk matches a recorded KB pattern", () => {
    const kb = [kbRow()];
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "query('SELECT * FROM t WHERE id = ' + id); // string-concat-sql-query")],
      kb,
    );
    assert.ok(findings.length >= 1, "pos KB pattern must fire");
    for (const f of findings) {
      assert.equal(f.detector, "AC3-kb-regression");
      assert.equal(f.kb_doc, "kb://synthetic/BUG-001", "must cite the exact KB doc");
    }
  });

  it("passes decision_ids and spec_ids through from the matched KB row", () => {
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "x // string-concat-sql-query")],
      [kbRow()],
    );
    assert.ok(findings.length >= 1);
    assert.deepEqual(findings[0].decision_ids, ["DECISION-SYN-001"]);
    assert.deepEqual(findings[0].spec_ids, ["SPEC-SYN-001"]);
  });

  it("stays silent for a never-recorded pattern", () => {
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "a brand-new pattern no KB row records")],
      [kbRow()],
    );
    assert.deepEqual(findings, []);
  });

  it("returns [] for an empty KB without fabricating findings", () => {
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "query('SELECT * FROM t WHERE id = ' + id); // string-concat-sql-query")],
      [],
    );
    assert.deepEqual(findings, []);
  });

  it("takes the loud unresolved path when the matched row carries no usable cite", () => {
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "x // string-concat-sql-query")],
      [{ pattern: "string-concat-sql-query", kb_doc: "", decision_ids: [], spec_ids: [] }],
    );
    assert.ok(findings.length >= 1, "must stay loud, never silent");
    assert.equal(findings[0].rule, "citation-unresolved");
  });

  it("echoes the hunk file and line on each finding", () => {
    const findings = detectAC3(
      [hunk("src/other.ts", 55, "x // string-concat-sql-query")],
      [kbRow()],
    );
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(f.file, "src/other.ts");
      assert.equal(f.line, 55);
    }
  });

  it("returns [] for empty hunks", () => {
    assert.deepEqual(detectAC3([], [kbRow()]), []);
  });

  it("carries the full finding envelope on every finding", () => {
    const findings = detectAC3(
      [hunk("src/db.ts", 21, "x // string-concat-sql-query")],
      [kbRow()],
    );
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(typeof f.detector, "string");
      assert.equal(typeof f.file, "string");
      assert.equal(typeof f.line, "number");
      assert.equal(typeof f.rule, "string");
      assert.ok(f.rule.length > 0);
      assert.equal(typeof f.kb_doc, "string");
      assert.ok(Array.isArray(f.decision_ids));
      assert.ok(Array.isArray(f.spec_ids));
      assert.equal(typeof f.message, "string");
    }
  });
});

// TC-SG-003 — AC-SG-003 / FR-SG-003 (KB-bug regression).
// A diff matching a bug pattern recorded in the KB exits non-zero with the
// matched bug + KB reference; every finding also carries kb_doc +
// DECISION/SPEC ids per AC-SG-004/RULE-SG-002.
// Public interfaces under test (PLAN adeede50 batch b1, per task brief):
//   T1 loadBugPatterns(KB doc JSON) -> BugPattern[]
//   T2 matchHunk(diff hunk, patterns) -> Finding[]
// ASSUMPTION (signatures): T1 accepts a parsed KB doc object or a JSON
// string and throws fail-closed on malformed input; T2 accepts a raw
// unified-diff hunk string, scans added (`+`) lines only, and returns
// gate.ts Finding envelopes with file/line parsed from the hunk header.
// Modules src/spec-guard/regression/patterns.ts and
// src/spec-guard/regression/match.ts do not exist yet — every test below
// is expected RED (import failure) until the coder implements the batch.

// ---- T1: loadBugPatterns ----

test("T1 pass: valid KB doc object returns every pattern with fields intact", () => {
  const patterns = loadBugPatterns(
    makeKbDoc([makePattern(), makePattern({ id: "KB-BUG-002" })]),
  );
  assert.equal(patterns.length, 2);
  assert.equal(patterns[0].id, "KB-BUG-001");
  assert.equal(patterns[1].id, "KB-BUG-002");
  assert.equal(patterns[0].kb_doc, "kb://spec-guard/known-bugs");
});

test("T1 pass: JSON string form parses identically to the object form", () => {
  const patterns = loadBugPatterns(makeKbDocJson([makePattern()]));
  assert.equal(patterns.length, 1);
  assert.equal(patterns[0].id, "KB-BUG-001");
});

test("T1 pass: empty patterns array returns empty (clean KB, no gate)", () => {
  assert.deepEqual(loadBugPatterns(makeKbDoc([])), []);
});

test("T1 fail-closed: malformed JSON string throws, never yields empty allow-list", () => {
  assert.throws(() => loadBugPatterns("{not-json"), Error);
});

test("T1 fail-closed: missing patterns field throws", () => {
  assert.throws(() => loadBugPatterns({}), Error);
});

test("T1 fail-closed: null doc throws", () => {
  assert.throws(() => loadBugPatterns(null), Error);
});

test("T1 fail-closed: pattern with uncompilable regex throws (no silent skip)", () => {
  assert.throws(() => loadBugPatterns(makeKbDoc([makePattern({ regex: "([" })])), Error);
});

test("T1 fail-closed: duplicate pattern ids throw", () => {
  const doc = makeKbDoc([makePattern(), makePattern()]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: non-kb:// kb_doc throws (citation integrity, RULE-SG-002)", () => {
  const doc = makeKbDoc([makePattern({ kb_doc: "UNRESOLVED::no-kb-match" })]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: empty-string decision_ids throws (MAJOR fix, RULE-SG-002)", () => {
  const doc = makeKbDoc([
    makePattern({ decision_ids: [""] }),
  ]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: empty-string spec_ids throws (MAJOR fix, RULE-SG-002)", () => {
  const doc = makeKbDoc([makePattern({ spec_ids: [""] })]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: non-string decision_ids throws (MAJOR fix)", () => {
  const doc = makeKbDoc([
    makePattern({ decision_ids: [123] as unknown as string[] }),
  ]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: non-string spec_ids throws (MAJOR fix)", () => {
  const doc = makeKbDoc([
    makePattern({ spec_ids: [null] as unknown as string[] }),
  ]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: empty decision_ids array throws (MAJOR fix)", () => {
  const doc = makeKbDoc([makePattern({ decision_ids: [] })]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

test("T1 fail-closed: empty spec_ids array throws (MAJOR fix)", () => {
  const doc = makeKbDoc([makePattern({ spec_ids: [] })]);
  assert.throws(() => loadBugPatterns(doc), Error);
});

// ---- T2: matchHunk ----

test("T2 pass: added line matching a pattern yields one cited finding", () => {
  const findings = matchHunk(makeHunk(["res.send(err);"]), [makePattern()]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, "KB-BUG-001");
  assert.equal(findings[0].kb_doc, "kb://spec-guard/known-bugs");
  assert.deepEqual(findings[0].decision_ids, ["DEC-001"]);
  assert.deepEqual(findings[0].spec_ids, ["SPEC-SG"]);
});

test("T2 pass: hunk location is parsed from the diff header", () => {
  const findings = matchHunk(makeHunk(["res.send(err);"], "src/app.ts", 10), [
    makePattern(),
  ]);
  assert.equal(findings[0].file, "src/app.ts");
  assert.equal(findings[0].line, 11);
});

test("T2 pass: clean hunk yields no findings (RULE-SG-001 clean diff)", () => {
  assert.deepEqual(matchHunk(CLEAN_HUNK, [makePattern()]), []);
});

test("T2 pass: match on a removed-only line yields no findings", () => {
  assert.deepEqual(matchHunk(REMOVED_ONLY_HUNK, [makePattern()]), []);
});

test("T2 pass: each matching pattern yields its own finding with its own rule", () => {
  const hunk = makeHunk(["res.send(err);", "legacyAuth(req);"]);
  const patterns = [makePattern(), makePattern({ id: "KB-BUG-002", regex: "legacyAuth" })];
  const findings = matchHunk(hunk, patterns);
  assert.equal(findings.length, 2);
  assert.deepEqual(
    findings.map((f) => f.rule).sort(),
    ["KB-BUG-001", "KB-BUG-002"],
  );
});

test("T2 pass: hunk with regex metacharacters is scanned literally, never throws", () => {
  const hunk = makeHunk(["const re = /.*(unclosed/; // payload .*([窗"]);
  assert.deepEqual(matchHunk(hunk, [makePattern()]), []);
});

test("T2 pass: empty pattern list yields no findings (ASSUMPTION)", () => {
  assert.deepEqual(matchHunk(makeHunk(["res.send(err);"]), []), []);
});

test("T2 pass: empty hunk yields no findings (ASSUMPTION)", () => {
  assert.deepEqual(matchHunk("", [makePattern()]), []);
});

test("T2 fail-closed: null pattern entry throws instead of silently gating nothing", () => {
  assert.throws(
    () =>
      matchHunk(makeHunk(["res.send(err);"]), [
        null as unknown as ReturnType<typeof makePattern>,
      ]),
    Error,
  );
});

test("T2 fail-closed: non-object pattern entry throws", () => {
  assert.throws(
    () =>
      matchHunk(makeHunk(["res.send(err);"]), [
        "KB-BUG-001" as unknown as ReturnType<typeof makePattern>,
      ]),
    Error,
  );
});

test("T2 fail-closed: pattern entry missing its regex throws", () => {
  const bad = { ...makePattern(), regex: undefined } as unknown as ReturnType<
    typeof makePattern
  >;
  assert.throws(() => matchHunk(makeHunk(["res.send(err);"]), [bad]), Error);
});

test("T2 fail-closed: pattern entry with uncompilable regex throws", () => {
  const bad = { ...makePattern(), regex: "([" };
  assert.throws(() => matchHunk(makeHunk(["res.send(err);"]), [bad]), Error);
});

// ---- T4: TC-SG-003 fixture end-to-end (AC-SG-003 + AC-SG-004) ----
// KB-bug-reintro diff -> loadBugPatterns -> matchHunk -> reportRegression
// => exit non-zero (1) with a cited finding (kb_doc + DECISION/SPEC ids).
// Dynamic import: report.ts does not exist yet, so this test alone is RED
// (module-not-found) while the T1/T2 tests above stay green.

test("T4 e2e: KB-bug-reintro diff exits non-zero with a cited finding", async () => {
  const { reportRegression } = await import(
    "../../src/spec-guard/regression/report.ts"
  );
  const patterns = loadBugPatterns(makeKbDocJson([makePattern()]));
  const hunk =
    "--- a/src/app.ts\n+++ b/src/app.ts\n@@ -10,2 +10,2 @@\n // context\n+res.send(err);";
  const findings = matchHunk(hunk, patterns);
  assert.equal(findings.length, 1);
  const report = reportRegression(findings);
  assert.equal(report.exit, 1);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].rule, "KB-BUG-001");
  assert.equal(report.findings[0].kb_doc, "kb://spec-guard/known-bugs");
  assert.deepEqual(report.findings[0].decision_ids, ["DEC-001"]);
  assert.deepEqual(report.findings[0].spec_ids, ["SPEC-SG"]);
  assert.deepEqual(report.defects, []);
});

// ---- Security: ReDoS boundedness (SEC e86245cb) ----
// An evil nested-quantifier pattern over a long line must complete within
// budget. FAILS until the coder hardens matching (timeout/length cap/
// safe-regex guard): unhardened V8 backtracking takes seconds here.

test("SEC redos: evil regex over a long line completes within budget", () => {
  const evil = makePattern({ id: "KB-EVIL", regex: "(a+)+$" });
  const longLine = `+${"a".repeat(26)}!`;
  const hunk = `--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,1 +1,1 @@\n // context\n${longLine}`;
  const started = Date.now();
  const findings = matchHunk(hunk, [evil]);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 1000, `matchHunk took ${elapsed}ms (budget 1000ms)`);
  assert.deepEqual(findings, []);
});

// ---- Security: cache boundedness (SEC e86245cb) ----
// matchHunk precompiles + caches one RegExp per unique pattern; an
// unbounded cache is a memory-DoS vector. ASSUMPTION: the hardened
// implementation caps intake at 1000 patterns and throws beyond it.

test("SEC cache: oversized pattern list is rejected instead of cached unboundedly", () => {
  const many = Array.from({ length: 1001 }, (_, i) =>
    makePattern({ id: `KB-BUG-${String(i).padStart(4, "0")}` }),
  );
  assert.throws(() => matchHunk(makeHunk(["res.send(err);"]), many), Error);
});
