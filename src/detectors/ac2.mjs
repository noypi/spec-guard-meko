// T4 — AC2 unscoped-endpoint detector.
// Spec refs: FR-SG-002, AC-SG-002. Cites: kb_doc=specs-spec-guard-cli.md.
// Interface: `detectAC2(hunks: Hunk[]): Finding[] detector="AC2-unscoped-endpoints" same envelope`
//
// Flags new/changed endpoints with no owning spec scope; annotated/scoped
// (`@spec-scope:`) hunks stay silent. Q-SG-001 resolved-by-sg-002: the owning
// scope index is unresolvable, so every finding takes the loud path with
// rule="citation-unresolved" (still emitted, never silent). Message reports
// the specs searched. Pure function over inline hunks; no fs/env/network access.

import { toFinding } from "../findings.mjs";

const ENDPOINT_RE = /\b(?:app|router)\s*\.\s*(?:get|post|put|delete|patch|options|head|all)\s*\(\s*['"`/]/;
const SCOPED_RE = /@spec-scope\s*:/;

// FR-SG-002 scope cite (SPEC-SG v1.0): KB doc + DECISION/SPEC IDs from Meko.
// KB FR-SG-002 doc a8d354ef-3132-4576-871c-faea95149079; SPEC 75659f27-70bc-415b-b44e-24402a034e24;
// SPEC-KB 8301b242-02f0-462a-80b4-21d54091f0a9; ADOPT a55d0d4d-7254-4fcb-bc42-ac8762ac69ae;
// AGREE ed8102e2-c811-4d28-b046-6f1c6da54a50.
const AC2_CITE = {
  rule: "citation-unresolved",
  kb_doc: "kb://a8d354ef-3132-4576-871c-faea95149079",
  decision_ids: [
    "a55d0d4d-7254-4fcb-bc42-ac8762ac69ae",
    "ed8102e2-c811-4d28-b046-6f1c6da54a50",
  ],
  spec_ids: [
    "75659f27-70bc-415b-b44e-24402a034e24",
    "8301b242-02f0-462a-80b4-21d54091f0a9",
  ],
};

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
      toFinding("AC2-unscoped-endpoints", hunk, {
        ...AC2_CITE,
        message: `unscoped endpoint in ${hunk?.file ?? ""}:${hunk?.line ?? 0} has no owning spec scope (specs searched: specs/ index unresolvable; FR-SG-002/AC-SG-002 loud path)`,
      }),
    );
  }
  return findings;
}
