import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAC3 } from "../../src/detectors/ac3.mjs";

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
