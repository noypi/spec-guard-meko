// T4 — AC2 unscoped-endpoint detector.
// Spec refs: FR-SG-002, AC-SG-002.
// Interface: `detectAC2(hunks: Hunk[]): Finding[] detector="AC2-unscoped-endpoints" same envelope`
//
// Flags new/changed endpoints with no owning spec scope; annotated/scoped
// (`@spec-scope:`) hunks stay silent. Uncited by design (nocites): findings
// carry rule + location + evidence only (empty kb_doc/decision_ids/spec_ids).
// The composition root (runScan in src/index.mjs) attaches cites from the
// target repo's `.spec-guard.json` before gate validation; never emits an
// uncited finding (RULE-SG-002). Message reports the specs searched.
// Pure function over inline hunks; no fs/env/network access.

export const AC2_RULE = "unscoped-endpoint";

function rawFinding(hunk, message) {
  return {
    detector: "AC2-unscoped-endpoints",
    file: hunk?.file ?? "",
    line: hunk?.line ?? 0,
    rule: AC2_RULE,
    kb_doc: "",
    decision_ids: [],
    spec_ids: [],
    message,
  };
}

const ENDPOINT_RE = /\b(?:app|router)\s*\.\s*(?:get|post|put|delete|patch|options|head|all)\s*\(\s*['"`/]/;
const SCOPED_RE = /@spec-scope\s*:/;

function definesEndpoint(text) {
  return ENDPOINT_RE.test(text ?? "");
}

function isScoped(text) {
  return SCOPED_RE.test(text ?? "");
}

export function detectAC2(hunks) {
  if (!Array.isArray(hunks) || hunks.length === 0) return [];
  const findings = [];
  for (const hunk of hunks) {
    const text = hunk?.text ?? "";
    if (!definesEndpoint(text)) continue;
    if (isScoped(text)) continue;
    findings.push(
      rawFinding(
        hunk,
        `unscoped endpoint in ${hunk?.file ?? ""}:${hunk?.line ?? 0} has no owning spec scope (specs searched: specs/ index unresolvable; FR-SG-002/AC-SG-002; cite resolved from .spec-guard.json by runScan)`,
      ),
    );
  }
  return findings;
}
