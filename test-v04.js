import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { text } from "node:stream/consumers";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createParameters, evaluateChecklist, formatChecklist } from "./core.js";
import { MAX_BYTES } from "./mcp.js";

const BIN = fileURLToPath(new URL("./bin/pstack-compass", import.meta.url));
const OPTIONS = { cwd: tmpdir(), timeout: 15_000 };
const STAGES = createParameters().properties.stage.enum;
const LANGUAGES = ["ja", "en"];

function run(argv, input = "") {
  const { status, stdout, stderr } = spawnSync(process.execPath, [BIN, ...argv], {
    ...OPTIONS,
    input,
    encoding: "utf8",
  });
  return { status, stdout, stderr };
}

function start(argv) {
  const child = spawn(process.execPath, [BIN, ...argv], OPTIONS);
  return { child, closed: once(child, "close") };
}

function assertOutput(argv, input, stdout) {
  assert.deepEqual(run(argv, input), { status: 0, stdout, stderr: "" });
}

function assertCleanError(stderr) {
  assert.notEqual(stderr, "");
  assert.doesNotMatch(stderr, /SECRET|Error:|node:|\n\s+at /);
}

function assertRejected(argv, input) {
  const { status, stdout, stderr } = run(argv, input);
  assert.deepEqual({ status, stdout }, { status: 2, stdout: "" }, JSON.stringify(argv));
  assertCleanError(stderr);
}

const request = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });
const notification = (method, params) => ({ jsonrpc: "2.0", method, params });
const call = (id, args, name = "pstack_checklist") =>
  request(id, "tools/call", { name, arguments: args });

const CLIENT = {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "test", version: "1" },
};
const INITIALIZED = notification("notifications/initialized");
const OPENING = [request("open", "initialize", CLIENT), INITIALIZED];

const encode = (messages) =>
  messages.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join("\n");

function parseReplies(stdout) {
  assert.ok(stdout === "" || stdout.endsWith("\n"));
  return stdout
    .split("\n")
    .slice(0, -1)
    .map((line) => JSON.parse(line));
}

function exchange(input) {
  const { status, stdout, stderr } = run(["mcp"], input);
  assert.deepEqual({ status, stderr }, { status: 0, stderr: "" });
  return parseReplies(stdout);
}

const session = (...messages) => exchange(`${encode(messages)}\n`);
const readySession = (...messages) => session(...OPENING, ...messages).slice(1);
const summarize = (replies) => replies.map(({ id, error }) => [id, error ? error.code : "ok"]);

test("prints help and version", () => {
  assertOutput(["--version"], "", "0.4.0\n");
  const { status, stdout, stderr } = run(["--help"]);
  assert.deepEqual({ status, stderr }, { status: 0, stderr: "" });
  for (const word of ["Usage:", "check", "--stdin", "mcp", "not", "approval", ...STAGES]) {
    assert.ok(stdout.includes(word), word);
  }
});

test("flags match core for every stage and language", () => {
  for (const stage of STAGES) {
    assertOutput(["check", "--stage", stage], "ignored", `${formatChecklist({ stage })}\n`);
    for (const language of LANGUAGES) {
      const args = { stage, language };
      assertOutput(
        ["check", "--language", language, "--stage", stage],
        "",
        `${formatChecklist(args)}\n`,
      );
      assertOutput(
        ["check", "--stage", stage, "--json", "--language", language],
        "",
        `${JSON.stringify(evaluateChecklist(args))}\n`,
      );
    }
  }
});

test("--stdin matches core, including explicit detail", () => {
  for (const language of LANGUAGES) {
    for (const extra of [
      {},
      { detail: {} },
      { checks: { tests: "pass" }, detail: { proof: "fail" } },
    ]) {
      const args = { stage: "prepr", language, ...extra };
      const input = JSON.stringify(args, null, 2);
      assertOutput(["check", "--stdin"], input, `${formatChecklist(args)}\n`);
      assertOutput(
        ["check", "--json", "--stdin"],
        input,
        `${JSON.stringify(evaluateChecklist(args))}\n`,
      );
    }
  }
});

test("rejects bad usage without echoing it", () => {
  const design = ["check", "--stage", "design"];
  for (const argv of [
    [],
    [""],
    ["SECRET"],
    ["--help", "--json"],
    ["--version", "SECRET"],
    ["check"],
    ["check", "--json"],
    ["check", "--language", "ja"],
    ["check", "--stage"],
    ["check", "--stage", ""],
    ["check", "--stage", "SECRET"],
    ["check", "--stage", "toString"],
    ["check", "--stage", "--json"],
    ["check", "--stage=design"],
    [...design, "--stage", "design"],
    [...design, "--json", "--json"],
    [...design, "--language"],
    [...design, "--language", ""],
    [...design, "--language", "SECRET"],
    [...design, "--SECRET"],
    [...design, "SECRET"],
    [...design, "--stdin"],
    ["check", "--stdin", "--stdin"],
    ["check", "--stdin", "--language", "ja"],
    ["mcp", "--json"],
  ]) {
    assertRejected(argv, '{"stage":"design"}');
  }
});

