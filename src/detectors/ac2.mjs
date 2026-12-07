// T4 — AC2 unscoped-endpoint detector.
// Spec refs: FR-SG-002, AC-SG-002. Cites: kb_doc=specs-spec-guard-cli.md.
// Interface: `detectAC2(hunks: Hunk[]): Finding[] detector="AC2-unscoped-endpoints" same envelope`
//
// Flags new/changed endpoints with no owning spec scope; annotated/scoped
// (`@spec-scope:`) hunks stay silent. Q-SG-001 resolved-by-sg-002: the owning
// scope index is unresolvable, so every finding takes the loud path with
// rule="citation-unresolved" (still emitted, never silent). Message reports
// the specs searched. Pure function over inline hunks; no fs/env/network access.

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
    findings.push({
      detector: "AC2-unscoped-endpoints",
      file: hunk?.file ?? "",
      line: hunk?.line ?? 0,
      rule: "citation-unresolved",
      kb_doc: "specs-spec-guard-cli.md",
      decision_ids: [],
      spec_ids: [],
      message: `unscoped endpoint in ${hunk?.file ?? ""}:${hunk?.line ?? 0} has no owning spec scope (specs searched: specs/ index unresolvable; FR-SG-002/AC-SG-002 loud path)`,
    });
  }
  return findings;
}
