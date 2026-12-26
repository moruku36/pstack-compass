import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import plugin from "pstack-openclaw";
import { createParameters, evaluateChecklist, formatChecklist } from "pstack-openclaw/core";

const GENERIC = "pstack_checklist: 入力または利用条件が正しくありません。";
const SUMMARY = "開発工程の自己申告を整理する、日英対応の任意チェックリスト。";
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;
const STATUSES = ["pass", "fail", "unknown"];
const STAGE_KEYS = {
  design: ["goal", "boundary", "rollback"],
  diagnosis: ["reproduce", "isolate", "counterexample"],
  review: ["independence", "risk", "evidence"],
  prepr: ["tests", "review", "permission"],
  retro: ["outcome", "cause", "prevention"],
};
const DETAIL_KEYS = ["revision", "proof", "match", "negative"];
const WORDS = {
  ja: {
    titles: {
      design: "設計チェックリスト(自己申告)",
      diagnosis: "原因調査チェックリスト(自己申告)",
      review: "レビューチェックリスト(自己申告)",
      prepr: "PR提出前チェックリスト(自己申告)",
      retro: "振り返りチェックリスト(自己申告)",
    },
    statuses: { pass: "申告済み", fail: "要対応", unknown: "未確認" },
    next: "次の対応",
    limits: "制約",
    notice:
      "これは自己申告の整理だけです。テストやレビューは実行しておらず、自動承認や公開可否の判定も行いません。",
    recorded: {
      3: "3項目とも申告済みとして整理しました。次に進む前に、担当者が根拠の現物を直接確認してください。",
      7: "7項目とも申告済みとして整理しました。次に進む前に、担当者が根拠の現物を直接確認してください。",
    },
  },
  en: {
    titles: {
      design: "Design checklist (self-reported)",
      diagnosis: "Diagnosis checklist (self-reported)",
      review: "Review checklist (self-reported)",
      prepr: "Pre-PR checklist (self-reported)",
      retro: "Retrospective checklist (self-reported)",
    },
    statuses: { pass: "Reported done", fail: "Needs action", unknown: "Not confirmed" },
    next: "Next step",
    limits: "Limits",
    notice:
      "This only organizes self-reports. It did not run any tests or reviews, and it does not approve anything or decide whether to release.",
    recorded: {
      3: "All 3 items are reported as done. Before moving on, a responsible person must check the actual evidence directly.",
      7: "All 7 items are reported as done. Before moving on, a responsible person must check the actual evidence directly.",
    },
  },
};

const enabledConfig = () => ({ enabled: true, allowedAgentId: "agent-a" });

function register(pluginConfig) {
  const calls = [];
  const api = { pluginConfig, registerTool: (...args) => calls.push(args) };
  plugin.register(api);
  assert.equal(calls.length, 1);
  const [factory, options] = calls[0];
  return { api, factory, options };
}

function enabledTool() {
  return register(enabledConfig()).factory({ agentId: "agent-a" });
}

function isGeneric(error) {
  assert.equal(Object.getPrototypeOf(error), Error.prototype);
  assert.equal(error.message, GENERIC);
  assert.equal(Object.hasOwn(error, "cause"), false);
  return true;
}

function combinations(length) {
  if (length === 0) return [[]];
  return combinations(length - 1).flatMap((head) => STATUSES.map((status) => [...head, status]));
}

function report(keys, statuses, keep = () => true) {
  const entries = keys.map((key, i) => [key, statuses[i]]);
  return Object.freeze(Object.fromEntries(entries.filter(([, status]) => keep(status))));
}

function expectedDecision(keys, statuses) {
  const gaps = keys.filter((_, i) => statuses[i] !== "pass");
  const failed = statuses.indexOf("fail");
  if (failed !== -1) return { gaps, kind: "repair", next: keys[failed] };
  const unknown = statuses.indexOf("unknown");
  if (unknown !== -1) return { gaps, kind: "inspect", next: keys[unknown] };
  return { gaps, kind: "recorded", next: null };
}

