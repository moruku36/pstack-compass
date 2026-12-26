const TOOL_NAME = "pstack_checklist";
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const STATUSES = ["pass", "fail", "unknown"];
const LANGUAGES = ["ja", "en"];
const DEFAULT_LANGUAGE = "ja";
const DETAIL_STAGE = "prepr";
const GENERIC_ERROR = "pstack_checklist: 入力または利用条件が正しくありません。";

const MESSAGES = {
  ja: {
    stages: {
      design: "設計",
      diagnosis: "原因調査",
      review: "レビュー",
      prepr: "PR提出前",
      retro: "振り返り",
    },
    statuses: { pass: "申告済み", fail: "要対応", unknown: "未確認" },
    title: (stage) => `${stage}チェックリスト(自己申告)`,
    next: "次の対応",
    limits: "制約",
    notice:
      "これは自己申告の整理だけです。テストやレビューは実行しておらず、自動承認や公開可否の判定も行いません。",
    recorded: (count) =>
      `${count}項目とも申告済みとして整理しました。次に進む前に、担当者が根拠の現物を直接確認してください。`,
  },
  en: {
    stages: {
      design: "Design",
      diagnosis: "Diagnosis",
      review: "Review",
      prepr: "Pre-PR",
      retro: "Retrospective",
    },
    statuses: { pass: "Reported done", fail: "Needs action", unknown: "Not confirmed" },
    title: (stage) => `${stage} checklist (self-reported)`,
    next: "Next step",
    limits: "Limits",
    notice:
      "This only organizes self-reports. It did not run any tests or reviews, and it does not approve anything or decide whether to release.",
    recorded: (count) =>
      `All ${count} items are reported as done. Before moving on, a responsible person must check the actual evidence directly.`,
  },
};

