import {
  GENERIC_ERROR,
  createParameters,
  evaluateChecklist,
  formatChecklist,
  isClosedObject,
} from "./core.js";

const TOOL_NAME = "pstack_checklist";
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const DESCRIPTION =
  "ユーザーがこのチェックリストの利用を明示的に依頼したときだけ使う。" +
  "設計、原因調査、レビュー、PR提出前、振り返りの自己申告を整理し、次の確認を1つ示す。" +
  "出力は日本語か英語を選べる。detailは、PR提出前の詳しい確認を求められたときだけ指定する。" +
  "根拠のない項目はunknownにする。テスト、レビュー、承認は行わない。";

function own(object, key) {
  return Object.hasOwn(object, key) ? object[key] : undefined;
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

function createTool(api, ctx) {
  const permitted = permittedAgent(api.pluginConfig, ctx);
  if (permitted === null) return null;

  return {
    name: TOOL_NAME,
    label: "pstack チェックリスト",
    description: DESCRIPTION,
    parameters: createParameters(),
    async execute(_callId, args) {
      if (permittedAgent(api.pluginConfig, ctx) !== permitted) throw new Error(GENERIC_ERROR);
      const details = evaluateChecklist(args);
      return { content: [{ type: "text", text: formatChecklist(args) }], details };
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