function expectedText({ stage, items, next, action }, language) {
  const words = WORDS[language];
  const lines = [words.titles[stage]];
  items.forEach(({ key, status, label }, i) => {
    lines.push(`${i + 1}. [${words.statuses[status]}] ${label} (${key})`);
  });
  lines.push(next === null ? `${words.next}: ${action}` : `${words.next} (${next}): ${action}`);
  lines.push(`${words.limits}: ${words.notice}`);
  return lines.join("\n");
}

async function verifyCase(tool, stage, statuses, language) {
  const detailed = statuses.length === 7;
  const keys = detailed ? [...STAGE_KEYS[stage], ...DETAIL_KEYS] : STAGE_KEYS[stage];
  const args = { stage, language, checks: report(STAGE_KEYS[stage], statuses) };
  if (detailed) args.detail = report(DETAIL_KEYS, statuses.slice(3));
  Object.freeze(args);

  const details = evaluateChecklist(args);
  assert.deepEqual(Object.keys(details), ["stage", "items", "gaps", "kind", "next", "action", "notice"]);
  const { items, action, ...rest } = details;
  assert.deepEqual(rest, { stage, ...expectedDecision(keys, statuses), notice: WORDS[language].notice });
  assert.deepEqual(
    items.map(({ label, ...item }) => item),
    keys.map((key, i) => ({ key, status: statuses[i] })),
  );
  for (const text of [action, ...items.map(({ label }) => label)]) {
    assert.equal(typeof text, "string");
    assert.notEqual(text, "");
    assert.equal(JAPANESE.test(text), language === "ja");
  }
  if (details.kind === "recorded") assert.equal(action, WORDS[language].recorded[keys.length]);

  const known = (status) => status !== "unknown";
  const omitted = { stage, checks: report(STAGE_KEYS[stage], statuses, known) };
  if (language !== "ja") omitted.language = language;
  if (detailed) omitted.detail = report(DETAIL_KEYS, statuses.slice(3), known);
  assert.deepEqual(evaluateChecklist(omitted), details);

  const text = expectedText(details, language);
  assert.equal(formatChecklist(args), text);
  assert.deepEqual(await tool.execute("call", args), { content: [{ type: "text", text }], details });
  return details;
}

test("every ordinary report matches independent expectations in core and adapter", async () => {
  const tool = enabledTool();
  let count = 0;
  for (const stage of Object.keys(STAGE_KEYS)) {
    for (const language of ["ja", "en"]) {
      for (const statuses of combinations(3)) {
        await verifyCase(tool, stage, statuses, language);
        count += 1;
      }
    }
  }
  assert.equal(count, 270);
});

test("every detailed report matches and has distinct repair and inspect actions", async () => {
  const tool = enabledTool();
  const actions = new Map();
  let count = 0;
  for (const language of ["ja", "en"]) {
    for (const statuses of combinations(7)) {
      const { kind, next, action } = await verifyCase(tool, "prepr", statuses, language);
      const id = `${language}/${kind}/${next}`;
      if (actions.has(id)) assert.equal(action, actions.get(id));
      actions.set(id, action);
      count += 1;
    }
  }
  assert.equal(count, 4374);
  assert.equal(actions.size, 30);
  assert.equal(new Set(actions.values()).size, 30);
});

