import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAC2 } from "../../src/detectors/ac2.mjs";

// T4 — AC2 unscoped-endpoint detector (TC-SG-002).
// Interface: `detectAC2(hunks: Hunk[]): Finding[] detector="AC2-unscoped-endpoints" same envelope`
// Spec refs: FR-SG-002, AC-SG-002. AC-SG-004 excluded (peer scope): this file
// asserts envelope field presence/shape only, never citation-ID semantics.
// Hermetic: inline hunks only; never spawns the bin; never reads the live tree.

function hunk(file, line, text) {
  return { file, line, text };
}

const POS_TEXT = "app.get('/v2/widgets', handler);";
const SCOPED_TEXT = "// @spec-scope: specs/widgets.md\napp.get('/v2/widgets', handler);";

describe("detectAC2 (T4 AC-SG-002)", () => {
  it("fires at least one AC2 finding for a new endpoint with no owning spec scope", () => {
    const findings = detectAC2([hunk("src/routes.ts", 7, POS_TEXT)]);
    assert.ok(findings.length >= 1, "pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.detector, "AC2-unscoped-endpoints");
    }
  });

  it("fires zero findings for an annotated/scoped endpoint", () => {
    const findings = detectAC2([hunk("src/routes.ts", 7, SCOPED_TEXT)]);
    assert.deepEqual(findings, []);
  });

  it("names the specs searched in the message", () => {
    const findings = detectAC2([hunk("src/routes.ts", 7, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(typeof f.message, "string");
      assert.match(f.message, /spec/i, "message must report specs searched");
    }
  });

  it("carries the full finding envelope on every finding", () => {
    const findings = detectAC2([hunk("src/routes.ts", 7, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(typeof f.detector, "string");
      assert.equal(typeof f.file, "string");
      assert.equal(typeof f.line, "number");
      assert.equal(typeof f.rule, "string");
      assert.ok(f.rule.length > 0, "rule must be non-empty");
      assert.equal(typeof f.kb_doc, "string");
      assert.ok(Array.isArray(f.decision_ids), "decision_ids must be an array");
      assert.ok(Array.isArray(f.spec_ids), "spec_ids must be an array");
      assert.equal(typeof f.message, "string");
    }
  });

  it("emits uncited findings for runScan to cite from .spec-guard.json", () => {
    // nocites: detectors carry rule + location + evidence only; cites come
    // from config in the composition root, never from detector code.
    const findings = detectAC2([hunk("src/routes.ts", 7, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(f.rule, "unscoped-endpoint");
      assert.equal(f.kb_doc, "");
      assert.deepEqual(f.decision_ids, []);
      assert.deepEqual(f.spec_ids, []);
    }
  });

  it("echoes the hunk file and line on each finding", () => {
    const findings = detectAC2([hunk("src/other.ts", 33, POS_TEXT)]);
    assert.ok(findings.length >= 1);
    for (const f of findings) {
      assert.equal(f.file, "src/other.ts");
      assert.equal(f.line, 33);
    }
  });

  it("returns [] for empty hunks", () => {
    assert.deepEqual(detectAC2([]), []);
  });

  it("fires zero findings when no hunk text defines an endpoint", () => {
    const findings = detectAC2([hunk("src/util.ts", 2, "export const x = 1;")]);
    assert.deepEqual(findings, []);
  });
});
