// T5 — AC3 KB-regression detector.
// Spec refs: FR-SG-003, AC-SG-003. Cites: kb_doc from the matched kbIndex row.
// Interface: `detectAC3(hunks: Hunk[], kbIndex: Array<{pattern,kb_doc,decision_ids,spec_ids}>): Finding[]
//   detector="AC3-kb-regression"; empty KB => []`
//
// Flags hunks that reintroduce a recorded KB bug pattern. Pure function over
// inline hunks + caller-supplied synthetic index rows; no fs/env/network/KB
// calls — the caller owns index acquisition. Unknown patterns stay silent;
// empty KB (or empty hunks) => [] (never fabricate). A matched row with no
// usable cite takes the loud path with rule="citation-unresolved" (still
// emitted, never silent).

function hasUsableCite(row) {
  const kbDoc = row?.kb_doc;
  const decisions = Array.isArray(row?.decision_ids) ? row.decision_ids : [];
  const specs = Array.isArray(row?.spec_ids) ? row.spec_ids : [];
  return typeof kbDoc === "string" && kbDoc.length > 0 && decisions.length > 0 && specs.length > 0;
}

export function detectAC3(hunks, kbIndex) {
  if (!Array.isArray(hunks) || hunks.length === 0) return [];
  if (!Array.isArray(kbIndex) || kbIndex.length === 0) return [];
  const rows = kbIndex.filter((row) => typeof row?.pattern === "string" && row.pattern.length > 0);
  if (rows.length === 0) return [];
  const findings = [];
  for (const hunk of hunks) {
    const text = hunk?.text ?? "";
    for (const row of rows) {
      if (!text.includes(row.pattern)) continue;
      const loud = !hasUsableCite(row);
      findings.push({
        detector: "AC3-kb-regression",
        file: hunk?.file ?? "",
        line: hunk?.line ?? 0,
        rule: loud ? "citation-unresolved" : "kb-regression",
        kb_doc: row.kb_doc ?? "",
        decision_ids: Array.isArray(row.decision_ids) ? [...row.decision_ids] : [],
        spec_ids: Array.isArray(row.spec_ids) ? [...row.spec_ids] : [],
        message: `reintroduced KB bug pattern "${row.pattern}" in ${hunk?.file ?? ""}:${hunk?.line ?? 0} (kb_doc: ${row.kb_doc || "unresolvable; loud path"})`,
      });
    }
  }
  return findings;
}
