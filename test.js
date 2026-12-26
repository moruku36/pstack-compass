import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import plugin from "./index.js";

const KEYS = {
  design: ["goal", "boundary", "rollback"],
  diagnosis: ["reproduce", "isolate", "counterexample"],
  review: ["independence", "risk", "evidence"],
  prepr: ["tests", "review", "permission"],
  retro: ["outcome", "cause", "prevention"],
};
const STATUS = { p: "pass", f: "fail", u: "unknown" };
const KIND = { R: "repair", I: "inspect", D: "recorded" };
const GENERIC_ERROR = "pstack_checklist: 入力または利用条件が正しくありません。";

// Hand-written oracle: kind, 1-based next (0 = none), then gap positions.
const ORACLE = {
  ppp: "D0:", ppf: "R3:3", ppu: "I3:3",
  pfp: "R2:2", pff: "R2:23", pfu: "R2:23",
  pup: "I2:2", puf: "R3:23", puu: "I2:23",
  fpp: "R1:1", fpf: "R1:13", fpu: "R1:13",
  ffp: "R1:12", fff: "R1:123", ffu: "R1:123",
  fup: "R1:12", fuf: "R1:123", fuu: "R1:123",
  upp: "I1:1", upf: "R3:13", upu: "I1:13",
  ufp: "R2:12", uff: "R2:123", ufu: "R2:123",
  uup: "I1:12", uuf: "R3:123", uuu: "I1:123",
};

const goodConfig = () => ({ enabled: true, allowedAgentId: "agent-a" });
const goodContext = () => ({ agentId: "agent-a" });

function load(pluginConfig, ctx) {
  const calls = [];
  const host = {
    pluginConfig,
    registerTool(...args) {
      calls.push(args);
    },
  };
  const api = new Proxy(host, {
    get(target, key) {
      assert.ok(Object.hasOwn(target, key), `unexpected API: ${String(key)}`);
      return target[key];
    },
  });
  assert.equal(plugin.register(api), undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 2);
  const [factory, options] = calls[0];
  assert.equal(typeof factory, "function");
  return { host, options, tool: factory(ctx) };
}

async function rejectsGenerically(promise) {
  await assert.rejects(promise, (error) => {
    assert.equal(Object.getPrototypeOf(error), Error.prototype);
    assert.equal(error.message, GENERIC_ERROR);
    return true;
  });
}

test("registers exactly one optional tool", () => {
  assert.deepEqual(Object.keys(plugin).sort(), ["description", "id", "name", "register"]);
  assert.equal(plugin.id, "pstack-openclaw");
  const { options, tool } = load(goodConfig(), goodContext());
  assert.deepEqual(options, { name: "pstack_checklist", optional: true, workspaceAccess: false });
  assert.equal(tool.name, "pstack_checklist");
  assert.ok(tool.label.length > 0);
  assert.match(tool.description, /明示的に依頼したときだけ/);
  assert.equal(typeof tool.execute, "function");
});

test("exposes a closed plain JSON Schema", () => {
  const { parameters } = load(goodConfig(), goodContext()).tool;
  assert.deepEqual(JSON.parse(JSON.stringify(parameters)), parameters);
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, ["stage"]);
  assert.deepEqual(parameters.properties.stage.enum, Object.keys(KEYS));
  assert.equal(parameters.properties.checks.additionalProperties, false);
  assert.deepEqual(Object.keys(parameters.properties.checks.properties), Object.values(KEYS).flat());
});

test("all 27 combinations match the oracle in every stage", async () => {
  assert.equal(Object.keys(ORACLE).length, 27);
  const { tool } = load(goodConfig(), goodContext());
  for (const [stage, keys] of Object.entries(KEYS)) {
    const actions = new Set();
    for (const [vector, expected] of Object.entries(ORACLE)) {
      const statuses = [...vector].map((code) => STATUS[code]);
      const checks = Object.fromEntries(keys.map((key, i) => [key, statuses[i]]));
      const { content, details } = await tool.execute("call", { stage, checks });
      const nextAt = Number(expected[1]);
      const gaps = [...expected.slice(3)].map((digit) => keys[Number(digit) - 1]);

      assert.equal(details.stage, stage);
      assert.deepEqual(details.items.map(({ key }) => key), keys);
      assert.deepEqual(details.items.map(({ status }) => status), statuses);
      assert.equal(details.kind, KIND[expected[0]]);
      assert.equal(details.next, nextAt === 0 ? null : keys[nextAt - 1]);
      assert.deepEqual(details.gaps, gaps);
      assert.ok(details.action.length > 0);
      actions.add(details.action);

      assert.equal(content.length, 1);
      assert.equal(content[0].type, "text");
      for (const key of keys) assert.ok(content[0].text.includes(`(${key})`));
      assert.ok(content[0].text.includes(details.action));
      assert.match(content[0].text, /自己申告/);
      assert.match(content[0].text, /テストやレビューは実行しておらず、自動承認/);
    }
    assert.equal(actions.size, 4, `${stage}: one action per item plus recorded`);
  }
});

test("absent checks are unknown", async () => {
  const { tool } = load(goodConfig(), goodContext());
  const omitted = await tool.execute("call", { stage: "design" });
  assert.deepEqual(omitted.details.gaps, KEYS.design);
  assert.equal(omitted.details.kind, "inspect");
  const partial = await tool.execute("call", { stage: "design", checks: { goal: "pass" } });
  assert.deepEqual(partial.details.items.map(({ status }) => status), ["pass", "unknown", "unknown"]);
  assert.equal(partial.details.next, "boundary");
});

