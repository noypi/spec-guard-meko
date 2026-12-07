// Citation-gate integration (AC-SG-004 lock for review 0a469d1d fix fdfe4de).
// Real detector functions on fixture inputs -> gate.ts validateFinding/auditFindings.
// Spec: spec-guard-cli.md (FR-SG-001..003, AC-SG-004). Hermetic: inline hunks +
// synthetic in-memory KB row only; no network, no fs, no env, no live KB.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAC1 } from "../../src/detectors/ac1.mjs";
import { detectAC2 } from "../../src/detectors/ac2.mjs";
import { detectAC3 } from "../../src/detectors/ac3.mjs";
import { validateFinding, auditFindings } from "../../src/spec-guard/citations/gate.ts";

const FR1 = "2d036d3d-1691-4fd3-8ef8-e436beb045cb";
const FR2 = "a8d354ef-3132-4576-871c-faea95149079";
const FR3 = "3850b8a2-1cd9-47c0-af86-7a0d5f8980b5";
const KB_SHAPE = /^kb:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function ac1Hunk() {
  return { file: "src/api.ts", line: 5, text: "res.status(500).json({ msg: 'boom' });" };
}

function ac2Hunk() {
  return { file: "src/routes.ts", line: 7, text: "app.get('/v2/widgets', handler);" };
}

function ac3Hunk() {
  return { file: "src/db.ts", line: 21, text: "q('SELECT * FROM t WHERE id = ' + id); // string-concat-sql-query" };
}

function ac3KbRow() {
  return {
    pattern: "string-concat-sql-query",
    kb_doc: `kb://${FR3}`,
    decision_ids: ["a55d0d4d-7254-4fcb-bc42-ac8762ac69ae"],
    spec_ids: ["75659f27-70bc-415b-b44e-24402a034e24"],
  };
}

describe("citations-integration (review 0a469d1d fix fdfe4de)", () => {
  it("AC1 detector finding validates ok with exact FR-SG-001 kb_doc", () => {
    const findings = detectAC1([ac1Hunk()]);
    assert.ok(findings.length >= 1, "AC1 pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.kb_doc, `kb://${FR1}`);
      assert.match(f.kb_doc, KB_SHAPE);
      const r = validateFinding(f);
      assert.equal(r.ok, true);
      assert.deepEqual(r.missing, []);
    }
  });

  it("AC2 detector finding validates ok with exact FR-SG-002 kb_doc", () => {
    const findings = detectAC2([ac2Hunk()]);
    assert.ok(findings.length >= 1, "AC2 pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.kb_doc, `kb://${FR2}`);
      assert.match(f.kb_doc, KB_SHAPE);
      const r = validateFinding(f);
      assert.equal(r.ok, true);
      assert.deepEqual(r.missing, []);
    }
  });

  it("AC3 detector finding validates ok with exact FR-SG-003 kb_doc", () => {
    const findings = detectAC3([ac3Hunk()], [ac3KbRow()]);
    assert.ok(findings.length >= 1, "AC3 pos pattern must fire");
    for (const f of findings) {
      assert.equal(f.kb_doc, `kb://${FR3}`);
      assert.match(f.kb_doc, KB_SHAPE);
      const r = validateFinding(f);
      assert.equal(r.ok, true);
      assert.deepEqual(r.missing, []);
    }
  });

  it("auditFindings over mixed AC1+AC2+AC3 batch reports zero violations", () => {
    const batch = [
      ...detectAC1([ac1Hunk()]),
      ...detectAC2([ac2Hunk()]),
      ...detectAC3([ac3Hunk()], [ac3KbRow()]),
    ];
    assert.ok(batch.length >= 3, "mixed batch must hold one finding per detector");
    const audit = auditFindings(batch);
    assert.equal(audit.exit, 0);
    assert.deepEqual(audit.defects, []);
  });

  it("negative: hand-built finding with empty decision_ids FAILS validation (GR-08 T1.12 fix-pin)", () => {
    const bad = {
      detector: "AC1-error-envelope",
      file: "src/api.ts",
      line: 5,
      rule: "citation-unresolved",
      kb_doc: `kb://${FR1}`,
      decision_ids: [],
      spec_ids: ["75659f27-70bc-415b-b44e-24402a034e24"],
      message: "hand-built negative case",
    };
    const r = validateFinding(bad);
    assert.equal(r.ok, false);
    assert.ok(r.missing.includes("decision_ids"));
  });

  it("negative: pre-fix shape (bare filename cite, empty ids) FAILS validation inline", () => {
    // Pre-fix shape from 32f6b8d-era detectors (fixed by fdfe4de); asserted
    // inline here against the live gate — the commit itself is NOT reverted.
    const preFix = {
      detector: "AC1-error-envelope",
      file: "src/api.ts",
      line: 5,
      rule: "citation-unresolved",
      kb_doc: "specs-spec-guard-cli.md",
      decision_ids: [],
      spec_ids: [],
      message: "pre-fix shape must not pass the gate",
    };
    const r = validateFinding(preFix);
    assert.equal(r.ok, false);
    assert.ok(r.missing.includes("kb_doc"));
    assert.ok(r.missing.includes("decision_ids"));
    assert.ok(r.missing.includes("spec_ids"));
    const audit = auditFindings([preFix]);
    assert.equal(audit.exit, 1);
    assert.equal(audit.defects.length, 1);
  });
});