test("rejects bad documents without echoing them", () => {
  for (const input of [
    "",
    "{",
    "null",
    "[]",
    "SECRET",
    '{"stage":"SECRET"}',
    '{"stage":"design"}{}',
    '{"stage":"design","SECRET":1}',
    '{"stage":"design","detail":{}}',
    '{"stage":"design","checks":{"goal":null}}',
    '{"stage":"design","checks":{"tests":"pass"}}',
    '{"__proto__":{"stage":"design"}}',
    Buffer.from([0x22, 0xff, 0x22]),
    `${" ".repeat(MAX_BYTES)}{"stage":"design"}`,
  ]) {
    assertRejected(["check", "--stdin"], input);
  }
});

test("does not wait for a live stdin unless it must read it", async () => {
  for (const [argv, expected] of [
    [["check", "--stage", "design"], 0],
    [["check", "--stdin", "--stage", "design"], 2],
    [["--version"], 0],
  ]) {
    const { child, closed } = start(argv);
    const [stdout, stderr, [status]] = await Promise.all([
      text(child.stdout),
      text(child.stderr),
      closed,
    ]);
    assert.equal(status, expected);
    assert.equal(stdout !== "", expected === 0);
    assert.equal(stderr !== "", expected === 2);
  }
});

test("completes an interactive handshake and calls", async () => {
  const { child, closed } = start(["mcp"]);
  const stderr = text(child.stderr);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const tell = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const ask = async (message) => {
    tell(message);
    const reply = JSON.parse((await lines.next()).value);
    assert.equal(reply.jsonrpc, "2.0");
    assert.equal(reply.id, message.id);
    return reply.result;
  };

  assert.deepEqual(await ask(request(0, "initialize", CLIENT)), {
    protocolVersion: "2025-06-18",
    capabilities: { tools: {} },
    serverInfo: { name: "pstack-compass", version: "0.4.0" },
  });
  tell(INITIALIZED);

  const { tools } = await ask(request("list", "tools/list", { _meta: { progressToken: 1 } }));
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, "pstack_checklist");
  assert.deepEqual(tools[0].inputSchema, createParameters());

  for (const language of LANGUAGES) {
    for (const extra of [{}, { detail: {} }, { detail: { proof: "fail" } }]) {
      const args = { stage: "prepr", language, ...extra };
      assert.deepEqual(await ask(call(`${language}-${JSON.stringify(extra)}`, args)), {
        content: [{ type: "text", text: formatChecklist(args) }],
        structuredContent: evaluateChecklist(args),
      });
    }
  }

  child.stdin.end();
  assert.equal((await lines.next()).done, true);
  assert.deepEqual(await closed, [0, null]);
  assert.equal(await stderr, "");
});

test("reports envelope errors and keeps going", () => {
  const replies = session(
    "{",
    "",
    "null",
    "[]",
    '[{"jsonrpc":"2.0","id":1,"method":"ping"}]',
    '{"__proto__":{"jsonrpc":"2.0","id":1,"method":"ping"}}',
    { id: 1, method: "ping" },
    { jsonrpc: "2.0", id: 2 },
    { jsonrpc: "2.0", id: 3, method: 7 },
    { jsonrpc: "2.0", method: 7 },
    { jsonrpc: "2.0", id: 4, result: {}, error: {} },
    request(null, "ping"),
    request(1.5, "ping"),
    request(true, "ping"),
    request(2 ** 53, "ping"),
    request("", "ping"),
    request(-1, "ping", { _meta: {} }),
  );
  assert.deepEqual(summarize(replies), [
    [null, -32700],
    [null, -32700],
    [null, -32600],
    [null, -32600],
    [null, -32600],
    [null, -32600],
    [1, -32600],
    [2, -32600],
    [3, -32600],
    [null, -32600],
    [4, -32600],
    [null, -32600],
    [null, -32600],
    [null, -32600],
    [null, -32600],
    ["", "ok"],
    [-1, "ok"],
  ]);
});

test("never answers notifications or responses", () => {
  assert.deepEqual(
    session(
      notification("initialize", CLIENT),
      notification("ping", []),
      notification("other", "bad"),
      notification("notifications/cancelled", { requestId: 1 }),
      { jsonrpc: "2.0", id: 1, result: {} },
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "SECRET" } },
    ),
    [],
  );
});

