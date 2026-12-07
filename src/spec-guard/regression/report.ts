// TC-SG-003 T3 — AC-SG-003 / FR-SG-003 report step.
// Maps audited findings to a CLI exit per RULE-SG-001 and a sanitized
// human-readable summary (SEC: terminal-escape injection). Every finding is
// passed through gate.ts auditFindings per RULE-SG-002; malformed entries
// are defects, never throws (mirrors auditFindings).
import { auditFindings, type Finding } from "../citations/gate.ts";

export interface RegressionReport {
  exit: 0 | 1;
  findings: Finding[];
  defects: Finding[];
  summary: string;
}

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE = /\x1b\[[0-9;?]*[A-Za-z]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

function sanitizeBlock(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .replace(ANSI_ESCAPE, "")
    .replace(/[\x07]/g, "")
    .replace(CONTROL_CHARS, "")
    .replace(/[\t\n\r]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function describeFinding(f: unknown): string {
  if (f === null || f === undefined || typeof f !== "object") {
    return "malformed finding";
  }
  const parts: string[] = [];
  const rule = (f as Partial<Finding>).rule;
  if (typeof rule === "string" && rule.trim() !== "") {
    parts.push(`[${sanitizeBlock(rule)}]`);
  }
  const message = (f as Partial<Finding>).message;
  const clean = sanitizeBlock(message);
  if (clean !== "") {
    parts.push(clean);
  }
  const file = (f as Partial<Finding>).file;
  const line = (f as Partial<Finding>).line;
  if (typeof file === "string" && file.trim() !== "") {
    parts.push(`at ${sanitizeBlock(file)}:${typeof line === "number" ? line : "?"}`);
  }
  return parts.length > 0 ? parts.join(" ") : "finding";
}

export function reportRegression(findings: Finding[]): RegressionReport {
  // Mirror gate.ts auditFindings: a non-array input is a defect that forces
  // exit 1, never a silent coerce-to-clean exit 0.
  if (!Array.isArray(findings)) {
    const { defects } = auditFindings(findings);
    return {
      exit: 1,
      findings: [],
      defects,
      summary: `spec-guard regression: 0 finding(s), ${defects.length} defect(s): malformed findings input`,
    };
  }
  const list: Finding[] = findings;
  const { defects } = auditFindings(list);
  const exit: 0 | 1 = list.length === 0 ? 0 : 1;
  const summary =
    list.length === 0
      ? "spec-guard regression: clean, 0 findings"
      : `spec-guard regression: ${list.length} finding(s), ${defects.length} defect(s): ${list.map(describeFinding).join("; ")}`;
  return { exit, findings: list, defects, summary };
}
