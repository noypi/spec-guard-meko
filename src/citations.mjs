// Citations loader (nocites) — config, not code.
// Spec refs: FR-SG-004, AC-SG-004, RULE-SG-002.
//
// Loads per-rule cites from the target repo's `.spec-guard.json`:
//   { "citations": { "<rule>": { "kb_doc": "kb://…",
//                               "decision_ids": ["…"],
//                               "spec_ids": ["…"] } } }
// Hermetic: local fs read only; never fetches Meko/KB at runtime.
// No run-specific IDs live here — only the `kb://` shape check.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const CONFIG_FILENAME = ".spec-guard.json";

function isCiteEntry(value) {
  if (value === null || value === undefined || typeof value !== "object") return false;
  const entry = value;
  if (typeof entry.kb_doc !== "string") return false;
  if (!entry.kb_doc.startsWith("kb://")) return false;
  if (entry.kb_doc.length <= "kb://".length) return false;
  for (const key of ["decision_ids", "spec_ids"]) {
    const ids = entry[key];
    if (!Array.isArray(ids) || ids.length === 0) return false;
    if (!ids.every((id) => typeof id === "string" && id.length > 0)) return false;
  }
  return true;
}

function usageError(detail, configPath) {
  return (
    `spec-guard: ${detail} (config: ${configPath}); ` +
    `add the mapping under "citations" in ${CONFIG_FILENAME} ` +
    `(see ${CONFIG_FILENAME}.example) — uncited findings are never emitted (RULE-SG-002)`
  );
}

// Loads and validates the citations map from an explicit file path.
// Returns `{ ok: true, citations }` or `{ ok: false, error }` where
// error is a human-readable usage string for the exit-2 path.
export function loadCitationsFromPath(configPath, read = readFileSync) {
  const path = String(configPath);
  let parsed;
  try {
    parsed = JSON.parse(read(configPath, "utf8"));
  } catch {
    return {
      ok: false,
      error: usageError(`missing or unreadable citations file at ${configPath}`, configPath),
    };
  }
  const citations = parsed?.citations;
  if (citations === null || citations === undefined || typeof citations !== "object") {
    return {
      ok: false,
      error: usageError(`citations file at ${configPath} has no "citations" object`, configPath),
    };
  }
  for (const [rule, entry] of Object.entries(citations)) {
    if (!isCiteEntry(entry)) {
      return {
        ok: false,
        error: usageError(`malformed cite for rule "${rule}"`, configPath),
      };
    }
  }
  return { ok: true, citations };
}

// Loads and validates the citations map from `<cwd>/.spec-guard.json`.
// Same contract as loadCitationsFromPath.
export function loadCitations(cwd, read = readFileSync) {
  return loadCitationsFromPath(join(String(cwd ?? "."), CONFIG_FILENAME), read);
}

// Attaches config cites to uncited detector findings. Returns
// `{ ok: true, findings }` or `{ ok: false, error }` when a finding's
// rule has no mapping (unknown rule) — also an exit-2 usage error.
export function attachCitations(findings, citations, configPath) {
  const cited = [];
  for (const finding of findings) {
    const entry = citations?.[finding?.rule];
    if (!isCiteEntry(entry)) {
      return {
        ok: false,
        error: usageError(`no citations mapping for rule "${finding?.rule}"`, configPath),
      };
    }
    cited.push({
      ...finding,
      kb_doc: entry.kb_doc,
      decision_ids: [...entry.decision_ids],
      spec_ids: [...entry.spec_ids],
    });
  }
  return { ok: true, findings: cited };
}
