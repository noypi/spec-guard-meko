import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScan } from "../../src/index.mjs";
import { toFinding } from "../../src/findings.mjs";

// T6 — Finding envelope + scan wiring + exit contract (TC-SG-001..003 wiring).
// Interface: `runScan(opts): Promise<{findings: Finding[], exitCode: 0|1|2}>; toFinding(detector,hunk,cite): Finding rule="citation-unresolved" when unresolvable exit 1`
// Spec refs: API-SG-001, RULE-SG-001, RULE-SG-002, FR-SG-001..003.
// AC-SG-004 excluded (peer scope): this file asserts envelope field
// presence/shape only, never citation-ID semantics.
// Hermetic (T1.12): inline hunks + committed fixtures only; injected
// getDiff fakes; never spawns the bin; never reads the live tree.
// ASSUMPTION S1: `opts` accepts `{ hunks }` (direct inline hunks, hermetic)
// and/or `{ getDiff }` (async hunk supplier); extra opts (e.g. legacy
// `{ kbIndex }`) are ignored. The coder reconciles call sites if the Real
// names them differently — expected behavior below is unchanged.

const here = path.dirname(fileURLToPath(import.meta.url));
const POS_TEXT = fs.readFileSync(path.join(here, "../../fixtures/scan-pos.txt"), "utf8").trim();
const CLEAN_TEXT = fs.readFileSync(path.join(here, "../../fixtures/scan-clean.txt"), "utf8").trim();

// Synthetic fixture citations (nocites): runScan attaches these to the
// uncited detector findings. No real IDs — kb://spec-guard/… peer pattern.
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

function hunk(file, line, text) {
  return { file, line, text };
}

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

function assertNdjsonRoundTrip(findings) {
  for (const f of findings) {
    const line = JSON.stringify(f);
    assert.doesNotThrow(() => JSON.parse(line), `finding must be NDJSON-serializable: ${line}`);
    assert.deepEqual(JSON.parse(line), f);
  }
}

describe("toFinding (T6 envelope builder)", () => {
  it("builds the full envelope echoing the hunk file and line", () => {
    const f = toFinding("AC1-error-envelope", hunk("src/api.ts", 12, POS_TEXT), {
      rule: "envelope-shape",
      kb_doc: "kb://synthetic/ENV-001",
      decision_ids: ["DECISION-SYN-001"],
      spec_ids: ["SPEC-SYN-001"],
      message: "error response outside the standard envelope",
    });
    assertEnvelopeShape(f);
    assert.equal(f.detector, "AC1-error-envelope");
    assert.equal(f.file, "src/api.ts");
    assert.equal(f.line, 12);
  });

  it("takes the loud unresolved path when the cite is unresolvable", () => {
    // sg-002 normative: unresolvable citation => rule="citation-unresolved",
    // still emitted, never silent.
    const f = toFinding("AC1-error-envelope", hunk("src/api.ts", 12, POS_TEXT), {
      rule: "",
      kb_doc: "",
      decision_ids: [],
      spec_ids: [],
      message: "cite unresolvable",
    });
    assert.ok(f, "unresolvable cite must still yield a finding, never silent");
    assert.equal(f.rule, "citation-unresolved");
    assertEnvelopeShape(f);
  });
});

describe("runScan (T6 scan wiring + exit contract)", () => {
  it("resolves exit 0 with no findings on a clean diff", async () => {
    const r = await runScan({ hunks: [hunk("src/api.ts", 3, CLEAN_TEXT)], kbIndex: [] });
    assert.deepEqual(r.findings, []);
    assert.equal(r.exitCode, 0);
  });

  it("resolves exit 1 with NDJSON findings when a violation hunk is present", async () => {
    const r = await runScan({ hunks: [hunk("src/api.ts", 12, POS_TEXT)], citations: CITATIONS });
    assert.ok(r.findings.length >= 1, "violation hunk must fire");
    assert.equal(r.exitCode, 1);
    assertNdjsonRoundTrip(r.findings);
  });

  it("resolves exit 2 with no findings when the citations config is missing", async () => {
    // nocites: uncited findings are never emitted (RULE-SG-002); a missing
    // file is a usage error telling the user to add the mapping.
    const r = await runScan({
      hunks: [hunk("src/api.ts", 12, POS_TEXT)],
      citationsPath: "/nonexistent-dir/.spec-guard.json",
    });
    assert.equal(r.exitCode, 2);
    assert.deepEqual(r.findings, []);
    assert.match(String(r.error), /\.spec-guard\.json/);
  });

  it("resolves exit 2 with no findings on unknown-rule and malformed cites", async () => {
    const unknownRule = await runScan({
      hunks: [hunk("src/api.ts", 12, POS_TEXT)],
      citations: { "unscoped-endpoint": CITATIONS["unscoped-endpoint"] },
    });
    assert.equal(unknownRule.exitCode, 2);
    assert.deepEqual(unknownRule.findings, []);
    const malformed = await runScan({
      hunks: [hunk("src/api.ts", 12, POS_TEXT)],
      citations: {
        "error-envelope": {
          kb_doc: "https://kb/x",
          decision_ids: ["DECISION-SYNTHETIC"],
          spec_ids: ["SPEC-SYNTHETIC"],
        },
      },
    });
    assert.equal(malformed.exitCode, 2);
    assert.deepEqual(malformed.findings, []);
  });

  it("resolves exit 2 when diff acquisition fails", async () => {
    const r = await runScan({
      getDiff: async () => {
        const err = new Error("git failure (synthetic)");
        err.name = "DiffError";
        throw err;
      },
    });
    assert.equal(r.exitCode, 2);
  });

  it("carries the full finding envelope on every wired finding", async () => {
    const r = await runScan({ hunks: [hunk("src/api.ts", 12, POS_TEXT)], citations: CITATIONS });
    assert.ok(r.findings.length >= 1);
    for (const f of r.findings) assertEnvelopeShape(f);
  });

  it("resolves exit 0 with [] for empty hunks", async () => {
    const r = await runScan({ hunks: [], kbIndex: [] });
    assert.deepEqual(r.findings, []);
    assert.equal(r.exitCode, 0);
  });
});
