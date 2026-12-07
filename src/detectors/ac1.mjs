// T3 — AC1 error-envelope detector.
// Spec refs: FR-SG-001, AC-SG-001.
// Interface: `detectAC1(hunks: Hunk[]): Finding[] detector="AC1-error-envelope"
//   envelope {detector,file,line,rule,kb_doc,decision_ids,spec_ids,message}`
//
// Flags added/changed API error responses outside the standard envelope.
// Q-SG-001 resolved-by-sg-002: the KB envelope definition is unresolvable, so
// every finding takes the loud path with rule="citation-unresolved" (still
// emitted, never silent). Unknown/non-error patterns stay silent ([]).
// Pure function over inline hunks; no fs/env/network access.

import { toFinding } from "../findings.mjs";

const ERROR_STATUS_RE = /\.status\s*\(\s*[45]\d\d\s*\)/;
const CONFORMANT_RE = /error[\s\S]*code[\s\S]*message|code[\s\S]*message[\s\S]*error/;

// FR-SG-001 envelope cite (SPEC-SG v1.0): KB doc + DECISION/SPEC IDs from Meko.
// KB FR-SG-001 doc 2d036d3d-1691-4fd3-8ef8-e436beb045cb; SPEC 75659f27-70bc-415b-b44e-24402a034e24;
// SPEC-KB 8301b242-02f0-462a-80b4-21d54091f0a9; ADOPT a55d0d4d-7254-4fcb-bc42-ac8762ac69ae;
// AGREE ed8102e2-c811-4d28-b046-6f1c6da54a50.
const AC1_CITE = {
  rule: "citation-unresolved",
  kb_doc: "kb://2d036d3d-1691-4fd3-8ef8-e436beb045cb",
  decision_ids: [
    "a55d0d4d-7254-4fcb-bc42-ac8762ac69ae",
    "ed8102e2-c811-4d28-b046-6f1c6da54a50",
  ],
  spec_ids: [
    "75659f27-70bc-415b-b44e-24402a034e24",
    "8301b242-02f0-462a-80b4-21d54091f0a9",
  ],
};

function isErrorResponse(text) {
  return ERROR_STATUS_RE.test(text ?? "");
}

function isConformantEnvelope(text) {
  return CONFORMANT_RE.test(text ?? "");
}

export function detectAC1(hunks) {
  if (!Array.isArray(hunks) || hunks.length === 0) return [];
  const findings = [];
  for (const hunk of hunks) {
    const text = hunk?.text ?? "";
    if (!isErrorResponse(text)) continue;
    if (isConformantEnvelope(text)) continue;
    findings.push(
      toFinding("AC1-error-envelope", hunk, {
        ...AC1_CITE,
        message: `non-envelope error response in ${hunk?.file ?? ""}:${hunk?.line ?? 0} violates FR-SG-001/AC-SG-001 (envelope definition unresolvable; loud path)`,
      }),
    );
  }
  return findings;
}
