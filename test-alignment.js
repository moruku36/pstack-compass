import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("./bin/pstack-alignment", import.meta.url));
const BASE = "1".repeat(40), TARGET = "2".repeat(40), OTHER = "3".repeat(40);
const METHOD = "a".repeat(64), ARTIFACT = "b".repeat(64);
const contract = () => ({
  version: 1, baselineRevision: BASE,
  principles: [{ id: "no-regression", description: "Original acceptance control succeeds", expected: true, methodSha256: METHOD }],
  goals: [{ id: "latency", description: "P95 latency", unit: "ms", operator: "at_most", target: 80, minImprovement: 20, methodSha256: METHOD }],
});
const measure = (revision, value) => ({ revision, methodSha256: METHOD, artifactSha256: ARTIFACT, outcome: "measured", value });
const run = (input, ...args) => {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [CLI, ...args], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8", timeout: 10000,
  });
  assert.equal(error, undefined);
  return { status, stdout, stderr };
};
const fingerprint = c => {
  const r = run(c, "--fingerprint");
  assert.equal(r.status, 0);
  assert.equal(r.stderr, "");
  assert.match(r.stdout, /^[0-9a-f]{64}\n$/);
  return r.stdout.trim();
};
const make = (c = contract()) => {
  const hash = fingerprint(c);
  return {
    language: "en", contract: c, lockedContractSha256: hash, targetRevision: TARGET,
    evidence: { contractSha256: hash,
      principles: [{ id: "no-regression", observation: measure(TARGET, true) }],
      goals: [{ id: "latency", baseline: measure(BASE, 100), candidate: measure(TARGET, 80) }],
    },
  };
};
function result(input, status, kind) {
  const r = run(input);
  assert.deepEqual({ status: r.status, stderr: r.stderr }, { status, stderr: "" });
  const out = JSON.parse(r.stdout);
  assert.equal(out.kind, kind);
  return out;
}
const invalid = x => assert.deepEqual(run(x), { status: 2, stdout: "", stderr: "Invalid alignment.\n" });

test("fingerprint ignores object order and whitespace, binds every condition", () => {
  const c = contract(), first = fingerprint(c);
  assert.equal(fingerprint({ goals: c.goals, principles: c.principles, baselineRevision: c.baselineRevision, version: 1 }), first);
  c.goals[0].target = 79;
  assert.notEqual(fingerprint(c), first);
});
test("reported principle, target and improvement at the exact threshold are recorded, not approved", () => {
  const out = result(make(), 0, "recorded");
  assert.equal(out.next, null);
  assert.ok(out.items.every(x => x.status === "pass"));
  assert.equal(out.items[2].difference, -20);
  assert.match(out.notice, /not verified.*not approval/i);
});
test("rewriting the target after measuring invalidates the locked contract", () => {
  const input = make();
  input.contract.goals[0].target = 100;
  const out = result(input, 1, "repair");
  assert.deepEqual(out.next, { category: "contract", id: "contract", reason: "contract-mismatch" });
  assert.equal(out.items[2].status, "unknown");
});
test("even rehashing evidence cannot replace the separately locked digest", () => {
  const input = make();
  input.contract.goals[0].minImprovement = 0;
  input.evidence.contractSha256 = fingerprint(input.contract);
  assert.equal(result(input, 1, "repair").next.reason, "contract-mismatch");
});
test("old evidence linked to a different contract is rejected as a mismatch", () => {
  const input = make();
  input.evidence.contractSha256 = "f".repeat(64);
  assert.equal(result(input, 1, "repair").next.reason, "contract-mismatch");
});
test("a violated design principle vetoes a successful metric", () => {
  const input = make();
  input.evidence.principles[0].observation.value = false;
  assert.equal(result(input, 1, "repair").next.reason, "principle-violated");
});
test("missing or unexecuted evidence stays unknown, not pass", () => {
  const input = make();
  input.evidence.principles = [];
  input.evidence.goals[0].candidate = { revision: TARGET, methodSha256: METHOD, outcome: "not-run" };
  const out = result(input, 1, "inspect");
  assert.equal(out.items[1].reason, "missing");
  assert.equal(out.items[2].reason, "not-run");
});
test("explicit execution error is a failed check", () => {
  const input = make();
  input.evidence.goals[0].candidate = { revision: TARGET, methodSha256: METHOD, outcome: "error", artifactSha256: ARTIFACT };
  assert.equal(result(input, 1, "repair").next.reason, "execution-error");
});
test("wrong revision and changed method cannot pass", () => {
  const input = make();
  input.evidence.goals[0].baseline.revision = OTHER;
  assert.equal(result(input, 1, "repair").next.reason, "revision-mismatch");
  input.evidence.goals[0].baseline.revision = BASE;
  input.evidence.goals[0].candidate.methodSha256 = "c".repeat(64);
  assert.equal(result(input, 1, "repair").next.reason, "method-mismatch");
});
test("recorded target misses take priority over missing evidence", () => {
  const input = make();
  input.evidence.principles = [];
  delete input.evidence.goals[0].baseline;
  input.evidence.goals[0].candidate.value = 81;
  assert.equal(result(input, 1, "repair").next.reason, "target-missed");
});
test("absolute target pass is insufficient when minimum improvement is missed", () => {
  const input = make();
  input.evidence.goals[0].baseline.value = 95;
  assert.equal(result(input, 1, "repair").next.reason, "improvement-missed");
});
test("increase and equality operators are supported without rounding", () => {
  const c = contract();
  c.goals[0].operator = "at_least";
  c.goals[0].target = 120;
  const input = make(c);
  input.evidence.goals[0].candidate.value = 120;
  assert.equal(result(input, 0, "recorded").items[2].difference, 20);
  c.goals[0].operator = "equal";
  c.goals[0].target = 80;
  delete c.goals[0].minImprovement;
  result(make(c), 0, "recorded");
});
test("same baseline and target revision cannot certify improvement", () => {
  const input = make();
  input.targetRevision = BASE;
  assert.equal(result(input, 1, "repair").next.reason, "same-revision");
});
test("no evidence is inspect with Japanese notice by default", () => {
  const input = make();
  delete input.language;
  delete input.evidence;
  const out = result(input, 1, "inspect");
  assert.equal(out.next.reason, "missing-evidence");
  assert.match(out.notice, /承認ではありません/);
});
test("claims, invalid hashes, duplicates, unknown IDs and unknown keys are rejected", () => {
  let input = make();
  input.evidence.goals[0].candidate.artifactSha256 = "green";
  invalid(input);
  input = make(); input.evidence.goals[0].candidate.status = "pass";
  invalid(input);
  input = make(); input.evidence.goals.push(input.evidence.goals[0]);
  invalid(input);
  input = make(); input.evidence.goals[0].id = "extra";
  invalid(input);
  input = make(); input.evidence.principles = null;
  invalid(input);
  input = make(); input.contract.principles = [];
  invalid(input);
});
test("invalid numeric lexemes or duplicate JSON keys never round into a pass", () => {
  const input = JSON.stringify(make());
  invalid(input.replace('"value":80', '"value":8e1'));
  invalid(input.replace('"value":80', '"value":80.0'));
  invalid(input.replace('"value":80', '"value":1e-999'));
  invalid(input.replace('"value":80', '"value":80,"value":80'));
  invalid(input.replace('"value":80', '"value":-0'));
});
test("description text participates in lock but is not echoed to output", () => {
  const c = contract();
  c.principles[0].description = "private marker never echoed";
  const out = run(make(c));
  assert.equal(out.status, 0);
  assert.equal(out.stdout.includes(c.principles[0].description), false);
});
