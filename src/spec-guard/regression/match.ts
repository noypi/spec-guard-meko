// TC-SG-003 — AC-SG-003 / FR-SG-003 (KB-bug regression match).
// Scans added (`+`) hunk lines only against loaded KB bug patterns and
// returns gate.ts Finding envelopes; every finding carries kb_doc +
// DECISION/SPEC ids per AC-SG-004/RULE-SG-002.
import type { BugPattern } from "./patterns.ts";
import type { Finding } from "../citations/gate.ts";

const HUNK_HEADER = /@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const NEW_FILE = /^\+\+\+ b\/(.+)$/;
const OLD_FILE = /^--- a\/(.+)$/;

export function matchHunk(hunk: string, patterns: BugPattern[]): Finding[] {
  const findings: Finding[] = [];
  if (typeof hunk !== "string" || hunk === "" || !Array.isArray(patterns)) {
    return findings;
  }
  const compiled: Array<{ pattern: BugPattern; regex: RegExp }> = [];
  for (const pattern of patterns) {
    if (pattern === null || pattern === undefined || typeof pattern !== "object") {
      continue;
    }
    try {
      compiled.push({ pattern, regex: new RegExp(pattern.regex) });
    } catch {
      continue;
    }
  }
  if (compiled.length === 0) {
    return findings;
  }
  let file = "";
  let newLine = 0;
  let inBody = false;
  for (const raw of hunk.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!inBody) {
      const newFile = NEW_FILE.exec(line);
      if (newFile !== null) {
        file = newFile[1];
        continue;
      }
      if (OLD_FILE.exec(line) !== null) {
        if (file === "") {
          file = line.slice("--- a/".length);
        }
        continue;
      }
      const header = HUNK_HEADER.exec(line);
      if (header !== null) {
        newLine = Number.parseInt(header[1], 10);
        inBody = true;
      }
      continue;
    }
    if (line.startsWith("@@")) {
      const header = HUNK_HEADER.exec(line);
      if (header !== null) {
        newLine = Number.parseInt(header[1], 10);
      }
      continue;
    }
    if (line.startsWith("+") && !line.startsWith("+++")) {
      const at = newLine;
      newLine += 1;
      const added = line.slice(1);
      for (const { pattern, regex } of compiled) {
        let matched = false;
        try {
          matched = regex.test(added);
        } catch {
          matched = false;
        }
        if (matched) {
          findings.push({
            detector: "kb-regression",
            file,
            line: at,
            rule: pattern.id,
            kb_doc: pattern.kb_doc,
            decision_ids: [...pattern.decision_ids],
            spec_ids: [...pattern.spec_ids],
            message: `KB bug ${pattern.id} reintroduced: ${added.trim()}`,
          });
        }
      }
      continue;
    }
    if (line.startsWith("-") && !line.startsWith("---")) {
      continue;
    }
    newLine += 1;
  }
  return findings;
}
