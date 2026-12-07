export interface Finding {
  detector: string;
  file: string;
  line: number;
  rule: string;
  kb_doc: string;
  decision_ids: string[];
  spec_ids: string[];
  message: string;
}

export interface ValidateResult {
  ok: boolean;
  missing: string[];
}

export interface AuditResult {
  exit: 0 | 1;
  defects: Finding[];
}

function isResolvableKbDoc(kbDoc: unknown): boolean {
  return typeof kbDoc === "string" && kbDoc.startsWith("kb://") && kbDoc.length > "kb://".length;
}

export function validateFinding(f: Finding): ValidateResult {
  const missing: string[] = [];
  if (f === null || f === undefined || typeof f !== "object") {
    return { ok: false, missing: ["finding"] };
  }
  const finding = f as Partial<Finding>;
  if (typeof finding.kb_doc !== "string" || finding.kb_doc.trim() === "") {
    missing.push("kb_doc");
  } else if (!isResolvableKbDoc(finding.kb_doc)) {
    missing.push("kb_doc");
  }
  if (!Array.isArray(finding.decision_ids) || finding.decision_ids.length === 0) {
    missing.push("decision_ids");
  }
  if (!Array.isArray(finding.spec_ids) || finding.spec_ids.length === 0) {
    missing.push("spec_ids");
  }
  return { ok: missing.length === 0, missing };
}

export function auditFindings(fs: Finding[]): AuditResult {
  if (!Array.isArray(fs)) {
    return { exit: 1, defects: [{ rule: "citation-missing" } as Finding] };
  }
  const defects: Finding[] = [];
  for (const f of fs) {
    if (f === null || f === undefined || typeof f !== "object") {
      defects.push({ rule: "citation-missing" } as Finding);
      continue;
    }
    const result = validateFinding(f);
    if (!result.ok) {
      const kbDoc = (f as Partial<Finding>).kb_doc;
      if (typeof kbDoc === "string" && kbDoc.trim() !== "" && !isResolvableKbDoc(kbDoc)) {
        defects.push({ ...f, rule: "citation-unresolved" });
      } else {
        defects.push({ ...f });
      }
    }
  }
  return { exit: defects.length === 0 ? 0 : 1, defects };
}
