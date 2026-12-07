import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScan } from "../../src/index.mjs";
import { detectAC3 } from "../../src/detectors/ac3.mjs";
import { getDiff } from "../../src/diff.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(here, "../../bin/spec-guard.mjs");

function run(args: string[]) {
  return spawnSync("node", [BIN, ...args], { encoding: "utf8" });
}

// T7 — Security denial tests (VERIFY sg-impl.security APPROVE).
// Interfaces: `spec-guard --diff [--base <ref>]` exit 0/1/2 NDJSON;
// `getDiff(opts {base}): Promise<Hunk[]> throws DiffError`;
// `detectAC3(hunks, kbIndex): Finding[]` (literal substring match);
// `runScan(opts): Promise<{findings, exitCode}>` exit 2 on diff failure.
// Hermetic (T1.12): hostile --base cases use bogus refs so git rev-parse
// fails before any live-tree diff is read; inline hunks only otherwise.

describe("security denials (T7)", () => {
  it("(a) hostile --base is treated as a literal ref: exit 2, no exec", () => {
    for (const evil of ["; rm -rf /", "$(touch /tmp/pwned)"]) {
      const r = run(["--diff", "--base", evil]);
      assert.equal(r.status, 2, `hostile base must exit 2, got ${r.status}: ${evil}`);
      assert.equal(r.stdout, "", "hostile base must print no findings on stdout");
      assert.match(r.stderr, /unknown base ref|usage|scan failed/, "stderr must be generic");
      assert.ok(r.stderr.includes(evil), "stderr must echo the literal ref, not an expanded command");
    }
  });

  it("(a2) hostile --base reaches git as a literal argv element, never a shell string", async () => {
    const seen: string[][] = [];
    await assert.rejects(
      getDiff({
        base: "; rm -rf /",
        exec: (cmd: string[]) => {
          seen.push(cmd);
          return Promise.reject(new Error("fatal: bad revision"));
        },
      }),
    );
    assert.ok(seen.some((c) => c.includes("; rm -rf /")), "base must travel as one literal argv element");
  });

  it("(b) hostile diff text with newlines+quotes stays one parseable NDJSON line", async () => {
    const evilText = 'res.status(500).send("boom");\nsecond "quoted" line\nthird `backtick` line';
    const r = await runScan({ hunks: [{ file: "src/api.ts", line: 7, text: evilText }], kbIndex: [] });
    assert.ok(r.findings.length >= 1, "hostile hunk must still fire a finding, never silent-drop");
    for (const f of r.findings) {
      const line = JSON.stringify(f);
      assert.ok(!line.includes("\n"), "finding must serialize to a single NDJSON line");
      assert.deepEqual(JSON.parse(line), f, "finding line must round-trip through JSON.parse");
    }
  });

  it("(c) evil kbIndex pattern .* )( is a literal substring: no crash, no regex match", () => {
    const evil = ".*)(";
    const kbIndex = [{ pattern: evil, kb_doc: "", decision_ids: [], spec_ids: [] }];
    let literal: ReturnType<typeof detectAC3>;
    assert.doesNotThrow(() => {
      literal = detectAC3([{ file: "src/a.ts", line: 1, text: `prefix ${evil} suffix` }], kbIndex);
    }, "evil pattern must not throw");
    assert.equal(literal!.length, 1, "literal occurrence of the evil pattern must match");
    assert.ok(literal![0].message.includes(evil), "finding must echo the literal pattern");
    let regexWouldMatch: ReturnType<typeof detectAC3>;
    assert.doesNotThrow(() => {
      regexWouldMatch = detectAC3([{ file: "src/a.ts", line: 1, text: "anything at all" }], kbIndex);
    });
    assert.deepEqual(regexWouldMatch!, [], "must not behave as a regex: plain text must not match .* )(");
  });

  it("(d) getDiff failure resolves exit 2 with generic stderr and no stack on stdout", async () => {
    const r = await runScan({
      getDiff: async () => {
        throw new Error("Error: connect ECONNREFUSED 10.0.0.9:5432\n    at TCPConnectWrap.afterConnect");
      },
    });
    assert.equal(r.exitCode, 2, "diff failure must resolve exit 2");
    assert.deepEqual(r.findings, [], "diff failure must yield no findings");
    const bin = run(["--diff", "--base", "refs/nonexistent/does-not-exist"]);
    assert.equal(bin.status, 2, "bin diff failure must exit 2");
    assert.equal(bin.stdout, "", "no stack or findings may leak on stdout");
    assert.match(bin.stderr, /unknown base ref|usage|scan failed/, "stderr must be a generic message");
    assert.ok(!bin.stderr.includes("    at "), "stderr must not carry a stack trace");
  });
});