test("fixed localized details are preserved", () => {
  assert.deepEqual(
    evaluateChecklist({ stage: "design", checks: { goal: "unknown", boundary: "pass", rollback: "fail" } }),
    {
      stage: "design",
      items: [
        { key: "goal", status: "unknown", label: "達成を測れる目標がある" },
        { key: "boundary", status: "pass", label: "対象範囲と除外範囲が決まっている" },
        { key: "rollback", status: "fail", label: "変更を元に戻せる" },
      ],
      gaps: ["goal", "rollback"],
      kind: "repair",
      next: "rollback",
      action: "元に戻す手順と、戻すと判断する条件を書き出してください。",
      notice: WORDS.ja.notice,
    },
  );
  assert.deepEqual(
    evaluateChecklist({
      stage: "prepr",
      language: "en",
      checks: { tests: "pass", review: "pass", permission: "pass" },
      detail: { proof: "unknown", match: "fail" },
    }),
    {
      stage: "prepr",
      items: [
        { key: "tests", status: "pass", label: "The target revision was tested" },
        { key: "review", status: "pass", label: "An independent review was done" },
        { key: "permission", status: "pass", label: "Explicit permission was given" },
        {
          key: "revision",
          status: "unknown",
          label: "The submitted revision and diff match the verified version",
        },
        {
          key: "proof",
          status: "unknown",
          label: "Lean checked the intended theorems and their axioms were audited",
        },
        {
          key: "match",
          status: "fail",
          label: "The implementation and model agree with fixed expectations on the same cases",
        },
        { key: "negative", status: "unknown", label: "An intentional mistake was detected" },
      ],
      gaps: ["revision", "proof", "match", "negative"],
      kind: "repair",
      next: "match",
      action:
        "Find the cases that differ and fix the implementation or model. Do not change the expectations just to fit the results.",
      notice: WORDS.en.notice,
    },
  );

  const action = (extra) => evaluateChecklist({ stage: "prepr", language: "en", ...extra }).action;
  assert.equal(
    action({ checks: { tests: "fail" } }),
    "Identify the revision you will submit, run the tests on that revision, and keep the results.",
  );
  assert.equal(
    action({ checks: { tests: "fail" }, detail: {} }),
    "Fix the problem found in testing, rerun the tests on the revision you will submit, and keep the results.",
  );
  assert.equal(
    action({ detail: {} }),
    "Look for test results from the revision you will submit. If there are none, run the tests and keep the results.",
  );
});

test("null prototype objects are accepted", () => {
  const bare = (value) => Object.assign(Object.create(null), value);
  assert.deepEqual(
    evaluateChecklist(
      bare({ stage: "prepr", checks: bare({ tests: "pass" }), detail: bare({ proof: "fail" }) }),
    ),
    evaluateChecklist({ stage: "prepr", checks: { tests: "pass" }, detail: { proof: "fail" } }),
  );
});