// `advice` is used by ordinary calls. `repair` and `inspect` are used when detail is given.
const STAGES = {
  design: [
    {
      key: "goal",
      ja: {
        label: "達成を測れる目標がある",
        advice: "完了を判定できる数値か観察可能な状態を、目標として1文で書いてください。",
      },
      en: {
        label: "The goal is measurable",
        advice: "Write the goal in one sentence, as a number or observable state that shows when the work is done.",
      },
    },
    {
      key: "boundary",
      ja: {
        label: "対象範囲と除外範囲が決まっている",
        advice: "今回変えるものと変えないものを、それぞれ箇条書きで分けてください。",
      },
      en: {
        label: "What is in and out of scope is decided",
        advice: "Make two separate lists: what will change this time and what will not.",
      },
    },
    {
      key: "rollback",
      ja: {
        label: "変更を元に戻せる",
        advice: "元に戻す手順と、戻すと判断する条件を書き出してください。",
      },
      en: {
        label: "The change can be undone",
        advice: "Write down the steps to undo the change and the conditions for deciding to do so.",
      },
    },
  ],
  diagnosis: [
    {
      key: "reproduce",
      ja: {
        label: "最小の手順で再現できる",
        advice: "不要な条件を削り、問題が起きる最短の手順と入力を記録してください。",
      },
      en: {
        label: "The problem can be reproduced with minimal steps",
        advice: "Remove unneeded conditions, then record the shortest steps and input that cause the problem.",
      },
    },
    {
      key: "isolate",
      ja: {
        label: "変数を1つに絞って比べている",
        advice: "他の条件を固定し、1か所だけ変えて結果の差を比べてください。",
      },
      en: {
        label: "Comparisons change one variable at a time",
        advice: "Keep all other conditions fixed, change one thing, and compare the results.",
      },
    },
    {
      key: "counterexample",
      ja: {
        label: "仮説を否定しうる例を調べた",
        advice: "仮説が誤りなら起きるはずの事例を1つ決め、実際に確かめてください。",
      },
      en: {
        label: "A case that could disprove the hypothesis was checked",
        advice: "Choose one case that should occur if the hypothesis is wrong, and actually check it.",
      },
    },
  ],
  review: [
    {
      key: "independence",
      ja: {
        label: "作成者とは別の読み手がいる",
        advice: "作成に関わっていない人に、結論を伝えずに読んでもらってください。",
      },
      en: {
        label: "There is a reader other than the author",
        advice: "Ask someone who was not involved in the work to read it, without telling them the conclusion.",
      },
    },
    {
      key: "risk",
      ja: {
        label: "見落としたリスクを探した",
        advice: "失敗時の影響が大きい箇所を挙げ、まだ検討していない条件を探してください。",
      },
      en: {
        label: "Overlooked risks were looked for",
        advice: "List the places where a failure would do the most harm, and look for conditions not yet considered.",
      },
    },
    {
      key: "evidence",
      ja: {
        label: "主張に反する証拠を確認した",
        advice: "主張と矛盾するログ、実例、測定値を探し、見つけた内容を併記してください。",
      },
      en: {
        label: "Evidence against the claims was checked",
        advice: "Look for logs, real cases, or measurements that contradict the claims, and record them next to the claims.",
      },
    },
  ],
  prepr: [
    {
      key: "tests",
      ja: {
        label: "対象リビジョンでテストした",
        advice: "提出するリビジョンを特定し、そのリビジョンでテストを実行して結果を残してください。",
        repair: "テストで見つかった問題を直し、提出するリビジョンで再実行して結果を残してください。",
        inspect: "提出するリビジョンでのテスト記録を探し、なければテストを実行して結果を残してください。",
      },
      en: {
        label: "The target revision was tested",
        advice: "Identify the revision you will submit, run the tests on that revision, and keep the results.",
        repair: "Fix the problem found in testing, rerun the tests on the revision you will submit, and keep the results.",
        inspect: "Look for test results from the revision you will submit. If there are none, run the tests and keep the results.",
      },
    },
    {
      key: "review",
      ja: {
        label: "独立したレビューを受けた",
        advice: "作成者以外の人に差分のレビューを依頼し、指摘への対応を記録してください。",
        repair: "レビューで残っている問題を解消し、作成者以外の人に差分を見直してもらってください。",
        inspect: "作成者以外の人によるレビュー記録を探し、なければ差分のレビューを依頼してください。",
      },
      en: {
        label: "An independent review was done",
        advice: "Ask someone other than the author to review the diff, and record how each comment was handled.",
        repair: "Resolve the open review problems, then have someone other than the author review the diff again.",
        inspect: "Look for a review record from someone other than the author. If there is none, ask for a review of the diff.",
      },
    },
    {
      key: "permission",
      ja: {
        label: "明示的な許可を得た",
        advice: "権限を持つ人に対象と操作を示し、明示的な許可を得てください。この応答は許可の代わりになりません。",
        repair: "提出を止め、権限を持つ人に対象と操作を示して明示的な許可を得てください。この応答は許可の代わりになりません。",
        inspect: "対象と操作を明記した許可の記録があるか、権限を持つ人に確認してください。この応答は許可の代わりになりません。",
      },
      en: {
        label: "Explicit permission was given",
        advice: "Show an authorized person the target and the operation, and get explicit permission. This response is not a substitute for permission.",
        repair: "Hold the submission, show an authorized person the target and the operation, and get explicit permission. This response is not a substitute for permission.",
        inspect: "Ask an authorized person whether there is a record of permission naming the target and the operation. This response is not a substitute for permission.",
      },
    },
  ],
  retro: [
    {
      key: "outcome",
      ja: {
        label: "実際に観測した差を記録した",
        advice: "予定と実績を並べ、観測できた差だけを記録してください。",
      },
      en: {
        label: "The differences actually observed were recorded",
        advice: "Put the plan and the actual results side by side, and record only the differences you observed.",
      },
    },
    {
      key: "cause",
      ja: {
        label: "原因と推測を区別した",
        advice: "証拠のある原因と推測を別の欄に分け、推測には確認方法を添えてください。",
      },
      en: {
        label: "Causes and guesses are kept apart",
        advice: "Separate causes backed by evidence from guesses, and add a way to check each guess.",
      },
    },
    {
      key: "prevention",
      ja: {
        label: "再発を防ぐ確認方法がある",
        advice: "同じ問題を早く見つける確認を1つ決め、担当と実施時期を書いてください。",
      },
      en: {
        label: "There is a check to prevent a repeat",
        advice: "Choose one check that would catch the same problem early, and write down who will do it and when.",
      },
    },
  ],
};

