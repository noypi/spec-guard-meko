// T2-only fixture harness for TC-SG-004 (AC-SG-004 citation gate).
// No peer-detector dependency: builds Finding envelopes directly.
// ASSUMPTION: field shapes mirror the PLAN sg-004 envelope
// {detector,file,line,rule,kb_doc,decision_ids,spec_ids,message}.
// A kb_doc counts as resolvable only when it is a well-formed `kb://`
// reference; anything else present-but-malformed stands in for an
// unresolvable cite at unit level (no live KB in hermetic tests).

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

export function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    detector: "test-detector",
    file: "src/example.ts",
    line: 12,
    rule: "RULE-SG-002",
    kb_doc: "kb://spec-guard/envelope",
    decision_ids: ["DEC-001"],
    spec_ids: ["SPEC-SG"],
    message: "representative finding",
    ...overrides,
  };
}

export function makeUnresolvableCite(): Finding {
  return makeFinding({ kb_doc: "UNRESOLVED::no-kb-match" });
}