test("results and schemas are fresh and the core is standalone", async () => {
  const args = { stage: "prepr", detail: {} };
  const original = structuredClone(evaluateChecklist(args));
  const changed = evaluateChecklist(args);
  changed.items[0].label = "changed";
  changed.items.pop();
  changed.gaps.length = 0;
  assert.deepEqual(evaluateChecklist(args), original);
  assert.deepEqual(args, { stage: "prepr", detail: {} });

  const schema = structuredClone(createParameters());
  const changedSchema = createParameters();
  changedSchema.required.length = 0;
  changedSchema.properties.stage.enum.length = 0;
  changedSchema.properties.language.enum.push("fr");
  changedSchema.properties.checks.properties.goal.enum.push("other");
  delete changedSchema.properties.detail;
  assert.deepEqual(createParameters(), schema);
  assert.throws(() => evaluateChecklist({ stage: "design", language: "fr" }), isGeneric);
  assert.throws(() => evaluateChecklist({ stage: "design", checks: { goal: "other" } }), isGeneric);

  const source = await readFile(new URL("./core.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\b(import|require|process|globalThis|fetch)\b/);
});

test("invalid input gets only the generic error from core and adapter", async () => {
  const secret = "private-payload";
  const inherited = (value) => Object.assign(Object.create({}), value);
  const cases = [
    undefined,
    null,
    secret,
    1,
    [],
    {},
    () => ({ stage: "design" }),
    Object.create({ stage: "design" }),
    inherited({ stage: "design" }),
    { stage: undefined },
    { stage: null },
    { stage: secret },
    { stage: "toString" },
    { stage: "__proto__" },
    { stage: ["design"] },
    { stage: "design", agentId: "agent-a" },
    { stage: "design", [secret]: secret },
    { stage: "design", [Symbol(secret)]: secret },
    Object.defineProperty({ stage: "design" }, "hidden", { value: secret }),
    ...[undefined, null, "", "fr", "EN", ["en"]].map((language) => ({ stage: "design", language })),
    ...[
      undefined,
      null,
      [],
      secret,
      inherited({ goal: "pass" }),
      { tests: "pass" },
      { revision: "pass" },
      { [Symbol(secret)]: "pass" },
      { goal: undefined },
      { goal: null },
      { goal: true },
      { goal: "PASS" },
      { goal: secret },
    ].map((checks) => ({ stage: "design", checks })),
    { stage: "prepr", checks: { revision: "pass" } },
    ...[
      undefined,
      null,
      [],
      secret,
      inherited({ proof: "pass" }),
      { tests: "pass" },
      { [Symbol(secret)]: "pass" },
      { proof: undefined },
      { proof: null },
      { proof: true },
      { proof: secret },
    ].map((detail) => ({ stage: "prepr", detail })),
    ...["design", "diagnosis", "review", "retro"].flatMap((stage) => [
      { stage, detail: {} },
      { stage, detail: undefined },
    ]),
  ];
  const tool = enabledTool();
  for (const args of cases) {
    assert.throws(() => evaluateChecklist(args), isGeneric);
    assert.throws(() => formatChecklist(args), isGeneric);
    await assert.rejects(tool.execute("call", args), isGeneric);
  }
});

test("the plugin registers one optional tool with the original contract", () => {
  assert.deepEqual(Object.keys(plugin), ["id", "name", "description", "register"]);
  assert.equal(plugin.id, "pstack-openclaw");
  assert.equal(plugin.name, "pstack-openclaw");
  assert.equal(plugin.description, SUMMARY);

  const { factory, options } = register(enabledConfig());
  assert.deepEqual(options, { name: "pstack_checklist", optional: true, workspaceAccess: false });
  const { execute, parameters, ...tool } = factory({ agentId: "agent-a" });
  assert.equal(typeof execute, "function");
  assert.deepEqual(tool, {
    name: "pstack_checklist",
    label: "pstack チェックリスト",
    description:
      "ユーザーがこのチェックリストの利用を明示的に依頼したときだけ使う。設計、原因調査、レビュー、PR提出前、振り返りの自己申告を整理し、次の確認を1つ示す。出力は日本語か英語を選べる。detailは、PR提出前の詳しい確認を求められたときだけ指定する。根拠のない項目はunknownにする。テスト、レビュー、承認は行わない。",
  });

  const statusSchemas = (stage, items) =>
    Object.fromEntries(
      items.map(({ key, label }) => [
        key,
        { type: "string", enum: STATUSES, description: `${stage}専用: ${label}` },
      ]),
    );
  const stages = Object.keys(STAGE_KEYS);
  const expected = {
    type: "object",
    additionalProperties: false,
    required: ["stage"],
    properties: {
      stage: { type: "string", enum: stages, description: "確認する工程。" },
      checks: {
        type: "object",
        additionalProperties: false,
        description: "選んだ工程の項目だけを指定する。省略した項目はunknownになる。",
        properties: Object.assign(
          {},
          ...stages.map((stage) => statusSchemas(stage, evaluateChecklist({ stage }).items)),
        ),
      },
      language: {
        type: "string",
        enum: ["ja", "en"],
        description: "出力の言語。jaは日本語、enは英語。省略するとjaになる。",
      },
      detail: {
        type: "object",
        additionalProperties: false,
        description:
          "prepr専用の追加4項目。空のオブジェクトでも、指定すると計7項目を整理する。省略した項目はunknownになる。",
        properties: statusSchemas("prepr", evaluateChecklist({ stage: "prepr", detail: {} }).items.slice(3)),
      },
    },
  };
  assert.deepEqual(parameters, expected);
  assert.deepEqual(createParameters(), expected);
});

test("the factory requires a closed enabled config and the exact agent", () => {
  const ctx = { agentId: "agent-a" };
  const deniedConfigs = [
    undefined,
    null,
    [],
    {},
    { enabled: true },
    { allowedAgentId: "agent-a" },
    { ...enabledConfig(), enabled: false },
    { ...enabledConfig(), enabled: "true" },
    { ...enabledConfig(), enabled: 1 },
    { ...enabledConfig(), extra: true },
    { ...enabledConfig(), [Symbol("extra")]: true },
    Object.create(enabledConfig()),
    Object.assign(Object.create({}), enabledConfig()),
  ];
  for (const config of deniedConfigs) assert.equal(register(config).factory(ctx), null);

  const { factory } = register(enabledConfig());
  const deniedContexts = [
    undefined,
    null,
    "agent-a",
    {},
    { agentId: undefined },
    { agentId: "agent-b" },
    { agentId: "AGENT-A" },
    { agentId: "agent-a " },
    { agentId: ["agent-a"] },
    Object.create(ctx),
  ];
  for (const denied of deniedContexts) assert.equal(factory(denied), null);

  for (const id of ["", "-a", "Agent", "a b", "a\n", "a".repeat(65), 1, null]) {
    assert.equal(register({ enabled: true, allowedAgentId: id }).factory({ agentId: id }), null);
  }
  const longest = "a".repeat(64);
  assert.notEqual(
    register({ enabled: true, allowedAgentId: longest }).factory({ agentId: longest }),
    null,
  );
});

test("execute rechecks the bound agent and the current config", async () => {
  const changes = [
    ({ ctx }) => { ctx.agentId = "agent-b"; },
    ({ ctx }) => { delete ctx.agentId; },
    ({ api }) => { api.pluginConfig.enabled = false; },
    ({ api }) => { api.pluginConfig.allowedAgentId = "agent-b"; },
    ({ api }) => { api.pluginConfig.extra = true; },
    ({ api }) => { api.pluginConfig = undefined; },
    ({ api, ctx }) => {
      api.pluginConfig = { enabled: true, allowedAgentId: "agent-b" };
      ctx.agentId = "agent-b";
    },
  ];
  for (const change of changes) {
    const { api, factory } = register(enabledConfig());
    const ctx = { agentId: "agent-a" };
    const tool = factory(ctx);
    const args = { stage: "design" };
    assert.deepEqual((await tool.execute("call", args)).details, evaluateChecklist(args));
    change({ api, ctx });
    await assert.rejects(tool.execute("call", args), isGeneric);
  }
});

test("metadata is complete and changes only the v0.3 fields", async () => {
  const readJson = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url), "utf8"));
  assert.deepEqual(await readJson("./package.json"), {
    name: "pstack-openclaw",
    version: "0.3.0",
    private: true,
    description: SUMMARY,
    type: "module",
    exports: { ".": "./index.js", "./core": "./core.js" },
    files: ["index.js", "core.js", "openclaw.plugin.json", "README.md", "README.ja.md"],
    scripts: { test: "node --test test.js" },
    engines: { node: ">=24" },
    peerDependencies: { openclaw: "2026.12.21" },
    peerDependenciesMeta: { openclaw: { optional: true } },
    openclaw: { extensions: ["./index.js"] },
  });
  assert.deepEqual(await readJson("./openclaw.plugin.json"), {
    id: "pstack-openclaw",
    name: "pstack-openclaw",
    description: SUMMARY,
    version: "0.3.0",
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        enabled: {
          type: "boolean",
          description: "trueのときだけツールを提供します。未設定なら提供しません。",
        },
        allowedAgentId: {
          type: "string",
          minLength: 1,
          maxLength: 64,
          pattern: "^[a-z0-9][a-z0-9_-]{0,63}$",
          description: "利用を許可するエージェントID。未設定なら提供しません。",
        },
      },
    },
    contracts: { tools: ["pstack_checklist"] },
    toolMetadata: { pstack_checklist: { optional: true } },
  });
});
