// Citation-gate integration (AC-SG-004 lock for review 0a469d1d fix fdfe4de;
// nocites: detectors emit uncited findings, runScan attaches cites from config).
// Real detector functions on fixture inputs -> runScan cite attach ->
// gate.ts validateFinding/auditFindings.
// Spec: spec-guard-cli.md (FR-SG-001..002, FR-SG-004, AC-SG-004). Hermetic:
// inline hunks + injected synthetic citations map only; no network, no fs,
// no env, no live KB. No real IDs anywhere — all cites are synthetic
// fixtures following the kb://spec-guard/… peer pattern.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAC1 } from "../../src/detectors/ac1.mjs";
import { detectAC2 } from "../../src/detectors/ac2.mjs";
import { runScan } from "../../src/index.mjs";
import { validateFinding, auditFindings } from "../../src/spec-guard/citations/gate.ts";

const CITATIONS = {
  "error-envelope": {
    kb_doc: "kb://spec-guard/error-envelope",
    decision_ids: ["DECISION-SYNTHETIC"],
    spec_ids: ["SPEC-SYNTHETIC"],
  },
  "unscoped-endpoint": {
    kb_doc: "kb://spec-guard/unscoped-endpoint",
    decision_ids: ["DECISION-SYNTHETIC"],
    spec_ids: ["SPEC-SYNTHETIC"],
  },
};
const KB_SHAPE = /^kb:\/\/[A-Za-z0-9/_-]+$/;

function ac1Hunk() {
  return { file: "src/api.ts", line: 5, text: "res.status(500).json({ msg: 'boom' });" };
}

function ac2Hunk() {
  return { file: "src/routes.ts", line: 7, text: "app.get('/v2/widgets', handler);" };
}

describe("citations-integration (nocites: config-attached cites)", () => {
  it("AC1 detector emits uncited findings for the composition root to cite", () => {
    const findings = detectAC1([ac1Hunk()]);
    assert.ok(findings.length >= 1, "AC1 pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.rule, "error-envelope");
      assert.equal(f.kb_doc, "");
      assert.deepEqual(f.decision_ids, []);
      assert.deepEqual(f.spec_ids, []);
    }
  });

  it("AC2 detector emits uncited findings for the composition root to cite", () => {
    const findings = detectAC2([ac2Hunk()]);
    assert.ok(findings.length >= 1, "AC2 pos hunk must fire");
    for (const f of findings) {
      assert.equal(f.rule, "unscoped-endpoint");
      assert.equal(f.kb_doc, "");
      assert.deepEqual(f.decision_ids, []);
      assert.deepEqual(f.spec_ids, []);
    }
  });

  it("runScan attaches the fixture config cite and validates ok (AC1)", async () => {
    const r = await runScan({ hunks: [ac1Hunk()], citations: CITATIONS });
    assert.equal(r.exitCode, 1);
    assert.ok(r.findings.length >= 1, "AC1 pos hunk must fire");
    for (const f of r.findings) {
      assert.equal(f.kb_doc, "kb://spec-guard/error-envelope");
      assert.match(f.kb_doc, KB_SHAPE);
      const v = validateFinding(f);
      assert.equal(v.ok, true);
      assert.deepEqual(v.missing, []);
    }
  });

  it("runScan attaches the fixture config cite and validates ok (AC2)", async () => {
    const r = await runScan({ hunks: [ac2Hunk()], citations: CITATIONS });
    assert.equal(r.exitCode, 1);
    assert.ok(r.findings.length >= 1, "AC2 pos hunk must fire");
    for (const f of r.findings) {
      assert.equal(f.kb_doc, "kb://spec-guard/unscoped-endpoint");
      assert.match(f.kb_doc, KB_SHAPE);
      const v = validateFinding(f);
      assert.equal(v.ok, true);
      assert.deepEqual(v.missing, []);
    }
  });

  it("auditFindings over mixed AC1+AC2 cited batch reports zero violations", async () => {
    const r = await runScan({ hunks: [ac1Hunk(), ac2Hunk()], citations: CITATIONS });
    assert.ok(r.findings.length >= 2, "mixed batch must hold one finding per detector");
    const audit = auditFindings(r.findings);
    assert.equal(audit.exit, 0);
    assert.deepEqual(audit.defects, []);
  });

  it("missing citations file exits 2 with a usage error, never an uncited finding", async () => {
    const r = await runScan({
      hunks: [ac1Hunk()],
      citationsPath: "/nonexistent-dir/.spec-guard.json",
    });
    assert.equal(r.exitCode, 2);
    assert.deepEqual(r.findings, []);
    assert.match(String(r.error), /\.spec-guard\.json/);
  });

  it("unknown rule exits 2 with a usage error, never an uncited finding", async () => {
    const r = await runScan({
      hunks: [ac1Hunk()],
      citations: { "unscoped-endpoint": CITATIONS["unscoped-endpoint"] },
    });
    assert.equal(r.exitCode, 2);
    assert.deepEqual(r.findings, []);
    assert.match(String(r.error), /no citations mapping for rule "error-envelope"/);
  });

  it("malformed cites exit 2 (non-kb:// kb_doc, empty id lists)", async () => {
    for (const bad of [
      {
        "error-envelope": {
          kb_doc: "https://kb/x",
          decision_ids: ["DECISION-SYNTHETIC"],
          spec_ids: ["SPEC-SYNTHETIC"],
        },
      },
      {
        "error-envelope": {
          kb_doc: "kb://spec-guard/error-envelope",
          decision_ids: [],
          spec_ids: [],
        },
      },
    ]) {
      const r = await runScan({ hunks: [ac1Hunk()], citations: bad });
      assert.equal(r.exitCode, 2, `malformed cite must exit 2: ${JSON.stringify(bad)}`);
      assert.deepEqual(r.findings, [], "malformed cite must emit no findings");
    }
  });

  it("negative: hand-built finding with empty decision_ids FAILS validation (GR-08 T1.12 fix-pin)", () => {
    const bad = {
      detector: "AC1-error-envelope",
      file: "src/api.ts",
      line: 5,
      rule: "error-envelope",
      kb_doc: "kb://spec-guard/error-envelope",
      decision_ids: [],
      spec_ids: ["SPEC-SYNTHETIC"],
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
