import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import plugin from "./index.js";

const GENERIC_ERROR = "pstack_checklist: 入力または利用条件が正しくありません。";
const STATUSES = ["pass", "fail", "unknown"];
const LANGUAGES = ["ja", "en"];
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

const STAGE_KEYS = {
  design: ["goal", "boundary", "rollback"],
  diagnosis: ["reproduce", "isolate", "counterexample"],
  review: ["independence", "risk", "evidence"],
  prepr: ["tests", "review", "permission"],
  retro: ["outcome", "cause", "prevention"],
};
const DETAIL_KEYS = ["revision", "proof", "match", "negative"];
const ALL_PREPR_KEYS = [...STAGE_KEYS.prepr, ...DETAIL_KEYS];

function register(pluginConfig) {
  const registrations = [];
  const api = {
    pluginConfig,
    registerTool(factory, options) {
      registrations.push({ factory, options });
    },
  };
  plugin.register(api);
  assert.equal(registrations.length, 1);
  return { api, ...registrations[0] };
}

function validConfig() {
  return { enabled: true, allowedAgentId: "agent-a" };
}

function createTool() {
  const tool = register(validConfig()).factory({ agentId: "agent-a" });
  assert.notEqual(tool, null);
  return tool;
}

function run(args) {
  return createTool().execute("call", args);
}

function assertInvalid(promise, message) {
  return assert.rejects(promise, { name: "Error", message: GENERIC_ERROR }, message);
}

async function readJson(name) {
  return JSON.parse(await readFile(new URL(name, import.meta.url), "utf8"));
}

test("0.2.0 metadata matches the runtime", async () => {
  const packageJson = await readJson("./package.json");
  const manifest = await readJson("./openclaw.plugin.json");

  assert.equal(plugin.description, "開発工程の自己申告を整理する、日英対応の任意チェックリスト。");
  assert.equal(manifest.id, plugin.id);
  for (const metadata of [packageJson, manifest]) {
    assert.equal(metadata.version, "0.2.0");
    assert.equal(metadata.description, plugin.description);
  }

  const { factory, options } = register(validConfig());
  const tool = factory({ agentId: "agent-a" });
  assert.deepEqual(options, { name: "pstack_checklist", optional: true, workspaceAccess: false });
  assert.equal(tool.name, options.name);
  assert.ok(tool.description.includes("明示的に依頼したときだけ"));
});

test("schema adds closed language and detail fields", () => {
  const { parameters } = createTool();
  const { checks, language, detail } = parameters.properties;

  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, ["stage"]);
  assert.deepEqual(Object.keys(parameters.properties), ["stage", "checks", "language", "detail"]);
  assert.deepEqual(Object.keys(checks.properties), Object.values(STAGE_KEYS).flat());

  assert.equal(language.type, "string");
  assert.deepEqual(language.enum, LANGUAGES);

  assert.equal(detail.type, "object");
  assert.equal(detail.additionalProperties, false);
  assert.equal(Object.hasOwn(detail, "required"), false);
  assert.deepEqual(Object.keys(detail.properties), DETAIL_KEYS);
  for (const property of Object.values(detail.properties)) {
    assert.equal(property.type, "string");
    assert.deepEqual(property.enum, STATUSES);
  }
});

test("access stays closed unless the configured agent matches", () => {
  const deniedConfigs = [
    undefined,
    null,
    {},
    { enabled: true },
    { enabled: false, allowedAgentId: "agent-a" },
    { enabled: "true", allowedAgentId: "agent-a" },
    { enabled: true, allowedAgentId: ["agent-a"] },
    { enabled: true, allowedAgentId: "agent-b" },
    { enabled: true, allowedAgentId: "agent-a", extra: true },
  ];
  for (const config of deniedConfigs) {
    assert.equal(register(config).factory({ agentId: "agent-a" }), null);
  }

  const deniedContexts = [
    undefined,
    null,
    {},
    { agentId: "agent-b" },
    { agentId: "Agent-a" },
    Object.create({ agentId: "agent-a" }),
  ];
  for (const ctx of deniedContexts) {
    assert.equal(register(validConfig()).factory(ctx), null);
  }

  const longest = "a".repeat(64);
  const tooLong = "a".repeat(65);
  assert.notEqual(register({ enabled: true, allowedAgentId: longest }).factory({ agentId: longest }), null);
  assert.equal(register({ enabled: true, allowedAgentId: tooLong }).factory({ agentId: tooLong }), null);
});

