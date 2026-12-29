import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { evaluateWorkflow } from "./workflow.js";

const CLI = fileURLToPath(new URL("./bin/pstack-evidence", import.meta.url));
const REVISION = "0123456789abcdef0123456789abcdef01234567";

test("complete evidence for one revision is recorded", () => {
  const input = {
    revision: REVISION,
    language: "en",
    tests: { revision: REVISION, total: 42, passed: 42, failed: 0, skipped: 0, exitCode: 0 },
    lean: { revision: REVISION, exitCode: 0, axioms: "pass", match: "pass", negative: "pass" },
    reviews: [
      { agent: "agent-1", revision: REVISION, independent: true, status: "pass" },
      { agent: "agent-2", revision: REVISION, independent: true, status: "pass" },
    ],
    permission: "pass",
  };

  const { status, stdout, stderr } = spawnSync(process.execPath, [CLI], {
    input: JSON.stringify(input),
    encoding: "utf8",
    timeout: 10_000,
  });
  // Compared together: a crash also exits 1, and only stderr tells it from inspect/repair.
  assert.deepEqual({ status, stderr }, { status: 0, stderr: "" });

  const { workflow, notice, ...summary } = JSON.parse(stdout);
  assert.deepEqual(summary, {
    version: "1.0.0",
    language: "en",
    revision: REVISION,
    tests: { status: "pass", revisionMatches: true, total: 42, passed: 42, failed: 0, skipped: 0, exitCode: 0 },
    reviews: [
      { agent: "agent-1", revisionMatches: true, independent: true, status: "pass" },
      { agent: "agent-2", revisionMatches: true, independent: true, status: "pass" },
    ],
    lean: { proof: "pass", revisionMatches: true, exitCode: 0, axioms: "pass", match: "pass", negative: "pass" },
  });
  assert.match(notice, /local claims/i);

  assert.equal(workflow.kind, "recorded");
  assert.equal(workflow.next, null);
  assert.deepEqual(
    workflow,
    evaluateWorkflow({
      language: "en",
      stages: [
        {
          stage: "prepr",
          checks: { tests: "pass", review: "pass", permission: "pass" },
          detail: { revision: "pass", proof: "pass", match: "pass", negative: "pass" },
        },
      ],
    }),
  );
});

const INVALID = { status: 2, stdout: "", stderr: "Invalid evidence.\n" };

function run(input, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CLI, ...args], {
    input,
    encoding: "utf8",
    timeout: 10_000,
  });
  return { status, stdout, stderr };
}

const completeEvidence = () => ({
  revision: REVISION,
  tests: { revision: REVISION, total: 42, passed: 42, failed: 0, skipped: 0, exitCode: 0 },
  lean: { revision: REVISION, exitCode: 0, axioms: "pass", match: "pass", negative: "pass" },
  reviews: [{ agent: "agent-1", revision: REVISION, independent: true, status: "pass" }],
  permission: "pass",
});

test("markdown report in Japanese keeps both reviews and the veto", () => {
  const input = completeEvidence();
  input.reviews.push({ agent: "agent-2", revision: REVISION, independent: true, status: "fail" });
  delete input.permission;

  const { status, stdout, stderr } = run(JSON.stringify(input), "--markdown");
  assert.deepEqual({ status, stderr }, { status: 1, stderr: "" });
  assert.match(stdout, /^# /);
  assert.match(stdout, /^.*agent-1.*pass.*$/m);
  assert.match(stdout, /^.*agent-2.*fail.*$/m);
  assert.match(stdout, /^.*permission.*unknown.*$/m);
  // The failed review decides the result, ahead of the unknown permission.
  assert.match(stdout, /repair/);
  assert.ok(stdout.includes("レビューで残っている問題を解消し、作成者以外の人に差分を見直してもらってください。"));
  assert.match(stdout, /承認ではありません/);
});

test("missing evidence is unknown and asks for inspection", () => {
  const { status, stdout, stderr } = run(JSON.stringify({ revision: REVISION }));
  assert.deepEqual({ status, stderr }, { status: 1, stderr: "" });

  const { language, tests, reviews, lean, workflow } = JSON.parse(stdout);
  assert.deepEqual({ language, tests, reviews, lean }, { language: "ja", tests: null, reviews: [], lean: null });
  assert.equal(workflow.kind, "inspect");
  assert.deepEqual(workflow.next, { stage: "prepr", key: "tests" });
  assert.deepEqual(workflow.stages[0].items.map((item) => item.status), Array(7).fill("unknown"));
});

test("duplicate keys are invalid even when one is escaped", () => {
  // Same value twice, so only the repeated key can be the reason.
  assert.deepEqual(run(`{"revision":"${REVISION}","\\u0072evision":"${REVISION}"}`), INVALID);
});

test("underflow in a count is invalid instead of rounding to zero", () => {
  // JSON.parse turns 1e-999 into 0, which would make this evidence complete.
  const text = JSON.stringify(completeEvidence()).replace('"failed":0', '"failed":1e-999');
  assert.deepEqual(run(text), INVALID);
});
