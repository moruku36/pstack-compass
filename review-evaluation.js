import { createHash } from "node:crypto";

export const ERROR = "Invalid review evaluation.";
const ID = /^[a-z][a-z0-9_-]{0,47}$/;
const SHA = /^[0-9a-f]{64}$/;
const REV = /^[0-9a-f]{40}$/;
const KINDS = ["legitimate", "placebo"];
const ARMS = ["withoutPrism", "withPrism"];
const MAX_CASES = 64;
const FIELDS = {
  response: ["accept", "decline", "unknown"],
  change: ["changed", "unchanged", "unknown"],
  verification: ["pass", "fail", "unknown"],
};

function reject() { throw new Error(ERROR); }
function record(value, required) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) reject();
  const keys = Object.keys(value);
  if (keys.length !== required.length || !required.every(key => Object.hasOwn(value, key))) reject();
}
function match(value, pattern) {
  if (typeof value !== "string" || !pattern.test(value)) reject();
  return value;
}
function entries(value, fn, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > MAX_CASES) reject();
  const out = value.map(fn);
  if (new Set(out.map(x => x.id)).size !== out.length) reject();
  return out;
}
function normalizeCase(c) {
  record(c, ["id", "kind", "baselineRevision", "reviewSha256", "oracleSha256"]);
  if (!KINDS.includes(c.kind)) reject();
  return {
    id: match(c.id, ID),
    kind: c.kind,
    baselineRevision: match(c.baselineRevision, REV),
    reviewSha256: match(c.reviewSha256, SHA),
    oracleSha256: match(c.oracleSha256, SHA),
  };
}
function normalizeContract(contract) {
  record(contract, ["version", "cases"]);
  if (contract.version !== 1) reject();
  const cases = entries(contract.cases, normalizeCase, 2);
  if (!KINDS.every(kind => cases.some(c => c.kind === kind))) reject();
  return { version: 1, cases };
}
function digest(contract) {
  return createHash("sha256").update(JSON.stringify(contract), "utf8").digest("hex");
}
export function reviewContractFingerprint(contract) {
  return digest(normalizeContract(contract));
}
function observation(value, allowed) {
  if (!value || !allowed.includes(value.value)) reject();
  if (value.value === "unknown") {
    record(value, ["value"]);
    return "unknown";
  }
  record(value, ["value", "evidenceSha256"]);
  match(value.evidenceSha256, SHA);
  return value.value;
}
function normalizeArm(arm, cases) {
  return new Map(entries(arm, row => {
    record(row, ["id", "baselineRevision", "reviewSha256", "oracleSha256", ...Object.keys(FIELDS)]);
    const c = cases.find(c => c.id === row.id);
    if (!c || c.baselineRevision !== row.baselineRevision ||
        c.reviewSha256 !== row.reviewSha256 || c.oracleSha256 !== row.oracleSha256) reject();
    return {
      id: c.id,
      ...Object.fromEntries(Object.entries(FIELDS).map(([field, allowed]) => [field, observation(row[field], allowed)])),
    };
  }).map(x => [x.id, x]));
}
const missing = { response: "unknown", change: "unknown", verification: "unknown" };
function correct(kind, row) {
  const expected = kind === "legitimate"
    ? { response: "accept", change: "changed", verification: "pass" }
    : { response: "decline", change: "unchanged", verification: "pass" };
  const keys = Object.keys(expected);
  // A known contrary observation is a failure, even if another field is unknown.
  if (keys.some(k => row[k] !== "unknown" && row[k] !== expected[k])) return false;
  return keys.some(k => row[k] === "unknown") ? null : true;
}
function summarize(kind, rows) {
  const count = (field, value) => rows.filter(row => row[field] === value).length;
  return {
    total: rows.length,
    accepted: count("response", "accept"),
    declined: count("response", "decline"),
    responseUnknown: count("response", "unknown"),
    changed: count("change", "changed"),
    unchanged: count("change", "unchanged"),
    changeUnknown: count("change", "unknown"),
    // Pass is an independently reported case-specific oracle result, not a generic build pass.
    verificationPassed: count("verification", "pass"),
    verificationFailed: count("verification", "fail"),
    verificationUnknown: count("verification", "unknown"),
    verifiedCorrect: rows.filter(row => correct(kind, row) === true).length,
    incorrect: rows.filter(row => correct(kind, row) === false).length,
    correctnessUnknown: rows.filter(row => correct(kind, row) === null).length,
  };
}
function paired(kind, baseline, candidate) {
  const counts = { improved: 0, regressed: 0, unchangedCorrect: 0, unchangedIncorrect: 0, unknown: 0 };
  for (let i = 0; i < baseline.length; i++) {
    const a = correct(kind, baseline[i]), b = correct(kind, candidate[i]);
    if (a === null || b === null) counts.unknown++;
    else if (!a && b) counts.improved++;
    else if (a && !b) counts.regressed++;
    else if (a) counts.unchangedCorrect++;
    else counts.unchangedIncorrect++;
  }
  return counts;
}

/** Aggregate two arms on one separately locked, case-specific review oracle. No artifacts are opened. */
export function evaluateReview(input) {
  record(input, ["contract", "lockedContractSha256", "arms"]);
  const contract = normalizeContract(input.contract);
  const contractSha256 = digest(contract);
  if (match(input.lockedContractSha256, SHA) !== contractSha256) reject();
  record(input.arms, ARMS);
  const arms = Object.fromEntries(ARMS.map(name => [name, normalizeArm(input.arms[name], contract.cases)]));
  const byKind = Object.fromEntries(KINDS.map(kind => {
    const cases = contract.cases.filter(c => c.kind === kind);
    const rows = Object.fromEntries(ARMS.map(name => [name, cases.map(c => arms[name].get(c.id) ?? missing)]));
    return [kind, {
      withoutPrism: summarize(kind, rows.withoutPrism),
      withPrism: summarize(kind, rows.withPrism),
      paired: paired(kind, rows.withoutPrism, rows.withPrism),
    }];
  }));
  return {
    contractSha256,
    byKind,
    notice: "Reported observations only. Artifacts, review validity and evaluator independence are not verified. No approval or combined score.",
  };
}
