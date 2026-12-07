// T6 — Scan wiring + exit contract.
// Spec refs: API-SG-001, RULE-SG-001, FR-SG-001..003. Cites: SPEC 2731f11e, SG-002 df4dd59b.
// Interface: `runScan(opts): Promise<{findings: Finding[], exitCode: 0|1|2}>`
// opts accepts `{ hunks }` (direct inline hunks, hermetic) and/or
// `{ getDiff }` (async hunk supplier); `{ kbIndex }` passes through to AC3;
// `{ base }` passes through to the default getDiff supplier.
// Exit: 0 clean ([]), 1 findings, 2 diff acquisition failure.

import { getDiff } from "./diff.mjs";
import { detectAC1 } from "./detectors/ac1.mjs";
import { detectAC2 } from "./detectors/ac2.mjs";
import { detectAC3 } from "./detectors/ac3.mjs";

// Test/fixture paths are not API surface, so AC1/AC2/AC3 content scanning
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
  const kbIndex = Array.isArray(opts.kbIndex) ? opts.kbIndex : [];
  const scoped = hunks.filter((h) => !isTestOrFixturePath(h?.file));
  const findings = [
    ...detectAC1(scoped),
    ...detectAC2(scoped),
    ...detectAC3(scoped, kbIndex),
  ];
  return { findings, exitCode: findings.length > 0 ? 1 : 0 };
}
