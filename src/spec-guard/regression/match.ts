// TC-SG-003 — AC-SG-003 / FR-SG-003 (KB-bug regression match).
// Scans added (`+`) hunk lines only against loaded KB bug patterns and
// returns gate.ts Finding envelopes; every finding carries kb_doc +
// DECISION/SPEC ids per AC-SG-004/RULE-SG-002.
import type { BugPattern } from "./patterns.ts";
import type { Finding } from "../citations/gate.ts";

const HUNK_HEADER = /@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const NEW_FILE = /^\+\+\+ b\/(.+)$/;
const OLD_FILE = /^--- a\/(.+)$/;

// Precompiled once per unique regex source+flags and reused across calls;
// a shared global-flagged RegExp would carry lastIndex state between
// .test() calls, so lastIndex is reset before every use below.
// SEC e86245cb: the cache is bounded (LRU eviction) so a large pattern set
// cannot grow memory without limit.
const MAX_CACHE_ENTRIES = 1000;
const MAX_PATTERNS = 1000;
// SEC e86245cb: only added-line content up to this length is scanned, so a
// single pathological line cannot force unbounded backtracking work.
const MAX_SCAN_LENGTH = 1024;
const regexCache = new Map<string, RegExp>();

function cacheSet(key: string, value: RegExp): void {
  if (regexCache.has(key)) {
    regexCache.delete(key);
  }
  regexCache.set(key, value);
  while (regexCache.size > MAX_CACHE_ENTRIES) {
    const oldest = regexCache.keys().next();
    if (oldest.done) {
      break;
    }
    regexCache.delete(oldest.value);
  }
}

// SEC e86245cb: nested quantifiers (`(a+)+`, `(a*)*`, …) are the classic
// exponential-backtracking shape. Static detection runs in linear time, so
// an evil pattern is skipped before V8 ever backtracks on it.
export function hasNestedQuantifier(source: string): boolean {
  let stripped = "";
  let inClass = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "[" && !inClass) {
      inClass = true;
      continue;
    }
    if (ch === "]" && inClass) {
      inClass = false;
      continue;
    }
    if (!inClass) {
      stripped += ch;
    }
  }
  // Depth-counting scan: a quantifier applied to a group whose interior
  // (at any depth) already contains a quantifier is the nested-quantifier
  // shape, e.g. `(a+)+` and the nested-paren form `((a+))+$` the old flat
  // `[^()]*` regex missed. Runs in linear time.
  const isQuantifierChar = (ch: string): boolean =>
    ch === "+" || ch === "*" || ch === "?";
  const groupStack: number[] = [];
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === "(") {
      groupStack.push(i);
      continue;
    }
    if (ch === ")") {
      const open = groupStack.pop();
      if (open === undefined) {
        continue;
      }
      let j = i + 1;
      while (j < stripped.length && /\s/.test(stripped[j])) {
        j += 1;
      }
      const next = stripped[j];
      const quantified =
        next !== undefined &&
        (isQuantifierChar(next) || (next === "{" && /\d/.test(stripped[j + 1] ?? "")));
      if (!quantified) {
        continue;
      }
      const interior = stripped.slice(open + 1, i);
      if (
        /[+*?]/.test(interior) ||
        /\{\d/.test(interior)
      ) {
        return true;
      }
    }
  }
  return false;
}

function compilePattern(pattern: BugPattern): RegExp | null {
  const raw: unknown = (pattern as { regex: unknown }).regex;
  if (raw instanceof RegExp) {
    if (hasNestedQuantifier(raw.source)) {
      return null;
    }
    const key = `re:${raw.source}\0${raw.flags}`;
    let cached = regexCache.get(key);
    if (!cached) {
      cached = new RegExp(raw.source, raw.flags);
      cacheSet(key, cached);
    }
    return cached;
  }
  if (typeof raw !== "string" || raw === "") {
    throw new Error(
      `matchHunk: pattern ${(pattern as Partial<BugPattern>).id ?? "<unknown>"} is missing its regex`,
    );
  }
  const key = `str:${raw}`;
  let cached = regexCache.get(key);
  if (!cached) {
    // Fail-closed order: compilability is checked first so an uncompilable
    // evil-looking string throws instead of returning null silently.
    try {
      cached = new RegExp(raw);
    } catch {
      throw new Error(
        `matchHunk: pattern ${(pattern as Partial<BugPattern>).id ?? "<unknown>"} has an uncompilable regex`,
      );
    }
    if (hasNestedQuantifier(raw)) {
      return null;
    }
    cacheSet(key, cached);
  }
  return cached;
}
export function matchHunk(hunk: string, patterns: BugPattern[]): Finding[] {
  const findings: Finding[] = [];
  if (typeof hunk !== "string" || hunk === "" || !Array.isArray(patterns)) {
    return findings;
  }
  // Fail-closed: a malformed entry throws instead of silently gating nothing.
  // SEC e86245cb: intake is capped so the compile cache cannot grow
  // without bound (memory-DoS vector).
  if (patterns.length > MAX_PATTERNS) {
    throw new Error(
      `matchHunk: too many patterns (${patterns.length} > ${MAX_PATTERNS})`,
    );
  }
  const compiled: Array<{ pattern: BugPattern; regex: RegExp | null }> = [];
  for (const pattern of patterns) {
    if (pattern === null || pattern === undefined || typeof pattern !== "object") {
      throw new Error("matchHunk: pattern entry must be an object");
    }
    compiled.push({ pattern, regex: compilePattern(pattern) });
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
      const added = line.slice(1, 1 + MAX_SCAN_LENGTH);
      for (const { pattern, regex } of compiled) {
        if (regex === null) {
          continue;
        }
        let matched = false;
        try {
          regex.lastIndex = 0;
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
    if (line.startsWith("\\")) {
      continue;
    }
    newLine += 1;
  }
  return findings;
}
