import { createHash } from "node:crypto";

export const VERSION = "1.0.0";
export const ERROR = "Invalid alignment.";
const ID = /^[a-z][a-z0-9_-]{0,47}$/;
const SHA = /^[0-9a-f]{64}$/;
const REV = /^[0-9a-f]{40}$/;
const MAX_ITEMS = 32;
const MAX_VALUE = 1_000_000_000;
const OPERATORS = ["at_least", "at_most", "equal"];
const TEXT = {
  ja: {
    notice: "固定条件と申告された実測値の照合のみです。根拠ファイルの実物・計測の実施・独立性は確認していません。承認ではありません。",
    recorded: "すべての条件との整合を記録しました。根拠の実物を確認してください。",
    repair: "固定した条件は変えず、不一致の原因を解消して再計測してください。",
    inspect: "不足する計測根拠を、固定した条件で取得してください。",
  },
  en: {
    notice: "Compares locked criteria with reported measurements only. Artifacts, execution and independence are not verified. This is not approval.",
    recorded: "All reported measurements agree with the locked criteria. Inspect the actual evidence.",
    repair: "Resolve the mismatch and measure again without changing the locked criteria.",
    inspect: "Collect the missing evidence under the locked criteria.",
  },
};

function reject() { throw new Error(ERROR); }
function record(value, required, optional = []) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) reject();
  const keys = Object.keys(value);
  if (!required.every(k => Object.hasOwn(value, k)) ||
      !keys.every(k => required.includes(k) || optional.includes(k))) reject();
}
function match(value, pattern) {
  if (typeof value !== "string" || !pattern.test(value)) reject();
  return value;
}
function string(value, max) {
  if (typeof value !== "string" || value.length > max || !value.trim()) reject();
  return value;
}
function integer(value) {
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_VALUE) reject();
  return value;
}
function bool(value) {
  if (typeof value !== "boolean") reject();
  return value;
}
function entries(value, fn, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > MAX_ITEMS) reject();
  const out = value.map(fn);
  if (new Set(out.map(x => x.id)).size !== out.length) reject();
  return out;
}

// Normalized property order makes a contract digest independent of JSON
// whitespace and object-key order, but binds all array ordering and content.
function normalizeContract(value) {
  record(value, ["version", "baselineRevision", "principles", "goals"]);
  if (value.version !== 1) reject();
  const baselineRevision = match(value.baselineRevision, REV);
  const principles = entries(value.principles, p => {
    record(p, ["id", "description", "expected", "methodSha256"]);
    return {
      id: match(p.id, ID), description: string(p.description, 240),
      expected: bool(p.expected), methodSha256: match(p.methodSha256, SHA),
    };
  }, 1);
  const goals = entries(value.goals, g => {
    record(g, ["id", "description", "unit", "operator", "target", "methodSha256"], ["minImprovement"]);
    if (!OPERATORS.includes(g.operator)) reject();
    const goal = {
      id: match(g.id, ID), description: string(g.description, 240), unit: string(g.unit, 32),
      operator: g.operator, target: integer(g.target), methodSha256: match(g.methodSha256, SHA),
    };
    if (Object.hasOwn(g, "minImprovement")) {
      const minimum = integer(g.minImprovement);
      if (minimum < 0 || g.operator === "equal") reject();
      goal.minImprovement = minimum;
    }
    return goal;
  }, 1);
  if (new Set([...principles, ...goals].map(x => x.id)).size !== principles.length + goals.length) reject();
  return { version: 1, baselineRevision, principles, goals };
}
function digest(contract) {
  return createHash("sha256").update(JSON.stringify(contract), "utf8").digest("hex");
}
export function contractFingerprint(input) {
  return digest(normalizeContract(input));
}