test("validates initialize and negotiates the version", () => {
  const { protocolVersion, capabilities, clientInfo } = CLIENT;
  const bad = [
    undefined,
    [],
    {},
    { capabilities, clientInfo },
    { ...CLIENT, protocolVersion: "" },
    { ...CLIENT, protocolVersion: 1 },
    { protocolVersion, clientInfo },
    { ...CLIENT, capabilities: [] },
    { protocolVersion, capabilities },
    { ...CLIENT, clientInfo: { name: "test" } },
    { ...CLIENT, clientInfo: { name: 1, version: "1" } },
    { ...CLIENT, _meta: null },
  ];
  const replies = session(
    ...bad.map((params, id) => request(id, "initialize", params)),
    request("good", "initialize", { ...CLIENT, protocolVersion: "2099-01-01" }),
    request("again", "initialize", CLIENT),
  );
  assert.deepEqual(summarize(replies), [
    ...bad.map((_, id) => [id, -32602]),
    ["good", "ok"],
    ["again", -32600],
  ]);
  assert.equal(replies.at(-2).result.protocolVersion, "2025-06-18");
});

test("blocks tools until a valid initialized notification follows initialize", () => {
  const replies = session(
    request(1, "tools/list"),
    INITIALIZED,
    request(2, "initialize", CLIENT),
    request(3, "tools/list"),
    call(4, { stage: "design" }),
    notification("notifications/initialized", []),
    notification("notifications/initialized", { _meta: 1 }),
    request(5, "notifications/initialized"),
    request(6, "tools/list"),
    request(7, "ping"),
    INITIALIZED,
    request(8, "tools/list"),
    INITIALIZED,
    request(9, "tools/list"),
  );
  assert.deepEqual(summarize(replies), [
    [1, -32002],
    [2, "ok"],
    [3, -32002],
    [4, -32002],
    [5, -32601],
    [6, -32002],
    [7, "ok"],
    [8, "ok"],
    [9, "ok"],
  ]);
});

test("rejects bad methods and params without leaking them", () => {
  const replies = readySession(
    request(1, "SECRET"),
    request(2, "constructor"),
    request(3, "ping", []),
    request(4, "ping", { _meta: [] }),
    request(5, "tools/list", { cursor: 1 }),
    request(6, "tools/list", { cursor: null }),
    request(7, "tools/call"),
    call(8, { stage: "design" }, "SECRET"),
    call(9, undefined),
    call(10, { stage: "SECRET" }),
    call(11, { stage: "retro", detail: {} }),
    '{"jsonrpc":"2.0","id":12,"method":"tools/call","params":{"__proto__":{"name":"pstack_checklist","arguments":{"stage":"design"}}}}',
    call(13, { stage: "design" }),
  );
  assert.deepEqual(summarize(replies), [
    [1, -32601],
    [2, -32601],
    ...Array.from({ length: 10 }, (_, i) => [i + 3, -32602]),
    [13, "ok"],
  ]);
  assert.doesNotMatch(JSON.stringify(replies.slice(0, -1)), /SECRET|stack/);
});

test("recovers from bad bytes, long lines, CRLF and a missing last LF", () => {
  const input = Buffer.concat([
    Buffer.from([0xff, 0x0a]),
    Buffer.from(`${"x".repeat(MAX_BYTES + 1)}\n`),
    Buffer.from(`${encode([request(1, "ping")])}\r\n`),
    Buffer.from(encode([request("終", "ping")])),
  ]);
  assert.deepEqual(summarize(exchange(input)), [
    [null, -32700],
    [null, -32600],
    [1, "ok"],
    ["終", "ok"],
  ]);
  assert.deepEqual(summarize(exchange('{"jsonrpc":')), [[null, -32700]]);
  assert.deepEqual(exchange(""), []);
});

test("keeps order for a slow reader", async () => {
  const count = 1000;
  const { child, closed } = start(["mcp"]);
  const requests = Array.from({ length: count }, (_, id) => request(id, "tools/list"));
  child.stdin.end(encode([...OPENING, ...requests]));
  await delay(200);
  const [stdout, stderr] = await Promise.all([text(child.stdout), text(child.stderr)]);
  assert.deepEqual(await closed, [0, null]);
  assert.equal(stderr, "");
  assert.deepEqual(
    parseReplies(stdout).map(({ id }) => id),
    ["open", ...requests.map(({ id }) => id)],
  );
});

test("stops without a stack trace when the reader is gone", async () => {
  const { child, closed } = start(["mcp"]);
  const stderr = text(child.stderr);
  const gone = once(child.stdout, "close");
  child.stdout.destroy();
  await gone;
  child.stdin.end(`${encode([request(1, "ping")])}\n`);
  assert.deepEqual(await closed, [2, null]);
  assert.doesNotMatch(await stderr, /Error:|node:|\n\s+at /);
});
