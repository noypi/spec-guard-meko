// TC-SG-003 — AC-SG-003 / FR-SG-003 (KB-bug regression oracle).
// Loads bug patterns from a KB doc. Fail-closed: any malformed input
// throws instead of yielding an empty allow-list that would gate nothing.
import { hasNestedQuantifier } from "./match.ts";

export interface BugPattern {
  id: string;
  regex: string;
  kb_doc: string;
  decision_ids: string[];
  spec_ids: string[];
}

// SEC e86245cb: intake cap shared with matchHunk — fail closed instead of
// building an unbounded allow-list.
const MAX_PATTERNS = 1000;

function isKbDoc(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("kb://") &&
    value.length > "kb://".length
  );
}

export function loadBugPatterns(doc: unknown): BugPattern[] {
  let parsed: unknown = doc;
  if (typeof doc === "string") {
    try {
      parsed = JSON.parse(doc);
    } catch {
      throw new Error("loadBugPatterns: KB doc is not valid JSON");
    }
  }
  if (parsed === null || parsed === undefined || typeof parsed !== "object") {
    throw new Error("loadBugPatterns: KB doc must be an object or JSON string");
  }
  const patterns = (parsed as { patterns?: unknown }).patterns;
  if (!Array.isArray(patterns)) {
    throw new Error("loadBugPatterns: KB doc is missing its patterns array");
  }
  if (patterns.length > MAX_PATTERNS) {
    throw new Error(
      `loadBugPatterns: too many patterns (${patterns.length} > ${MAX_PATTERNS})`,
    );
  }
  const seen = new Set<string>();
  const result: BugPattern[] = [];
  for (const entry of patterns) {
    if (entry === null || entry === undefined || typeof entry !== "object") {
      throw new Error("loadBugPatterns: pattern entry must be an object");
    }
    const p = entry as Partial<BugPattern>;
    if (typeof p.id !== "string" || p.id.trim() === "") {
      throw new Error("loadBugPatterns: pattern is missing its id");
    }
    if (seen.has(p.id)) {
      throw new Error(`loadBugPatterns: duplicate pattern id ${p.id}`);
    }
    seen.add(p.id);
    if (typeof p.regex !== "string" || p.regex === "") {
      throw new Error(`loadBugPatterns: pattern ${p.id} is missing its regex`);
    }
    try {
      new RegExp(p.regex);
    } catch {
      throw new Error(`loadBugPatterns: pattern ${p.id} has an uncompilable regex`);
    }
    if (hasNestedQuantifier(p.regex)) {
      throw new Error(
        `loadBugPatterns: pattern ${p.id} has an unsafe nested-quantifier regex`,
      );
    }
    if (!isKbDoc(p.kb_doc)) {
      throw new Error(
        `loadBugPatterns: pattern ${p.id} has no resolvable kb:// kb_doc`,
      );
    }
    if (
      !Array.isArray(p.decision_ids) ||
      p.decision_ids.length === 0 ||
      !p.decision_ids.every(
        (id) => typeof id === "string" && (id as string).trim() !== "",
      )
    ) {
      throw new Error(`loadBugPatterns: pattern ${p.id} is missing decision_ids`);
    }
    if (
      !Array.isArray(p.spec_ids) ||
      p.spec_ids.length === 0 ||
      !p.spec_ids.every(
        (id) => typeof id === "string" && (id as string).trim() !== "",
      )
    ) {
      throw new Error(`loadBugPatterns: pattern ${p.id} is missing spec_ids`);
    }
    result.push({
      id: p.id,
      regex: p.regex,
      kb_doc: p.kb_doc,
      decision_ids: [...p.decision_ids],
      spec_ids: [...p.spec_ids],
    });
  }
  return result;
}