test("access is checked again on every call", async () => {
  const args = { stage: "prepr", language: "en", detail: {} };

  const disabled = register(validConfig());
  const disabledTool = disabled.factory({ agentId: "agent-a" });
  await disabledTool.execute("before", args);
  disabled.api.pluginConfig = { enabled: false, allowedAgentId: "agent-a" };
  await assertInvalid(disabledTool.execute("after", args));

  const ctx = { agentId: "agent-a" };
  const changedTool = register(validConfig()).factory(ctx);
  ctx.agentId = "agent-b";
  await assertInvalid(changedTool.execute("after", args));
});

test("all detailed combinations select the right item in both languages", async () => {
  const tool = createTool();
  const total = STATUSES.length ** ALL_PREPR_KEYS.length;
  assert.equal(total, 2187);

  for (const language of LANGUAGES) {
    const selectionByAction = new Map();

    for (let combination = 0; combination < total; combination += 1) {
      const items = [];
      const gaps = [];
      let failed = null;
      let unconfirmed = null;
      let rest = combination;
      for (const key of ALL_PREPR_KEYS) {
        const status = STATUSES[rest % STATUSES.length];
        rest = Math.floor(rest / STATUSES.length);
        items.push([key, status]);
        if (status !== "pass") gaps.push(key);
        if (status === "fail" && failed === null) failed = key;
        if (status === "unknown" && unconfirmed === null) unconfirmed = key;
      }
      let kind = "recorded";
      if (failed !== null) kind = "repair";
      else if (unconfirmed !== null) kind = "inspect";
      const next = failed ?? unconfirmed;

      const { content, details } = await tool.execute("call", {
        stage: "prepr",
        language,
        checks: Object.fromEntries(items.slice(0, 3)),
        detail: Object.fromEntries(items.slice(3)),
      });

      assert.deepEqual(Object.keys(details), ["stage", "items", "gaps", "kind", "next", "action", "notice"]);
      assert.equal(details.stage, "prepr");
      assert.deepEqual(details.items.map(({ key, status }) => [key, status]), items);
      assert.deepEqual(details.gaps, gaps);
      assert.equal(details.kind, kind);
      assert.equal(details.next, next);
      assert.equal(JAPANESE.test(content[0].text), language === "ja");

      const selection = `${kind}:${next}`;
      assert.equal(selectionByAction.get(details.action) ?? selection, selection);
      selectionByAction.set(details.action, selection);
    }

    // Seven repairs, seven inspections and one recorded action, all worded differently.
    assert.equal(selectionByAction.size, 15);
    assert.equal(new Set(selectionByAction.values()).size, 15);
  }
});

test("an empty detail object opts in and missing items are unknown", async () => {
  const { details } = await run({ stage: "prepr", detail: {} });
  assert.deepEqual(
    details.items.map(({ key, status }) => [key, status]),
    ALL_PREPR_KEYS.map((key) => [key, "unknown"]),
  );
  assert.deepEqual(details.gaps, ALL_PREPR_KEYS);
  assert.equal(details.next, "tests");

  const nullPrototype = Object.assign(Object.create(null), { proof: "fail" });
  const accepted = await run({ stage: "prepr", detail: nullPrototype });
  assert.equal(accepted.details.next, "proof");
  assert.equal(accepted.details.kind, "repair");
});

test("Japanese is the default and keeps the previous wording", async () => {
  const args = { stage: "prepr", checks: { tests: "pass", review: "fail" } };
  const result = await run(args);
  assert.deepEqual(result, await run({ ...args, language: "ja" }));
  assert.equal(
    result.content[0].text,
    [
      "PR提出前チェックリスト(自己申告)",
      "1. [申告済み] 対象リビジョンでテストした (tests)",
      "2. [要対応] 独立したレビューを受けた (review)",
      "3. [未確認] 明示的な許可を得た (permission)",
      "次の対応 (review): 作成者以外の人に差分のレビューを依頼し、指摘への対応を記録してください。",
      "制約: これは自己申告の整理だけです。テストやレビューは実行しておらず、自動承認や公開可否の判定も行いません。",
    ].join("\n"),
  );
});

test("English output is complete and readable", async () => {
  const { content } = await run({
    stage: "design",
    language: "en",
    checks: { goal: "pass", rollback: "fail" },
  });
  assert.deepEqual(content, [
    {
      type: "text",
      text: [
        "Design checklist (self-reported)",
        "1. [Reported done] The goal is measurable (goal)",
        "2. [Not confirmed] What is in and out of scope is decided (boundary)",
        "3. [Needs action] The change can be undone (rollback)",
        "Next step (rollback): Write down the steps to undo the change and the conditions for deciding to do so.",
        "Limits: This only organizes self-reports. It did not run any tests or reviews, and it does not approve anything or decide whether to release.",
      ].join("\n"),
    },
  ]);
});

