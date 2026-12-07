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
    findings.push({
      detector: "AC1-error-envelope",
      file: hunk?.file ?? "",
      line: hunk?.line ?? 0,
      rule: "citation-unresolved",
      kb_doc: "specs-spec-guard-cli.md",
      decision_ids: [],
      spec_ids: [],
      message: `non-envelope error response in ${hunk?.file ?? ""}:${hunk?.line ?? 0} violates FR-SG-001/AC-SG-001 (envelope definition unresolvable; loud path)`,
    });
  }
  return findings;
}