const DETAIL_ITEMS = [
  {
    key: "revision",
    ja: {
      label: "提出するリビジョンと差分が検証した版と一致する",
      repair: "提出する版と検証した版の違いをなくし、一致した版で検証をやり直してください。",
      inspect: "提出するコミットIDと差分を、検証時の記録と照合してください。",
    },
    en: {
      label: "The submitted revision and diff match the verified version",
      repair: "Remove the mismatch between the submitted and verified versions, then verify the matching version again.",
      inspect: "Compare the commit ID and diff you will submit with the verification record.",
    },
  },
  {
    key: "proof",
    ja: {
      label: "意図した定理をLeanで検査し、公理も確認した",
      repair: "定理の文または証明を直してLeanで再検査し、依存する公理も確認し直してください。",
      inspect: "定理の文が意図どおりか読み、Leanの検査結果と依存する公理の一覧を確認してください。",
    },
    en: {
      label: "Lean checked the intended theorems and their axioms were audited",
      repair: "Fix the theorem statements or proofs, check them again in Lean, and audit their axioms again.",
      inspect: "Read the theorem statements to confirm they say what you intend, then check the Lean result and the list of axioms.",
    },
  },
  {
    key: "match",
    ja: {
      label: "実装とモデルが同じ事例で固定の期待値と一致する",
      repair: "食い違う事例を特定し、期待値を結果に合わせて変えずに、実装またはモデルの誤りを直してください。",
      inspect: "同じ事例を実装とモデルの両方で実行し、それぞれの結果を固定の期待値と比べてください。",
    },
    en: {
      label: "The implementation and model agree with fixed expectations on the same cases",
      repair: "Find the cases that differ and fix the implementation or model. Do not change the expectations just to fit the results.",
      inspect: "Run the same cases through the implementation and the model, and compare both results with the fixed expectations.",
    },
  },
  {
    key: "negative",
    ja: {
      label: "意図的に入れた誤りを検出できた",
      repair: "誤りを見逃した原因を調べて確認方法を直し、同じ誤りを検出できるか再び試してください。",
      inspect: "元のファイルを変えずに、写しへ誤りを1つ入れ、同じ確認方法で検出できるか試してください。",
    },
    en: {
      label: "An intentional mistake was detected",
      repair: "Find out why the mistake was missed, fix the check, and confirm that it now detects the same mistake.",
      inspect: "Put one mistake into a copy, leaving the original files unchanged, and see whether the same check detects it.",
    },
  },
];

function statusProperties(stage, items) {
  return Object.fromEntries(
    items.map(({ key, ja }) => [
      key,
      { type: "string", enum: [...STATUSES], description: `${stage}専用: ${ja.label}` },
    ]),
  );
}

const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  required: ["stage"],
  properties: {
    stage: {
      type: "string",
      enum: Object.keys(STAGES),
      description: "確認する工程。",
    },
    checks: {
      type: "object",
      additionalProperties: false,
      description: "選んだ工程の項目だけを指定する。省略した項目はunknownになる。",
      properties: Object.assign(
        {},
        ...Object.entries(STAGES).map(([stage, items]) => statusProperties(stage, items)),
      ),
    },
    language: {
      type: "string",
      enum: [...LANGUAGES],
      description: "出力の言語。jaは日本語、enは英語。省略するとjaになる。",
    },
    detail: {
      type: "object",
      additionalProperties: false,
      description:
        "prepr専用の追加4項目。空のオブジェクトでも、指定すると計7項目を整理する。省略した項目はunknownになる。",
      properties: statusProperties(DETAIL_STAGE, DETAIL_ITEMS),
    },
  },
};

const DESCRIPTION =
  "ユーザーがこのチェックリストの利用を明示的に依頼したときだけ使う。" +
  "設計、原因調査、レビュー、PR提出前、振り返りの自己申告を整理し、次の確認を1つ示す。" +
  "出力は日本語か英語を選べる。detailは、PR提出前の詳しい確認を求められたときだけ指定する。" +
  "根拠のない項目はunknownにする。テスト、レビュー、承認は行わない。";

function own(object, key) {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

function isClosedObject(value, allowedKeys) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Reflect.ownKeys(value).every((key) => allowedKeys.includes(key));
}