test("language changes wording but not decisions in every stage", async () => {
  for (const [stage, keys] of Object.entries(STAGE_KEYS)) {
    const checks = { [keys[0]]: "pass", [keys[2]]: "fail" };
    const japanese = await run({ stage, checks, language: "ja" });
    const english = await run({ stage, checks, language: "en" });

    assert.equal(JAPANESE.test(JSON.stringify(english)), false);
    for (const { details } of [japanese, english]) {
      assert.equal(details.stage, stage);
      assert.deepEqual(
        details.items.map(({ key, status }) => [key, status]),
        [[keys[0], "pass"], [keys[1], "unknown"], [keys[2], "fail"]],
      );
      assert.deepEqual(details.gaps, [keys[1], keys[2]]);
      assert.equal(details.kind, "repair");
      assert.equal(details.next, keys[2]);
    }
    japanese.details.items.forEach(({ label }, i) => {
      assert.match(label, JAPANESE);
      assert.notEqual(label, english.details.items[i].label);
    });
    assert.match(japanese.details.action, JAPANESE);
    assert.match(japanese.details.notice, JAPANESE);
  }
});

test("detailed actions distinguish repair, inspection and recorded reports", async () => {
  const checks = { tests: "pass", review: "pass", permission: "pass" };
  const passed = { revision: "pass", proof: "pass", match: "pass", negative: "pass" };
  const examples = [
    ["ja", "pass", "7項目とも申告済みとして整理しました。次に進む前に、担当者が根拠の現物を直接確認してください。"],
    ["ja", "fail", "提出する版と検証した版の違いをなくし、一致した版で検証をやり直してください。"],
    ["ja", "unknown", "提出するコミットIDと差分を、検証時の記録と照合してください。"],
    ["en", "pass", "All 7 items are reported as done. Before moving on, a responsible person must check the actual evidence directly."],
    ["en", "fail", "Remove the mismatch between the submitted and verified versions, then verify the matching version again."],
    ["en", "unknown", "Compare the commit ID and diff you will submit with the verification record."],
  ];
  for (const [language, revision, action] of examples) {
    const { content, details } = await run({
      stage: "prepr",
      language,
      checks,
      detail: { ...passed, revision },
    });
    assert.equal(details.action, action);
    assert.ok(content[0].text.includes(action));
  }
});

test("invalid language, detail and extra fields are rejected", async () => {
  const withPrototype = (fields) => Object.assign(Object.create({ inherited: true }), fields);
  const invalid = [
    ["undefined arguments", undefined],
    ["null arguments", null],
    ["array arguments", []],
    ["missing stage", { language: "en", detail: {} }],
    ["foreign argument prototype", withPrototype({ stage: "prepr" })],
    ["agentId in arguments", { stage: "prepr", agentId: "agent-a" }],
    ["mode in arguments", { stage: "prepr", mode: "detail" }],
    ["symbol in arguments", { stage: "prepr", [Symbol("extra")]: true }],
    ...[undefined, null, "", "fr", "EN", "en ", true, ["en"], {}].map((language) => [
      `language ${JSON.stringify(language)}`,
      { stage: "prepr", language },
    ]),
    ...[undefined, null, true, "pass", [], ["pass"]].map((detail) => [
      `detail ${JSON.stringify(detail)}`,
      { stage: "prepr", detail },
    ]),
    ...["design", "diagnosis", "review", "retro"].map((stage) => [
      `detail in ${stage}`,
      { stage, detail: {} },
    ]),
    ...[undefined, null, true, "PASS", "", ["pass"]].map((proof) => [
      `proof ${JSON.stringify(proof)}`,
      { stage: "prepr", detail: { proof } },
    ]),
    ["foreign detail prototype", { stage: "prepr", detail: withPrototype({ proof: "pass" }) }],
    ["base key in detail", { stage: "prepr", detail: { tests: "pass" } }],
    ["extra key in detail", { stage: "prepr", detail: { extra: "pass" } }],
    ["symbol in detail", { stage: "prepr", detail: { [Symbol("extra")]: "pass" } }],
    ["detail key in checks", { stage: "prepr", checks: { revision: "pass" } }],
    ["detail key in checks with detail", { stage: "prepr", checks: { proof: "pass" }, detail: {} }],
    ["undefined checks", { stage: "prepr", checks: undefined, detail: {} }],
    ["null checks", { stage: "prepr", checks: null, detail: {} }],
  ];
  for (const [name, args] of invalid) {
    await assertInvalid(run(args), name);
  }
});
