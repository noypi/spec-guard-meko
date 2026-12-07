// TC-SG-004 — AC-SG-004 / FR-SG-004 / RULE-SG-002.
// Every finding cites kb_doc + decision_ids + spec_ids; a finding
// missing any citation is a defect and forces exit 1; an unresolvable
// cite surfaces as rule `citation-unresolved`, never silently.
// Public interface under test (PLAN sg-004 T1, verbatim):
//   T1 citation-gate src/citations/gate.ts with
//   validateFinding(f)->{ok,missing[]} and
//   auditFindings(fs)->{exit:0|1,defects}
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  makeFinding,
  makeUnresolvableCite,
} from "./helpers/citation-harness.ts";
import { validateFinding, auditFindings } from "../../src/spec-guard/citations/gate.ts";

test("pass: fully cited finding validates ok with no missing fields", () => {
  const result = validateFinding(makeFinding());
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
});

test("fail: missing kb_doc is reported", () => {
  const result = validateFinding(makeFinding({ kb_doc: "" }));
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("kb_doc"));
});

test("fail: absent kb_doc is reported", () => {
  const finding = makeFinding();
  // @ts-expect-error deliberate malformed input
  delete finding.kb_doc;
  const result = validateFinding(finding);
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("kb_doc"));
});

test("fail: empty decision_ids is reported", () => {
  const result = validateFinding(makeFinding({ decision_ids: [] }));
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("decision_ids"));
});

test("fail: empty spec_ids is reported", () => {
  const result = validateFinding(makeFinding({ spec_ids: [] }));
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("spec_ids"));
});

test("fail: unresolvable cite surfaces as citation-unresolved, never silent", () => {
  const result = validateFinding(makeUnresolvableCite());
  assert.equal(result.ok, false);
  const audit = auditFindings([makeUnresolvableCite()]);
  assert.equal(audit.exit, 1);
  assert.equal(audit.defects.length, 1);
  assert.equal(audit.defects[0].rule, "citation-unresolved");
});

test("audit: all cited findings exit 0 with no defects", () => {
  const audit = auditFindings([makeFinding(), makeFinding({ line: 20 })]);
  assert.equal(audit.exit, 0);
  assert.deepEqual(audit.defects, []);
});

test("audit: one missing citation forces exit 1 with that defect", () => {
  const audit = auditFindings([
    makeFinding(),
    makeFinding({ decision_ids: [] }),
  ]);
  assert.equal(audit.exit, 1);
  assert.equal(audit.defects.length, 1);
});

test("audit: empty finding list exits 0 (RULE-SG-001 clean diff)", () => {
  const audit = auditFindings([]);
  assert.equal(audit.exit, 0);
  assert.deepEqual(audit.defects, []);
});

test("audit: malformed entry is a defect, not a throw (ASSUMPTION)", () => {
  // @ts-expect-error deliberate malformed input
  const audit = auditFindings([null]);
  assert.equal(audit.exit, 1);
  assert.equal(audit.defects.length, 1);
});
