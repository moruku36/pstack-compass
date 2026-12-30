import { isClosedObject } from "./core.js";
import { PLAYBOOKS, PRINCIPLES, SKILLS } from "./pstack.js";
import lock from "./pstack-upstream.json" with { type: "json" };

export const VERSION = "1.1.0";
const STATUSES = ["pass", "fail", "unknown"];
const TEXT = {
  ja: {
    repair: (label) => `この手順の問題を直し、もう一度確かめてください: ${label}`,
    inspect: (label) => `済んだ根拠を探し、なければ実施してください: ${label}`,
    recorded: "記録されたすべての pass について、根拠を自分で確認してください。",
    notice: "自己申告の整理のみです。どの手順も実行も検証もしていません。承認でも実行許可でもありません。",
  },
  en: {
    repair: (label) => `Fix what went wrong in this step, then check it again: ${label}`,
    inspect: (label) => `Look for evidence that this is done. If there is none, do it: ${label}`,
    recorded: "Verify the evidence behind every recorded pass yourself.",
    notice: "Self-report only. No step was performed or verified. This is not approval or permission to execute.",
  },
};

function reject() {
  throw new Error("Invalid playbook.");
}

function readLanguage(language) {
  if (language !== "ja" && language !== "en") reject();
  return language;
}

const upstream = () => ({ version: lock.version, commit: lock.commit });

function evaluate(input) {
  if (!isClosedObject(input, ["playbook", "language", "checks"])) reject();
  const { playbook: name, language = "ja", checks: suppliedChecks = {} } = input;
  readLanguage(language);
  const playbook = PLAYBOOKS.find((candidate) => candidate.name === name);
  if (!playbook) reject();
  if (!isClosedObject(suppliedChecks, playbook.steps.map(({ key }) => key))) reject();
  const checks = { ...suppliedChecks };
  if (!Object.values(checks).every((status) => STATUSES.includes(status))) reject();

  const items = playbook.steps.map(({ key, uses, [language]: label }) => ({
    key,
    status: Object.hasOwn(checks, key) ? checks[key] : "unknown",
    label,
    uses: [...uses],
  }));
  const next = items.find(({ status }) => status === "fail") ?? items.find(({ status }) => status === "unknown");
  const kind = next ? (next.status === "fail" ? "repair" : "inspect") : "recorded";
  const text = TEXT[language];

  return {
    version: VERSION,
    upstream: upstream(),
    language,
    playbook: name,
    title: playbook.title[language],
    items,
    gaps: items.filter(({ status }) => status !== "pass").map(({ key }) => key),
    kind,
    next: next?.key ?? null,
    action: next ? text[kind](next.label) : text.recorded,
    notice: text.notice,
  };
}

/** Organizes self-reported statuses for one pstack playbook. Throws one fixed Error on invalid input. */
export function evaluatePlaybook(input) {
  try {
    return evaluate(input);
  } catch {
    // One fixed message: never echo input or an underlying error.
    return reject();
  }
}

/** Returns a fresh copy of the pstack catalog in one language. */
export function listPstack(language = "ja") {
  readLanguage(language);
  return {
    version: VERSION,
    upstream: upstream(),
    language,
    playbooks: PLAYBOOKS.map(({ name, title, summary, steps }) => ({
      name,
      title: title[language],
      summary: summary[language],
      steps: steps.map(({ key, uses, [language]: label }) => ({ key, label, uses: [...uses] })),
    })),
    principles: PRINCIPLES.map(({ name, group, [language]: summary }) => ({ name, group, summary })),
    skills: SKILLS.map(({ name, [language]: summary }) => ({ name, summary })),
  };
}
