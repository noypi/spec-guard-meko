// T2 — Diff acquisition (staged + unstaged vs base, plus untracked files).
// Spec refs: API-SG-001, FR-SG-001.
// Interface: `getDiff(opts {base: string}): Promise<Array<{file,line,text}>> throws DiffError(message)`
//
// Real adapter: wraps `git diff` via an injectable executor. Production uses
// the default executor (array-form `git` spawn, no shell). Tests inject
// `opts.exec`. One hunk is emitted per `@@` block that contains added lines;
// `line` is the block's new-side start line and `text` is the added lines
// joined by `\n`. Untracked candidates come from array-form
// `git ls-files --others --exclude-standard` (respects .gitignore); each
// readable text file contributes one hunk `{file, line: 1, text}` with the
// full content. Binary/unreadable files are skipped silently. Untracked
// candidates already covered by tracked hunks are deduped by file path.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

export class DiffError extends Error {
  constructor(message) {
    super(message);
    this.name = "DiffError";
  }
}

function defaultExec(cmd) {
  // Array-form argv only: `base` is never interpolated into a shell string,
  // so a malicious --base value cannot inject extra commands.
  const r = spawnSync("git", cmd, { encoding: "utf8" });
  if (r.status !== 0) {
    const msg = (r.stderr ?? "").trim() || `git ${cmd.join(" ")} failed`;
    throw new DiffError(msg);
  }
  return Promise.resolve(r.stdout ?? "");
}

async function resolveBase(opts, exec) {
  if (opts.base !== undefined && opts.base !== null && opts.base !== "") {
    return opts.base;
  }
  // Never fail the run for the default: fall back to HEAD when no upstream
  // merge-base exists (e.g. detached worktree, no tracking branch).
  // Mirrors bin/spec-guard.mjs resolveDefaultBase.
  try {
    const out = await exec(["merge-base", "HEAD", "@{upstream}"]);
    const trimmed = (out ?? "").trim();
    if (trimmed !== "") return trimmed.split("\n")[0].trim();
    return "HEAD";
  } catch {
    return "HEAD";
  }
}

function parseFileFromDiffGit(line) {
  // `diff --git a/<path> b/<path>` — take the b-side path.
  const m = /^diff --git a\/(.*) b\/(.*)$/.exec(line);
  if (m) return m[2];
  return null;
}

export function parseUnifiedDiff(output) {
  const hunks = [];
  if (!output || output.trim() === "") return hunks;
  let file = null;
  let hunk = null;
  for (const rawLine of output.split("\n")) {
    const line = rawLine;
    if (line.startsWith("diff --git ")) {
      const parsed = parseFileFromDiffGit(line);
      if (parsed !== null) file = parsed;
      hunk = null;
      continue;
    }
    if (line.startsWith("+++ ")) {
      // `+++ b/<path>` fallback when no `diff --git` header is present.
      const p = line.slice(4).trim();
      if (file === null && p !== "/dev/null") {
        file = p.startsWith("b/") ? p.slice(2) : p;
      }
      continue;
    }
    if (line.startsWith("--- ")) {
      continue;
    }
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      hunk = { file, line: Number(header[1]), text: [] };
      hunks.push(hunk);
      continue;
    }
    if (hunk === null) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) {
      hunk.text.push(line.slice(1));
    }
    // ` ` (context) and `-` (deletion) lines carry no new text; new-side
    // line tracking is unnecessary because `line` is the block start.
  }
  // Emit only blocks that add lines: detectors scan added text, and a
  // deletion-only block has no new-side content to report.
  return hunks.filter((h) => h.text.length > 0).map((h) => ({
    file: h.file,
    line: h.line,
    text: h.text.join("\n"),
  }));
}
export async function getDiff(opts = {}) {
  const exec = opts.exec ?? defaultExec;
  let base;
  if (opts.base !== undefined && opts.base !== null && opts.base !== "") {
    base = opts.base;
  } else {
    base = await resolveBase(opts, exec);
  }
  let stagedOut;
  let unstagedOut;
  let untrackedOut;
  try {
    // Staged changes vs base; unstaged worktree changes vs index. The union
    // covers staged + unstaged without double-reporting staged hunks (which
    // `git diff <base>` alone would include twice).
    stagedOut = await exec(["diff", base, "--cached", "--"]);
  } catch (err) {
    if (err instanceof DiffError) throw err;
    throw new DiffError(err?.message ?? String(err));
  }
  try {
    unstagedOut = await exec(["diff", "--"]);
  } catch (err) {
    if (err instanceof DiffError) throw err;
    throw new DiffError(err?.message ?? String(err));
  }
  try {
    // Untracked candidates only: brand-new files are invisible to both
    // `git diff` invocations above. `--exclude-standard` respects
    // .gitignore, so ignored build output never enters the scan.
    untrackedOut = await exec(["ls-files", "--others", "--exclude-standard", "--"]);
  } catch (err) {
    if (err instanceof DiffError) throw err;
    throw new DiffError(err?.message ?? String(err));
  }
  const tracked = [...parseUnifiedDiff(stagedOut), ...parseUnifiedDiff(unstagedOut)];
  const seenFiles = new Set(tracked.map((h) => h.file));
  const readFile = opts.readFile ?? ((p) => readFileSync(p, "utf8"));
  const untracked = [];
  for (const name of String(untrackedOut ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (seenFiles.has(name)) continue;
    seenFiles.add(name);
    let text;
    try {
      text = readFile(name);
    } catch {
      continue;
    }
    if (typeof text !== "string" || text.includes(String.fromCharCode(0))) continue;
    untracked.push({ file: name, line: 1, text });
  }
  return [...tracked, ...untracked];
}
