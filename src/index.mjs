// T6 — Scan wiring + exit contract.
// Spec refs: API-SG-001, RULE-SG-001, RULE-SG-002, FR-SG-001..004.
// Interface: `runScan(opts): Promise<{findings: Finding[], exitCode: 0|1|2}>`
// opts accepts `{ hunks }` (direct inline hunks, hermetic) and/or
// `{ getDiff }` (async hunk supplier); `{ citations }` (injected citations
// map, hermetic tests) and/or `{ citationsPath }` / `{ cwd }` (config file
// discovery, default `<cwd>/.spec-guard.json`); extra opts (e.g. legacy
// `{ kbIndex }`) are ignored; `{ base }` passes through to the default
// getDiff supplier.
// Exit: 0 clean ([]), 1 cited findings, 2 diff acquisition failure or
// citations-config failure (missing file / unknown rule / malformed
// cites — usage error, never an uncited finding per RULE-SG-002).

import { getDiff } from "./diff.mjs";
import { detectAC1 } from "./detectors/ac1.mjs";
import { detectAC2 } from "./detectors/ac2.mjs";
import { CONFIG_FILENAME, attachCitations, loadCitationsFromPath } from "./citations.mjs";
import { auditFindings } from "./spec-guard/citations/gate.ts";
import { join } from "node:path";

// Test/fixture paths are not API surface, so AC1/AC2 content scanning
// skips them: `*.test.ts`, `tests/helpers/**` (incl. `tests/<suite>/helpers/`),
// and extension-bearing `fixtures/**` files. The bare `fixtures/<ref>`
// CLI sentinel (no extension) is not a repo file and still scans, so the
// findings-fixture exit-1 wiring is unchanged. Single predicate applied once
// to the hunk list before all three detectors; prod paths unaffected.
export function isTestOrFixturePath(file) {
  const f = String(file ?? "");
  if (/(^|\/)[^/]*\.test\.ts$/.test(f)) return true;
  if (/(^|\/)tests\/(.+\/)?helpers\//.test(f)) return true;
  if (/(^|\/)fixtures\/(.+\/)?[^/]*\.[^/]+$/.test(f)) return true;
  return false;
}

export async function runScan(opts = {}) {
  let hunks;
  if (Array.isArray(opts.hunks)) {
    hunks = opts.hunks;
  } else if (typeof opts.getDiff === "function") {
    try {
      hunks = await opts.getDiff();
    } catch {
      return { findings: [], exitCode: 2 };
    }
  } else {
    try {
      hunks = await getDiff({ base: opts.base });
    } catch {
      return { findings: [], exitCode: 2 };
    }
  }
  if (!Array.isArray(hunks) || hunks.length === 0) {
    return { findings: [], exitCode: 0 };
  }
  const scoped = hunks.filter((h) => !isTestOrFixturePath(h?.file));
  const raw = [
    ...detectAC1(scoped),
    ...detectAC2(scoped),
  ];
  if (raw.length === 0) {
    return { findings: [], exitCode: 0 };
  }
  // Composition root: attach config cites before gate validation.
  const cwd = opts.cwd ?? process.cwd();
  const configPath = opts.citationsPath ?? join(String(cwd), CONFIG_FILENAME);
  let citations = opts.citations;
  if (citations === undefined) {
    const loaded = loadCitationsFromPath(configPath);
    if (!loaded.ok) {
      return { findings: [], exitCode: 2, error: loaded.error };
    }
    citations = loaded.citations;
  }
  const attached = attachCitations(raw, citations, configPath);
  if (!attached.ok) {
    return { findings: [], exitCode: 2, error: attached.error };
  }
  // Fail closed: a cited finding that still fails the gate is never
  // emitted; the config is at fault, so this stays an exit-2 usage error.
  const audit = auditFindings(attached.findings);
  if (audit.exit !== 0) {
    return {
      findings: [],
      exitCode: 2,
      error:
        `spec-guard: attached citations failed gate validation; ` +
        `fix the "citations" mapping in ${CONFIG_FILENAME} ` +
        `(see ${CONFIG_FILENAME}.example) — uncited findings are never emitted (RULE-SG-002)`,
    };
  }
  return { findings: attached.findings, exitCode: 1 };
}
