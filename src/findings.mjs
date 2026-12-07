// T6 — Finding envelope builder (sg-002 normative envelope).
// Spec refs: RULE-SG-002, FR-SG-004, SG-002. Cites: kb_doc f215a5c5.
// Interface: `toFinding(detector, hunk, cite): Finding`
// envelope {detector,file,line,rule,kb_doc,decision_ids,spec_ids,message}`.
// Unresolvable cite => rule="citation-unresolved", still emitted, never null.

export function toFinding(detector, hunk, cite = {}) {
  const rule = typeof cite?.rule === "string" ? cite.rule : "";
  const kbDoc = typeof cite?.kb_doc === "string" ? cite.kb_doc : "";
  const decisions = Array.isArray(cite?.decision_ids) ? [...cite.decision_ids] : [];
  const specs = Array.isArray(cite?.spec_ids) ? [...cite.spec_ids] : [];
  const message = typeof cite?.message === "string" && cite.message.length > 0
    ? cite.message
    : `${detector} finding in ${hunk?.file ?? ""}:${hunk?.line ?? 0}`;
  const usable = rule.length > 0 && kbDoc.length > 0 && decisions.length > 0 && specs.length > 0;
  return {
    detector,
    file: hunk?.file ?? "",
    line: hunk?.line ?? 0,
    rule: usable ? rule : "citation-unresolved",
    kb_doc: kbDoc,
    decision_ids: decisions,
    spec_ids: specs,
    message,
  };
}
