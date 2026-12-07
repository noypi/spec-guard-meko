import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getDiff, DiffError } from "../../src/diff.mjs";

// T2 — Diff acquisition (staged+unstaged vs base).
// Interface: `getDiff(opts {base: string}): Promise<Array<{file,line,text}>> throws DiffError(message)`
// Spec refs: API-SG-001, FR-SG-001.

describe("getDiff (T2)", () => {
  it("returns hunks shaped {file,line,text} for staged changes", async () => {
    const hunks = await getDiff({ base: "merge-base", exec: fakeExec([stagedDiff()]) });
    assert.ok(hunks.length >= 1, "staged changes must appear");
    for (const h of hunks) {
      assert.equal(typeof h.file, "string");
      assert.equal(typeof h.line, "number");
      assert.equal(typeof h.text, "string");
    }
  });

  it("includes unstaged changes alongside staged ones", async () => {
    const hunks = await getDiff({ base: "merge-base", exec: fakeExec([stagedDiff(), unstagedDiff()]) });
    const files = new Set(hunks.map((h: { file: string }) => h.file));
    assert.ok(files.has("src/staged.ts"), "staged file must appear");
    assert.ok(files.has("src/unstaged.ts"), "unstaged file must appear");
  });

  it("reports the correct file and new-side line number per hunk", async () => {
    const hunks = await getDiff({ base: "merge-base", exec: fakeExec([stagedDiff()]) });
    const first = hunks[0] as { file: string; line: number; text: string };
    assert.equal(first.file, "src/staged.ts");
    assert.equal(first.line, 12);
    assert.match(first.text, /res\.status\(500\)/);
  });

  it("resolves the default base via merge-base when opts.base is omitted", async () => {
    const calls: string[][] = [];
    const hunks = await getDiff({
      exec: (cmd: string[]) => {
        calls.push(cmd);
        if (cmd.includes("merge-base")) return Promise.resolve("abc123\n");
        return Promise.resolve("");
      },
    });
    assert.deepEqual(hunks, []);
    assert.ok(calls.some((c) => c.includes("merge-base")), "must resolve merge-base by default");
  });

  it("returns [] for a clean diff", async () => {
    const hunks = await getDiff({ base: "abc123", exec: fakeExec([""]) });
    assert.deepEqual(hunks, []);
  });

  it("throws DiffError when git fails", async () => {
    await assert.rejects(
      getDiff({
        base: "abc123",
        exec: () => Promise.reject(new Error("fatal: bad revision")),
      }),
      (err: unknown) => {
        assert.ok(err instanceof DiffError, `must throw DiffError, got: ${err}`);
        assert.match((err as Error).message, /bad revision/);
        return true;
      },
    );
  });

  it("DiffError is an Error with the git failure message", () => {
    const err = new DiffError("fatal: bad revision");
    assert.ok(err instanceof Error);
    assert.equal(err.name, "DiffError");
    assert.match(err.message, /bad revision/);
  });
});

function fakeExec(outputs: string[]) {
  let i = 0;
  return (_cmd: string[]) => Promise.resolve(outputs[i++] ?? "");
}

function stagedDiff(): string {
  return [
    "diff --git a/src/staged.ts b/src/staged.ts",
    "@@ -10,3 +12,4 @@",
    " context",
    "-  res.status(200).json({ ok: true });",
    "+  res.status(500).send('boom');",
    " more",
    "",
  ].join("\n");
}

function unstagedDiff(): string {
  return [
    "diff --git a/src/unstaged.ts b/src/unstaged.ts",
    "@@ -1,2 +1,3 @@",
    " top",
    "+  res.status(500).send('boom');",
    " bottom",
    "",
  ].join("\n");
}
