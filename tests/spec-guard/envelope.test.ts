import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAC1 } from "../../src/detectors/ac1.mjs";

// T3 — AC1 error-envelope detector (TC-SG-001).
// Interface: `detectAC1(hunks: Hunk[]): Finding[] detector="AC1-error-envelope" envelope {detector,file,line,rule,kb_doc,decision_ids,spec_ids,message}`
// Spec refs: FR-SG-001, AC-SG-001. AC-SG-004 excluded (peer scope): this file
// asserts envelope field presence/shape only, never citation-ID semantics.
// Hermetic: inline hunks only; never spawns the bin; never reads the live tree.

function hunk(file, line, text) {
  return { file, line, text };
}

const POS_TEXT = "res.status(500).send('boom');";
const CONFORMANT_TEXT = 'res.status(500).json({ error: { code: "E_INTERNAL", message: "boom" } });';

function assertEnvelopeShape(f) {
  assert.equal(typeof f.detector, "string");
  assert.equal(typeof f.file, "string");
  assert.equal(typeof f.line, "number");
  assert.equal(typeof f.rule, "string");
  assert.ok(f.rule.length > 0, "rule must be non-empty");
  assert.equal(typeof f.kb_doc, "string");
  assert.ok(Array.isArray(f.decision_ids), "decision_ids must be an array");
  assert.ok(Array.isArray(f.spec_ids), "spec_ids must be an array");
  assert.equal(typeof f.message, "string");
  assert.ok(f.message.length > 0, "message must be non-empty");
}

describe("detectAC1 (T3 AC-SG-001)", () => {
  it("fires at least one AC1 finding for a non-envelope error response", () => {
    const findings = detectAC1([hunk("src/api.ts", 12, POS_TEXT)]);
    assert.ok(findings.length >= 1, "pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.detector, "AC1-error-envelope");
    }
  });

  it("fires zero findings for a conformant-envelope error response", () => {
    const findings = detectAC1([hunk("src/api.ts", 12, CONFORMANT_TEXT)]);
    assert.deepEqual(findings, []);
  });

  it("carries the full finding envelope on every finding", () => {
    const findings = detectAC1([hunk("src/api.ts", 12, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) assertEnvelopeShape(f);
  });

  it("takes the loud unresolved path when the KB cite is unresolvable", () => {
    // Q-SG-001 resolved-by-sg-002: KB search returned 0 docs, so the envelope
    // definition is unresolvable — the finding must still be emitted with
    // rule="citation-unresolved", never silent.
    const findings = detectAC1([hunk("src/api.ts", 12, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    const loud = findings.filter((f) => f.rule === "citation-unresolved");
    assert.ok(loud.length >= 1, "unresolvable cite must stay loud via citation-unresolved");
  });

  it("echoes the hunk file and line on each finding", () => {
    const findings = detectAC1([hunk("src/other.ts", 42, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(f.file, "src/other.ts");
      assert.equal(f.line, 42);
    }
  });

  it("returns [] for empty hunks", () => {
    assert.deepEqual(detectAC1([]), []);
  });

  it("fires zero findings when no hunk text looks like an error response", () => {
    const findings = detectAC1([hunk("src/api.ts", 3, "export const x = 1;")]);
    assert.deepEqual(findings, []);
  });

  it("reports each offending hunk separately", () => {
    const findings = detectAC1([
      hunk("src/a.ts", 5, POS_TEXT),
      hunk("src/b.ts", 9, POS_TEXT),
    ]);
    const files = new Set(findings.map((f) => f.file));
    assert.ok(files.has("src/a.ts") && files.has("src/b.ts"), "each offending hunk must be reported");
  });
});
