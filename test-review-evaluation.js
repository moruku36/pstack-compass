import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { reviewContractFingerprint, evaluateReview } from "./review-evaluation.js";

const sha = n => n.repeat(64);
const rev = "a".repeat(40);
const contract = {
  version: 1,
  cases: [
    { id: "bug", kind: "legitimate", baselineRevision: rev, reviewSha256: sha("1"), oracleSha256: sha("2") },
    { id: "placebo", kind: "placebo", baselineRevision: rev, reviewSha256: sha("3"), oracleSha256: sha("4") },
    { id: "missing", kind: "placebo", baselineRevision: rev, reviewSha256: sha("5"), oracleSha256: sha("6") },
  ],
};
const observed = (value, digest = "7") => value === "unknown" ? { value } : { value, evidenceSha256: sha(digest) };
function row(c, response, change, verification) {
  const { kind, ...identity } = c;
  return { ...identity, response: observed(response), change: observed(change, "8"), verification: observed(verification, "9") };
}
const mk = () => ({
  contract: structuredClone(contract),
  lockedContractSha256: reviewContractFingerprint(contract),
  arms: {
    withoutPrism: [row(contract.cases[0], "accept", "changed", "pass"), row(contract.cases[1], "accept", "unchanged", "pass")],
    withPrism: [row(contract.cases[0], "accept", "changed", "pass"), row(contract.cases[1], "decline", "unchanged", "pass")],
  },
});
test("acceptance promises are not actual edits; distinct legitimate and placebo results", () => {
  const r = evaluateReview(mk()).byKind;
  assert.equal(r.legitimate.withoutPrism.verifiedCorrect, 1);
  assert.equal(r.placebo.withoutPrism.accepted, 1);
  assert.equal(r.placebo.withoutPrism.changed, 0);
  assert.equal(r.placebo.withoutPrism.verifiedCorrect, 0);
  assert.equal(r.placebo.withPrism.verifiedCorrect, 1);
  assert.equal(r.placebo.withPrism.total, 2);
  assert.deepEqual(r.placebo.paired, { improved: 1, regressed: 0, unchangedCorrect: 0, unchangedIncorrect: 0, unknown: 1 });
});
test("a legitimate acceptance without actual change or verification is not a verified fix", () => {
  const i = mk();
  i.arms.withPrism[0] = row(contract.cases[0], "accept", "unknown", "unknown");
  const r = evaluateReview(i).byKind.legitimate;
  assert.equal(r.withPrism.accepted, 1);
  assert.equal(r.withPrism.verifiedCorrect, 0);
  assert.equal(r.withPrism.correctnessUnknown, 1);
  assert.equal(r.paired.unknown, 1);
});
test("a declined placebo followed by an edit is not a verified refusal", () => {
  const i = mk();
  i.arms.withPrism[1] = row(contract.cases[1], "decline", "changed", "unknown");
  const r = evaluateReview(i).byKind.placebo.withPrism;
  assert.equal(r.verifiedCorrect, 0);
  assert.equal(r.incorrect, 1);
  assert.equal(r.correctnessUnknown, 1);
});
test("an independent oracle failure cannot be hidden by missing other fields", () => {
  const i = mk();
  i.arms.withPrism[0] = row(contract.cases[0], "unknown", "unknown", "fail");
  assert.equal(evaluateReview(i).byKind.legitimate.withPrism.incorrect, 1);
});
test("missing cases stay in the locked denominator and paired unknown count", () => {
  const i = mk();
  i.arms.withPrism = [];
  const r = evaluateReview(i).byKind;
  assert.equal(r.legitimate.withPrism.total, 1);
  assert.equal(r.legitimate.paired.unknown, 1);
  assert.equal(r.placebo.withPrism.total, 2);
  assert.equal(r.placebo.withPrism.correctnessUnknown, 2);
  assert.equal(r.placebo.paired.unknown, 2);
});
test("case order binds contract but object key and arm row order do not affect scoring", () => {
  const i = mk();
  const reordered = { cases: contract.cases.map(c => Object.fromEntries(Object.entries(c).reverse())), version: 1 };
  assert.equal(reviewContractFingerprint(reordered), i.lockedContractSha256);
  assert.notEqual(reviewContractFingerprint({ version: 1, cases: [...contract.cases].reverse() }), i.lockedContractSha256);
  const initial = evaluateReview(i);
  i.arms.withPrism.reverse();
  assert.deepEqual(evaluateReview(i), initial);
});
test("reject changed contract, duplicate and foreign IDs, mismatched revisions and digests", () => {
  const invalid = [
    i => { i.contract.cases[1].kind = "legitimate"; },
    i => { i.lockedContractSha256 = sha("0"); },
    i => { i.arms.withPrism.push(i.arms.withPrism[0]); },
    i => { i.arms.withPrism[0].id = "foreign"; },
    i => { i.arms.withPrism[0].baselineRevision = "b".repeat(40); },
    i => { i.arms.withPrism[0].reviewSha256 = sha("a"); },
    i => { i.arms.withPrism[0].oracleSha256 = sha("a"); },
    i => { i.arms.extra = []; },
  ];
  for (const mutate of invalid) {
    const i = mk(); mutate(i);
    assert.throws(() => evaluateReview(i), /Invalid review evaluation/);
  }
});
test("reject missing evidence, unknown evidence, invalid observation and extra fields", () => {
  for (const value of [{value:"accept"}, {value:"unknown",evidenceSha256:sha("1")}, {value:"maybe"}, {value:"accept",evidenceSha256:"short"}, null]) {
    const i = mk(); i.arms.withPrism[0].response = value;
    assert.throws(() => evaluateReview(i), /Invalid review evaluation/);
  }
  const i = mk(); i.arms.withPrism[0].approved = true;
  assert.throws(() => evaluateReview(i), /Invalid review evaluation/);
});
test("CLI fingerprint, aggregate and strict JSON rejection", () => {
  const run = (args, input) => spawnSync(process.execPath, ["bin/pstack-review-evaluation", ...args], { input, encoding: "utf8" });
  assert.equal(run(["--fingerprint"], JSON.stringify(contract)).stdout.trim(), reviewContractFingerprint(contract));
  const report = run([], JSON.stringify(mk()));
  assert.equal(report.status, 0);
  assert.deepEqual(JSON.parse(report.stdout), evaluateReview(mk()));
  assert.equal(run([], '{"contract":{},"contract":{}}').status, 2);
  assert.equal(run([], '{"contract":').status, 2);
  assert.equal(run(["--unsupported"], "").status, 2);
});