test("invalid arguments fail with one generic error", async () => {
  const { tool } = load(goodConfig(), goodContext());
  const invalid = [
    undefined,
    null,
    [],
    "design",
    {},
    { stage: 1 },
    { stage: ["design"] },
    { stage: "toString" },
    { stage: "Design" },
    { stage: "design", agentId: "agent-a" },
    { stage: "design", checks: null },
    { stage: "design", checks: [] },
    { stage: "design", checks: "pass" },
    { stage: "design", checks: { agentId: "agent-a" } },
    { stage: "design", checks: { tests: "pass" } },
    { stage: "design", checks: { goal: "yes" } },
    { stage: "design", checks: { goal: true } },
    { stage: "design", checks: { goal: ["pass"] } },
    { stage: "design", checks: { goal: null } },
    { stage: "design", checks: Object.create({ goal: "pass" }) },
    Object.create({ stage: "design" }),
    JSON.parse('{"stage":"design","__proto__":{}}'),
  ];
  for (const args of invalid) await rejectsGenerically(tool.execute("call", args));
});

test("factory fails closed on bad config", () => {
  const configs = [
    undefined,
    null,
    [],
    {},
    { enabled: true },
    { allowedAgentId: "agent-a" },
    { enabled: false, allowedAgentId: "agent-a" },
    { enabled: "true", allowedAgentId: "agent-a" },
    { ...goodConfig(), extra: true },
    Object.create(goodConfig()),
  ];
  for (const config of configs) assert.equal(load(config, goodContext()).tool, null);
});

test("factory fails closed on bad context or identity", () => {
  const contexts = [
    undefined,
    null,
    {},
    { agentId: "agent-b" },
    { agentId: "agent-a " },
    { agentId: "Agent-a" },
    Object.create(goodContext()),
  ];
  for (const ctx of contexts) assert.equal(load(goodConfig(), ctx).tool, null);

  for (const id of ["A", "a\n", "", " a", "-a", "_a", "a.b", "あ", 7, null, "a".repeat(65)]) {
    assert.equal(load({ enabled: true, allowedAgentId: id }, { agentId: id }).tool, null);
  }
  for (const id of ["a", "0", "a_b-c", "a".repeat(64)]) {
    assert.notEqual(load({ enabled: true, allowedAgentId: id }, { agentId: id }).tool, null);
  }
});

test("execute rechecks the original identity", async () => {
  const args = { stage: "design" };
  const mutations = [
    ({ host }) => { host.pluginConfig.enabled = false; },
    ({ host }) => { host.pluginConfig = undefined; },
    ({ host }) => { host.pluginConfig.extra = true; },
    ({ ctx }) => { ctx.agentId = "agent-b"; },
    ({ ctx }) => { delete ctx.agentId; },
    ({ host, ctx }) => {
      host.pluginConfig.allowedAgentId = "agent-b";
      ctx.agentId = "agent-b";
    },
  ];
  for (const mutate of mutations) {
    const ctx = goodContext();
    const { host, tool } = load(goodConfig(), ctx);
    await tool.execute("call", args);
    mutate({ host, ctx });
    await rejectsGenerically(tool.execute("call", args));
  }
});

test("calls share no mutable state and leave input unchanged", async () => {
  const { tool } = load(goodConfig(), goodContext());
  const args = { stage: "retro", checks: { outcome: "pass", cause: "fail" } };
  const before = structuredClone(args);
  const first = await tool.execute("one", args);
  const snapshot = structuredClone(first);
  first.details.items[0].status = "fail";
  first.details.gaps.length = 0;
  assert.deepEqual(await tool.execute("two", args), snapshot);
  assert.deepEqual(args, before);
});

test("package and manifest metadata agree", async () => {
  const readJson = async (name) =>
    JSON.parse(await readFile(new URL(name, import.meta.url), "utf8"));
  const pkg = await readJson("./package.json");
  const manifest = await readJson("./openclaw.plugin.json");

  assert.equal(pkg.name, plugin.id);
  assert.equal(pkg.version, "0.3.0");
  assert.equal(pkg.type, "module");
  assert.equal(pkg.private, true);
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(pkg.openclaw, { extensions: ["./index.js"] });
  assert.deepEqual(pkg.peerDependencies, { openclaw: "2026.12.21" });
  assert.deepEqual(pkg.scripts, { test: "node --test test.js" });
  assert.deepEqual(pkg.files, ["index.js", "core.js", "openclaw.plugin.json", "README.md", "README.ja.md"]);

  assert.equal(manifest.id, plugin.id);
  assert.equal(manifest.name, plugin.name);
  assert.equal(manifest.description, plugin.description);
  assert.equal(manifest.version, pkg.version);
  assert.deepEqual(manifest.contracts, { tools: ["pstack_checklist"] });
  assert.deepEqual(manifest.toolMetadata, { pstack_checklist: { optional: true } });

  const { configSchema } = manifest;
  assert.equal(configSchema.additionalProperties, false);
  assert.equal(configSchema.required, undefined);
  assert.deepEqual(Object.keys(configSchema.properties), ["enabled", "allowedAgentId"]);
  for (const property of Object.values(configSchema.properties)) {
    assert.equal(Object.hasOwn(property, "default"), false);
  }
  const pattern = new RegExp(configSchema.properties.allowedAgentId.pattern);
  assert.ok(pattern.test("example-agent"));
  assert.equal(pattern.test("Example"), false);
  assert.equal(pattern.test("a".repeat(65)), false);
});