function isStatusObject(value, items) {
  const keys = items.map(({ key }) => key);
  return isClosedObject(value, keys) && Reflect.ownKeys(value).every((key) => STATUSES.includes(value[key]));
}

function isAgentId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

function permittedAgent(config, ctx) {
  if (!isClosedObject(config, ["enabled", "allowedAgentId"])) return null;
  if (own(config, "enabled") !== true) return null;
  if (ctx === null || typeof ctx !== "object") return null;
  const allowed = own(config, "allowedAgentId");
  const agentId = own(ctx, "agentId");
  if (!isAgentId(allowed) || !isAgentId(agentId)) return null;
  return agentId === allowed ? allowed : null;
}

function parseArgs(args) {
  if (!isClosedObject(args, ["stage", "checks", "language", "detail"])) throw new Error(GENERIC_ERROR);

  const stage = own(args, "stage");
  if (typeof stage !== "string" || !Object.hasOwn(STAGES, stage)) throw new Error(GENERIC_ERROR);

  const language = Object.hasOwn(args, "language") ? args.language : DEFAULT_LANGUAGE;
  if (!LANGUAGES.includes(language)) throw new Error(GENERIC_ERROR);

  const checks = Object.hasOwn(args, "checks") ? args.checks : {};
  if (!isStatusObject(checks, STAGES[stage])) throw new Error(GENERIC_ERROR);

  const detail = own(args, "detail");
  if (Object.hasOwn(args, "detail") && (stage !== DETAIL_STAGE || !isStatusObject(detail, DETAIL_ITEMS))) {
    throw new Error(GENERIC_ERROR);
  }
  return { stage, language, checks, detail };
}

function evaluate({ stage, language, checks, detail }) {
  const detailed = detail !== undefined;
  const definitions = detailed ? [...STAGES[stage], ...DETAIL_ITEMS] : STAGES[stage];
  const statuses = { ...checks, ...detail };
  const { notice, recorded } = MESSAGES[language];

  const items = definitions.map((definition) => ({
    key: definition.key,
    status: own(statuses, definition.key) ?? "unknown",
    label: definition[language].label,
  }));
  const gaps = items.filter(({ status }) => status !== "pass").map(({ key }) => key);
  const firstFail = items.find(({ status }) => status === "fail");
  const firstUnknown = items.find(({ status }) => status === "unknown");
  const nextItem = firstFail ?? firstUnknown ?? null;

  if (nextItem === null) {
    return { stage, items, gaps, kind: "recorded", next: null, action: recorded(items.length), notice };
  }
  const kind = nextItem.status === "fail" ? "repair" : "inspect";
  const texts = definitions.find(({ key }) => key === nextItem.key)[language];
  const action = detailed ? texts[kind] : texts.advice;
  return { stage, items, gaps, kind, next: nextItem.key, action, notice };
}

function formatText({ stage, items, next, action, notice }, language) {
  const messages = MESSAGES[language];
  return [
    messages.title(messages.stages[stage]),
    ...items.map(({ key, status, label }, i) => `${i + 1}. [${messages.statuses[status]}] ${label} (${key})`),
    `${messages.next}${next === null ? "" : ` (${next})`}: ${action}`,
    `${messages.limits}: ${notice}`,
  ].join("\n");
}

function createTool(api, ctx) {
  const permitted = permittedAgent(api.pluginConfig, ctx);
  if (permitted === null) return null;

  return {
    name: TOOL_NAME,
    label: "pstack チェックリスト",
    description: DESCRIPTION,
    parameters: PARAMETERS,
    async execute(_callId, args) {
      if (permittedAgent(api.pluginConfig, ctx) !== permitted) throw new Error(GENERIC_ERROR);
      const input = parseArgs(args);
      const details = evaluate(input);
      return { content: [{ type: "text", text: formatText(details, input.language) }], details };
    },
  };
}

export default {
  id: "pstack-openclaw",
  name: "pstack-openclaw",
  description: "開発工程の自己申告を整理する、日英対応の任意チェックリスト。",
  register(api) {
    api.registerTool((ctx) => createTool(api, ctx), {
      name: TOOL_NAME,
      optional: true,
      workspaceAccess: false,
    });
  },
};