function measurement(value, valueCheck) {
  record(value, ["revision", "methodSha256", "outcome"], ["artifactSha256", "value"]);
  const r = { revision: match(value.revision, REV), methodSha256: match(value.methodSha256, SHA), outcome: value.outcome };
  if (!["measured", "error", "not-run"].includes(r.outcome)) reject();
  if (r.outcome === "not-run") {
    if (Object.hasOwn(value, "value") || Object.hasOwn(value, "artifactSha256")) reject();
  } else {
    r.artifactSha256 = match(value.artifactSha256, SHA);
    if (r.outcome === "measured") r.value = valueCheck(value.value);
    else if (Object.hasOwn(value, "value")) reject();
  }
  return r;
}
function normalizeEvidence(value, contract) {
  record(value, ["contractSha256"], ["principles", "goals"]);
  const principles = entries(Object.hasOwn(value, "principles") ? value.principles : [], p => {
    record(p, ["id", "observation"]);
    return { id: match(p.id, ID), observation: measurement(p.observation, bool) };
  });
  const goals = entries(Object.hasOwn(value, "goals") ? value.goals : [], g => {
    record(g, ["id"], ["baseline", "candidate"]);
    const r = { id: match(g.id, ID) };
    if (Object.hasOwn(g, "baseline")) r.baseline = measurement(g.baseline, integer);
    if (Object.hasOwn(g, "candidate")) r.candidate = measurement(g.candidate, integer);
    return r;
  });
  if (principles.some(p => !contract.principles.some(c => c.id === p.id)) ||
      goals.some(g => !contract.goals.some(c => c.id === g.id))) reject();
  return { contractSha256: match(value.contractSha256, SHA), principles, goals };
}
function assessObservation(m, revision, method) {
  if (!m) return { status: "unknown", reason: "missing" };
  if (m.revision !== revision) return { status: "fail", reason: "revision-mismatch" };
  if (m.methodSha256 !== method) return { status: "fail", reason: "method-mismatch" };
  if (m.outcome === "error") return { status: "fail", reason: "execution-error" };
  if (m.outcome === "not-run") return { status: "unknown", reason: "not-run" };
  return { status: "pass", reason: "reported-measurement", value: m.value };
}
function criterionPass(operator, candidate, target) {
  return operator === "at_least" ? candidate >= target :
    operator === "at_most" ? candidate <= target : candidate === target;
}
function principleCheck(p, observation, revision, usable) {
  let result = usable ? assessObservation(observation, revision, p.methodSha256) : { status: "unknown", reason: "contract-unbound" };
  if (result.status === "pass" && result.value !== p.expected)
    result = { ...result, status: "fail", reason: "principle-violated" };
  return { category: "principle", id: p.id, ...result };
}
function goalCheck(g, report, baselineRevision, targetRevision, usable) {
  if (!usable) return { category: "goal", id: g.id, status: "unknown", reason: "contract-unbound" };
  const baseline = assessObservation(report?.baseline, baselineRevision, g.methodSha256);
  const candidate = assessObservation(report?.candidate, targetRevision, g.methodSha256);
  const common = { category: "goal", id: g.id, baseline, candidate };
  // A known target failure must not be hidden by a missing baseline.
  if (candidate.status === "pass" && !criterionPass(g.operator, candidate.value, g.target))
    return { ...common, status: "fail", reason: "target-missed" };
  const failed = [baseline, candidate].find(m => m.status === "fail");
  if (failed) return { ...common, status: "fail", reason: failed.reason };
  const unknown = [baseline, candidate].find(m => m.status === "unknown");
  if (unknown) return { ...common, status: "unknown", reason: unknown.reason };
  const difference = candidate.value - baseline.value;
  const improvement = g.operator === "at_most" ? -difference : difference;
  if (Object.hasOwn(g, "minImprovement") && improvement < g.minImprovement)
    return { ...common, difference, status: "fail", reason: "improvement-missed" };
  return { ...common, difference, status: "pass", reason: "reported-measurements-meet-criteria" };
}

export function evaluateAlignment(input) {
  record(input, ["contract", "lockedContractSha256", "targetRevision"], ["language", "evidence"]);
  const language = Object.hasOwn(input, "language") ? input.language : "ja";
  if (!["ja", "en"].includes(language)) reject();
  const contract = normalizeContract(input.contract);
  const lockedHash = match(input.lockedContractSha256, SHA);
  const contractSha256 = digest(contract);
  const targetRevision = match(input.targetRevision, REV);
  const evidence = Object.hasOwn(input, "evidence") ? normalizeEvidence(input.evidence, contract) : null;
  let binding;
  if (contractSha256 !== lockedHash || (evidence && evidence.contractSha256 !== contractSha256))
    binding = { status: "fail", reason: "contract-mismatch" };
  else if (!evidence) binding = { status: "unknown", reason: "missing-evidence" };
  else if (targetRevision === contract.baselineRevision)
    binding = { status: "fail", reason: "same-revision" };
  else binding = { status: "pass", reason: "contract-matches" };
  const usable = binding.status === "pass";
  const items = [
    { category: "contract", id: "contract", ...binding },
    ...contract.principles.map(p => principleCheck(p, evidence?.principles.find(x => x.id === p.id)?.observation, targetRevision, usable)),
    ...contract.goals.map(g => goalCheck(g, evidence?.goals.find(x => x.id === g.id), contract.baselineRevision, targetRevision, usable)),
  ];
  const failed = items.find(x => x.status === "fail");
  const next = failed ?? items.find(x => x.status === "unknown");
  const kind = failed ? "repair" : next ? "inspect" : "recorded";
  return { version: VERSION, language, kind, contractSha256, targetRevision, items,
    next: next ? { category: next.category, id: next.id, reason: next.reason } : null,
    action: TEXT[language][kind], notice: TEXT[language].notice };
}

// Plain integer lexemes prevent underflow, exponent rounding and -0 ambiguity.
export function checkNumberToken(_key, value, { source }) {
  if (typeof value === "number" && !/^(?:0|-?[1-9][0-9]*)$/.test(source)) reject();
  return value;
}
