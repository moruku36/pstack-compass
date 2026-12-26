import { evaluateChecklist } from "./core.js";

const VERSION = "1.0.0";
const MAX_STAGES = 5;
const TEXT = {
  ja: {
    recorded: "記録されたすべての pass について、根拠を自分で確認してください。",
    notice: "自己申告の整理のみです。テストもレビューも実施していません。承認でも実行許可でもありません。",
  },
  en: {
    recorded: "Verify the evidence behind every recorded pass yourself.",
    notice: "Self-report only. No tests or reviews were performed. This is not approval or permission to execute.",
  },
};

function reject() {
  throw new Error("Invalid workflow.");
}

// Reads through the descriptor so that an accessor is rejected, never run.
function readField(owner, key) {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value") || descriptor.value === undefined) reject();
  return descriptor.value;
}

function copyRecord(value, allowed) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) reject();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) reject();
  const copy = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || (allowed && !allowed.includes(key))) reject();
    copy[key] = readField(value, key);
  }
  return copy;
}

function copyStages(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) reject();
  const { length } = value;
  if (length < 1 || length > MAX_STAGES) reject();
  // Every index plus "length", and nothing else.
  if (Reflect.ownKeys(value).length !== length + 1) reject();
  return Array.from({ length }, (_, index) => readField(value, index));
}

// Key and status names are validated by core.js.
function copyStatuses(value) {
  const statuses = copyRecord(value);
  if (Object.values(statuses).some((status) => typeof status !== "string")) reject();
  return statuses;
}

function evaluateRow(value, language) {
  const row = copyRecord(value, ["stage", "checks", "detail"]);
  if (typeof row.stage !== "string") reject();
  const request = { stage: row.stage, language };
  for (const field of ["checks", "detail"]) {
    if (field in row) request[field] = copyStatuses(row[field]);
  }
  return evaluateChecklist(request);
}

function evaluate(input) {
  const root = copyRecord(input, ["stages", "language"]);
  const language = "language" in root ? root.language : "ja";
  if (language !== "ja" && language !== "en") reject();

  const stages = copyStages(root.stages).map((row) => evaluateRow(row, language));
  if (new Set(stages.map(({ stage }) => stage)).size !== stages.length) reject();

  // Core already picks the first failed, then first unknown, key in a stage.
  const firstWith = (status) => stages.find(({ items }) => items.some((item) => item.status === status));
  const failed = firstWith("fail");
  const target = failed ?? firstWith("unknown");
  const kind = failed ? "repair" : target ? "inspect" : "recorded";

  return {
    version: VERSION,
    language,
    stages,
    kind,
    next: target ? { stage: target.stage, key: target.next } : null,
    action: target ? target.action : TEXT[language].recorded,
    notice: TEXT[language].notice,
  };
}

export function evaluateWorkflow(input) {
  try {
    return evaluate(input);
  } catch {
    // One fixed message: never echo input or an underlying error.
    throw new Error("Invalid workflow.");
  }
}
