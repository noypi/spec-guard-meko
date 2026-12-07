// T3 — AC1 error-envelope detector.
// Spec refs: FR-SG-001, AC-SG-001.
// Interface: `detectAC1(hunks: Hunk[]): Finding[] detector="AC1-error-envelope"
//   envelope {detector,file,line,rule,kb_doc,decision_ids,spec_ids,message}`
//
// Flags added/changed API error responses outside the standard envelope.
// Uncited by design (nocites): findings carry rule + location + evidence
// only (empty kb_doc/decision_ids/spec_ids). The composition root
// (runScan in src/index.mjs) attaches cites from the target repo's
// `.spec-guard.json` before gate validation; never emits an uncited
// finding (RULE-SG-002). Unknown/non-error patterns stay silent ([]).
// Pure function over inline hunks; no fs/env/network access.

export const AC1_RULE = "error-envelope";

function rawFinding(hunk, message) {
  return {
    detector: "AC1-error-envelope",
    file: hunk?.file ?? "",
    line: hunk?.line ?? 0,
    rule: AC1_RULE,
    kb_doc: "",
    decision_ids: [],
    spec_ids: [],
    message,
  };
}

const ERROR_STATUS_RE = /\.status\s*\(\s*[45]\d\d\s*\)/;
const CONFORMANT_RE = /error[\s\S]*code[\s\S]*message|code[\s\S]*message[\s\S]*error/;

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
      rawFinding(
        hunk,
        `non-envelope error response in ${hunk?.file ?? ""}:${hunk?.line ?? 0} violates FR-SG-001/AC-SG-001 (cite resolved from .spec-guard.json by runScan)`,
      ),
    );
  }
  return findings;
}
