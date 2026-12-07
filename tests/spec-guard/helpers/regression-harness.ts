// Fixture harness for TC-SG-003 (AC-SG-003 / FR-SG-003 KB-bug regression).
// Builds KB doc JSON inputs and unified-diff hunk fixtures in-process.
// No KB reads, no filesystem, no network — all fixtures inline.
// ASSUMPTION: BugPattern shape {id, regex, kb_doc, decision_ids, spec_ids};
// a kb_doc counts as valid only when well-formed `kb://` (mirrors the
// TC-SG-004 citation-harness convention).

export interface BugPattern {
  id: string;
  regex: string;
  kb_doc: string;
  decision_ids: string[];
  spec_ids: string[];
}

export function makePattern(overrides: Partial<BugPattern> = {}): BugPattern {
  return {
    id: "KB-BUG-001",
    regex: "res\\.send\\(err\\)",
    kb_doc: "kb://spec-guard/known-bugs",
    decision_ids: ["DEC-001"],
    spec_ids: ["SPEC-SG"],
    ...overrides,
  };
}

export function makeKbDoc(patterns: BugPattern[] = [makePattern()]): {
  patterns: BugPattern[];
} {
  return { patterns };
}

export function makeKbDocJson(patterns: BugPattern[] = [makePattern()]): string {
  return JSON.stringify(makeKbDoc(patterns));
}

export function makeHunk(addedLines: string[], file = "src/app.ts", start = 10): string {
  const body = addedLines.map((l) => `+${l}`).join("\n");
  return `--- a/${file}\n+++ b/${file}\n@@ -${start},1 +${start},${addedLines.length} @@\n ${"// context"}\n${body}`;
}

export const CLEAN_HUNK = `--- a/src/app.ts
+++ b/src/app.ts
@@ -10,2 +10,2 @@
 // context
+res.send({ ok: true, data });
`;

export const REMOVED_ONLY_HUNK = `--- a/src/app.ts
+++ b/src/app.ts
@@ -10,2 +10,1 @@
 // context
-res.send(err)
`;
