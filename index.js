const TOOL_NAME = "pstack_checklist";
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const STATUSES = ["pass", "fail", "unknown"];
const STATUS_LABELS = { pass: "申告済み", fail: "要対応", unknown: "未確認" };
const GENERIC_ERROR = "pstack_checklist: 入力または利用条件が正しくありません。";
const NOTICE =
  "これは自己申告の整理だけです。テストやレビューは実行しておらず、自動承認や公開可否の判定も行いません。";
const RECORDED_ACTION =
  "3項目とも申告済みとして整理しました。次に進む前に、担当者が根拠の現物を直接確認してください。";

const STAGES = {
  design: [
    {
      key: "goal",
      label: "達成を測れる目標がある",
      advice: "完了を判定できる数値か観察可能な状態を、目標として1文で書いてください。",
    },
    {
      key: "boundary",
      label: "対象範囲と除外範囲が決まっている",
      advice: "今回変えるものと変えないものを、それぞれ箇条書きで分けてください。",
    },
    {
      key: "rollback",
      label: "変更を元に戻せる",
      advice: "元に戻す手順と、戻すと判断する条件を書き出してください。",
    },
  ],
  diagnosis: [
    {
      key: "reproduce",
      label: "最小の手順で再現できる",
      advice: "不要な条件を削り、問題が起きる最短の手順と入力を記録してください。",
    },
    {
      key: "isolate",
      label: "変数を1つに絞って比べている",
      advice: "他の条件を固定し、1か所だけ変えて結果の差を比べてください。",
    },
    {
      key: "counterexample",
      label: "仮説を否定しうる例を調べた",
      advice: "仮説が誤りなら起きるはずの事例を1つ決め、実際に確かめてください。",
    },
  ],
  review: [
    {
      key: "independence",
      label: "作成者とは別の読み手がいる",
      advice: "作成に関わっていない人に、結論を伝えずに読んでもらってください。",
    },
    {
      key: "risk",
      label: "見落としたリスクを探した",
      advice: "失敗時の影響が大きい箇所を挙げ、まだ検討していない条件を探してください。",
    },
    {
      key: "evidence",
      label: "主張に反する証拠を確認した",
      advice: "主張と矛盾するログ、実例、測定値を探し、見つけた内容を併記してください。",
    },
  ],
  prepr: [
    {
      key: "tests",
      label: "対象リビジョンでテストした",
      advice: "提出するリビジョンを特定し、そのリビジョンでテストを実行して結果を残してください。",
    },
    {
      key: "review",
      label: "独立したレビューを受けた",
      advice: "作成者以外の人に差分のレビューを依頼し、指摘への対応を記録してください。",
    },
    {
      key: "permission",
      label: "明示的な許可を得た",
      advice: "権限を持つ人に対象と操作を示し、明示的な許可を得てください。この応答は許可の代わりになりません。",
    },
  ],
  retro: [
    {
      key: "outcome",
      label: "実際に観測した差を記録した",
      advice: "予定と実績を並べ、観測できた差だけを記録してください。",
    },
    {
      key: "cause",
      label: "原因と推測を区別した",
      advice: "証拠のある原因と推測を別の欄に分け、推測には確認方法を添えてください。",
    },
    {
      key: "prevention",
      label: "再発を防ぐ確認方法がある",
      advice: "同じ問題を早く見つける確認を1つ決め、担当と実施時期を書いてください。",
    },
  ],
};

const STAGE_LABELS = {
  design: "設計",
  diagnosis: "原因調査",
  review: "レビュー",
  prepr: "PR提出前",
  retro: "振り返り",
};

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
      properties: Object.fromEntries(
        Object.entries(STAGES).flatMap(([stage, items]) =>
          items.map(({ key, label }) => [
            key,
            { type: "string", enum: [...STATUSES], description: `${stage}専用: ${label}` },
          ]),
        ),
      ),
    },
  },
};

const DESCRIPTION =
  "ユーザーがこのチェックリストの利用を明示的に依頼したときだけ使う。" +
  "設計、原因調査、レビュー、PR提出前、振り返りの自己申告を整理し、次の確認を1つ示す。" +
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
  if (!isClosedObject(args, ["stage", "checks"])) throw new Error(GENERIC_ERROR);
  const stage = own(args, "stage");
  if (typeof stage !== "string" || !Object.hasOwn(STAGES, stage)) throw new Error(GENERIC_ERROR);
  if (!Object.hasOwn(args, "checks")) return { stage, checks: {} };

  const { checks } = args;
  const keys = STAGES[stage].map(({ key }) => key);
  if (!isClosedObject(checks, keys)) throw new Error(GENERIC_ERROR);
  if (!Reflect.ownKeys(checks).every((key) => STATUSES.includes(checks[key]))) {
    throw new Error(GENERIC_ERROR);
  }
  return { stage, checks };
}

function evaluate(stage, checks) {
  const items = STAGES[stage].map(({ key, label }) => ({
    key,
    status: own(checks, key) ?? "unknown",
    label,
  }));
  const gaps = items.filter(({ status }) => status !== "pass").map(({ key }) => key);
  const firstFail = items.find(({ status }) => status === "fail");
  const firstUnknown = items.find(({ status }) => status === "unknown");
  const nextItem = firstFail ?? firstUnknown ?? null;

  if (nextItem === null) {
    return { stage, items, gaps, kind: "recorded", next: null, action: RECORDED_ACTION, notice: NOTICE };
  }
  const kind = nextItem.status === "fail" ? "repair" : "inspect";
  const { advice } = STAGES[stage].find(({ key }) => key === nextItem.key);
  return { stage, items, gaps, kind, next: nextItem.key, action: advice, notice: NOTICE };
}

function formatText({ stage, items, next, action, notice }) {
  return [
    `${STAGE_LABELS[stage]}チェックリスト(自己申告)`,
    ...items.map(({ key, status, label }, i) => `${i + 1}. [${STATUS_LABELS[status]}] ${label} (${key})`),
    `次の対応${next === null ? "" : ` (${next})`}: ${action}`,
    `制約: ${notice}`,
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
      const { stage, checks } = parseArgs(args);
      const details = evaluate(stage, checks);
      return { content: [{ type: "text", text: formatText(details) }], details };
    },
  };
}

export default {
  id: "pstack-openclaw",
  name: "pstack-openclaw",
  description: "開発工程の自己申告を整理する、日本語の任意チェックリスト。",
  register(api) {
    api.registerTool((ctx) => createTool(api, ctx), {
      name: TOOL_NAME,
      optional: true,
      workspaceAccess: false,
    });
  },
};
