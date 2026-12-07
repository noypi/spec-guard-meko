// TC-SG-003 T3 — AC-SG-003 / FR-SG-003 report step + RULE-SG-001/002.
// Public interface under test (ASSUMPTION — module does not exist yet;
// signatures inferred from gate.ts conventions per task brief):
//   reportRegression(findings: Finding[]) -> { exit: 0|1; findings: Finding[]; defects: Finding[]; summary: string }
// Behavior contract:
//   - exit mapping per RULE-SG-001: clean (no findings) => exit 0;
//     any reported finding => exit 1.
//   - every finding is passed through gate.ts validateFinding/auditFindings
//     per RULE-SG-002: uncited/unresolvable findings land in defects.
//   - summary is a human-readable, sanitized one-block string (no ANSI
//     escapes or control chars — SEC sanitization control).
//   - malformed entries are defects, never throws (mirrors auditFindings).
// Module src/spec-guard/regression/report.ts does not exist yet — every
// test below is expected RED (import failure) until the coder implements it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeFinding } from "./helpers/citation-harness.ts";
import { reportRegression } from "../../src/spec-guard/regression/report.ts";

test("T3 pass: clean findings exit 0 with no defects (RULE-SG-001 clean diff)", () => {
  const result = reportRegression([]);
  assert.equal(result.exit, 0);
  assert.deepEqual(result.defects, []);
  assert.deepEqual(result.findings, []);
});

test("T3 pass: clean report summary is a non-empty string", () => {
  const result = reportRegression([]);
  assert.equal(typeof result.summary, "string");
  assert.ok(result.summary.length > 0);
});

test("T3 pass: cited finding exits 1 with the finding preserved, no defects", () => {
  const result = reportRegression([makeFinding()]);
  assert.equal(result.exit, 1);
  assert.equal(result.findings.length, 1);
  assert.deepEqual(result.defects, []);
});

test("T3 pass: summary names the violated rule for a cited finding", () => {
  const result = reportRegression([makeFinding({ rule: "KB-BUG-001" })]);
  assert.ok(result.summary.includes("KB-BUG-001"));
});

test("T3 fail-closed: finding missing kb_doc exits 1 with one defect (RULE-SG-002)", () => {
  const result = reportRegression([makeFinding({ kb_doc: "" })]);
  assert.equal(result.exit, 1);
  assert.equal(result.defects.length, 1);
});

test("T3 fail-closed: unresolvable cite surfaces as citation-unresolved defect", () => {
  const result = reportRegression([
    makeFinding({ kb_doc: "UNRESOLVED::no-kb-match" }),
  ]);
  assert.equal(result.exit, 1);
  assert.equal(result.defects.length, 1);
  assert.equal(result.defects[0].rule, "citation-unresolved");
});

test("T3 fail-closed: malformed entry is a defect, never a throw", () => {
  const result = reportRegression([
    null as unknown as ReturnType<typeof makeFinding>,
  ]);
  assert.equal(result.exit, 1);
  assert.equal(result.defects.length, 1);
});

test("T3 fail-closed: one uncited finding among cited ones still exits 1", () => {
  const result = reportRegression([
    makeFinding(),
    makeFinding({ decision_ids: [] }),
  ]);
  assert.equal(result.exit, 1);
  assert.equal(result.findings.length, 2);
  assert.equal(result.defects.length, 1);
});

// SEC sanitization: ANSI escapes / control chars in a finding message must
// not survive into the report summary (terminal-escape injection).
test("SEC sanitization: summary strips ANSI escapes and control chars", () => {
  const evil = "hit\x1b[2J\x1b[1;31mRED\x1b[0m\x07done\nnew\x00line";
  const result = reportRegression([makeFinding({ message: evil })]);
  assert.equal(result.exit, 1);
  assert.ok(!result.summary.includes("\x1b"), "summary must not contain ESC");
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(result.summary), "summary must not contain control chars");
  assert.ok(result.summary.includes("hit"), "sanitized text stays readable");
  assert.ok(result.summary.includes("RED"), "sanitized text stays readable");
});
