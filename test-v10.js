import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync, statSync } from "node:fs";
import { delimiter, dirname } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { evaluateChecklist } from "./core.js";
import { evaluateWorkflow } from "./workflow.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const cli = fileURLToPath(new URL("./bin/pstack-workflow", import.meta.url));
const MAX_BYTES = 65536;
const KEYS = {
  design: ["goal", "boundary", "rollback"],
  diagnosis: ["reproduce", "isolate", "counterexample"],
  review: ["independence", "risk", "evidence"],
  prepr: ["tests", "review", "permission"],
  retro: ["outcome", "cause", "prevention"],
};
const DETAIL_KEYS = ["revision", "proof", "match", "negative"];

const all = (keys, status) => Object.fromEntries(keys.map((key) => [key, status]));
const passed = (stage) => ({ stage, checks: all(KEYS[stage], "pass") });
const decision = ({ kind, next }) => [kind, next];

function run(args, input = "") {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
  return { status, stdout, stderr };
}

// Leaves stdin open so that the CLI has to finish without seeing EOF.
async function runWithOpenStdin(args, input) {
  const child = spawn(process.execPath, [cli, ...args], { stdio: "pipe" });
  let stdout = "";
  let stderr = "";
  child.stdin.on("error", () => {});
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  if (input) child.stdin.write(input);
  const timer = setTimeout(() => child.kill(), 10000);
  const [status] = await once(child, "close");
  clearTimeout(timer);
  return { status, stdout, stderr };
}

function assertRejected(result) {
  assert.deepEqual(result, { status: 2, stdout: "", stderr: "Invalid workflow.\n" });
}

function assertInvalid(input, name) {
  assert.throws(
    () => evaluateWorkflow(input),
    (error) => error instanceof Error && error.message === "Invalid workflow.",
    name,
  );
}

test("API returns the exact shape with unmodified core results", () => {
  const rows = [
    { stage: "design", checks: { goal: "pass" } },
    { stage: "prepr", checks: { tests: "pass" }, detail: { proof: "fail" } },
  ];
  for (const language of ["ja", "en"]) {
    const result = evaluateWorkflow({ stages: rows, language });
    assert.deepEqual(Object.keys(result), ["version", "language", "stages", "kind", "next", "action", "notice"]);
    assert.equal(result.version, "1.0.0");
    assert.equal(result.language, language);
    assert.deepEqual(result.stages, rows.map((row) => evaluateChecklist({ ...row, language })));
    for (const stage of result.stages) {
      assert.deepEqual(
        Object.keys(stage).sort(),
        ["action", "gaps", "items", "kind", "next", "notice", "stage"],
      );
    }
    assert.deepEqual(decision(result), ["repair", { stage: "prepr", key: "proof" }]);
    assert.equal(result.action, result.stages[1].action);
  }
});

test("each stage keeps its key order and treats omissions as unknown", () => {
  for (const [stage, keys] of Object.entries(KEYS)) {
    const result = evaluateWorkflow({ stages: [{ stage }] });
    assert.deepEqual(result.stages[0].items.map(({ key, status }) => [key, status]), keys.map((key) => [key, "unknown"]));
    assert.deepEqual(decision(result), ["inspect", { stage, key: keys[0] }]);
  }
  const detailed = evaluateWorkflow({ stages: [{ ...passed("prepr"), detail: {} }] });
  assert.deepEqual(detailed.stages[0].items.map(({ key }) => key), [...KEYS.prepr, ...DETAIL_KEYS]);
  assert.deepEqual(decision(detailed), ["inspect", { stage: "prepr", key: "revision" }]);
});

test("a failure anywhere outranks unknowns, with ties by input order", () => {
  const decide = (...stages) => decision(evaluateWorkflow({ stages }));
  assert.deepEqual(
    decide({ stage: "retro" }, { stage: "review", checks: { evidence: "fail", risk: "fail" } }, { stage: "design", checks: { goal: "fail" } }),
    ["repair", { stage: "review", key: "risk" }],
  );
  assert.deepEqual(
    decide({ stage: "design" }, { stage: "prepr", detail: { negative: "fail" } }),
    ["repair", { stage: "prepr", key: "negative" }],
  );
  assert.deepEqual(
    decide(passed("review"), { stage: "retro", checks: { outcome: "pass" } }, { stage: "design" }),
    ["inspect", { stage: "retro", key: "cause" }],
  );
});

test("all passes are recorded, with localized action and notice", () => {
  const stages = Object.keys(KEYS).reverse().map(passed);
  const ja = evaluateWorkflow({ stages });
  const en = evaluateWorkflow({ stages, language: "en" });
  for (const result of [ja, en]) {
    assert.deepEqual(decision(result), ["recorded", null]);
    assert.deepEqual(result.stages.map(({ stage }) => stage), stages.map(({ stage }) => stage));
  }
  assert.equal(ja.language, "ja");
  assert.match(ja.action, /根拠/);
  assert.match(ja.notice, /自己申告.*テスト.*レビュー.*承認.*実行許可/);
  assert.match(en.action, /evidence/);
  assert.match(en.notice, /Self-report only.*tests.*reviews.*not approval or permission to execute/);
  assert.notDeepEqual(ja.stages, en.stages);
});

test("API neither mutates input nor shares results", () => {
  const input = { stages: [{ stage: "prepr", checks: { tests: "pass" }, detail: { match: "fail" } }], language: "en" };
  const snapshot = structuredClone(input);
  for (const value of [input.stages[0].checks, input.stages[0].detail, input.stages[0], input.stages, input]) {
    Object.freeze(value);
  }
  const first = evaluateWorkflow(input);
  const expected = structuredClone(first);
  first.stages[0].items.length = 0;
  first.next.key = "changed";
  assert.deepEqual(evaluateWorkflow(input), expected);
  assert.deepEqual(input, snapshot);
});

test("null-prototype records are accepted", () => {
  const bare = (fields) => Object.assign(Object.create(null), fields);
  const input = bare({ stages: [bare({ stage: "design", checks: bare({ goal: "pass" }) })] });
  assert.deepEqual(decision(evaluateWorkflow(input)), ["inspect", { stage: "design", key: "boundary" }]);
});

test("API rejects invalid input with one fixed message", () => {
  const design = { stage: "design" };
  const roots = {
    undefined: undefined,
    null: null,
    string: "design",
    number: 1,
    array: [design],
    empty: {},
    "no stages": { stages: [] },
    "object stages": { stages: { 0: design, length: 1 } },
    "duplicate stage": { stages: [design, { stage: "prepr" }, design] },
    "six stages": { stages: [...Object.keys(KEYS).map((stage) => ({ stage })), design] },
    "extra root key": { stages: [design], secret: "x" },
    "own __proto__ key": JSON.parse('{"stages":[{"stage":"design"}],"__proto__":{}}'),
    "symbol key": { stages: [design], [Symbol("hidden")]: 1 },
    "hidden key": Object.defineProperty({ stages: [design] }, "language", { value: "en" }),
    "inherited fields": Object.create({ stages: [design] }),
    "sparse stages": { stages: new Array(1) },
    "extra array key": { stages: Object.assign([design], { extra: 1 }) },
    "array subclass": { stages: (class extends Array {}).of(design) },
  };
  for (const [name, input] of Object.entries(roots)) assertInvalid(input, name);

  for (const language of [undefined, null, "", "fr", "EN", ["en"]]) {
    assertInvalid({ stages: [design], language }, `language ${String(language)}`);
  }

  const rows = {
    null: null,
    string: "design",
    "missing stage": {},
    "unknown stage": { stage: "deploy" },
    "coercible stage": { stage: ["design"] },
    "nested language": { stage: "design", language: "en" },
    "undefined checks": { stage: "design", checks: undefined },
    "null checks": { stage: "design", checks: null },
    "array checks": { stage: "design", checks: [] },
    "unknown check": { stage: "design", checks: { tests: "pass" } },
    "unknown status": { stage: "design", checks: { goal: "ok" } },
    "boolean status": { stage: "design", checks: { goal: true } },
    "undefined status": { stage: "design", checks: { goal: undefined } },
    "coercible status": { stage: "design", checks: { goal: ["pass"] } },
    "detail outside prepr": { stage: "design", detail: {} },
    "undefined detail": { stage: "prepr", detail: undefined },
    "unknown detail": { stage: "prepr", detail: { tests: "pass" } },
    "detail in checks": { stage: "prepr", checks: { proof: "pass" } },
    "hidden check": { stage: "design", checks: Object.defineProperty({}, "goal", { value: "pass" }) },
  };
  for (const [name, row] of Object.entries(rows)) {
    assertInvalid({ stages: [row] }, name);
    assertInvalid({ stages: [{ stage: "retro" }, row] }, `${name} after a valid row`);
  }
});

test("API rejects accessors without running them", () => {
  let reads = 0;
  const getter = (key, value, target = {}) =>
    Object.defineProperty(target, key, { enumerable: true, get() { reads += 1; return value; } });
  assertInvalid(getter("stages", [{ stage: "design" }]));
  assertInvalid({ stages: getter(0, { stage: "design" }, []) });
  assertInvalid({ stages: [getter("stage", "design")] });
  assertInvalid({ stages: [getter("checks", {}, { stage: "design" })] });
  assertInvalid({ stages: [{ stage: "design", checks: getter("goal", "pass") }] });
  assertInvalid({ stages: [{ stage: "prepr", detail: getter("proof", "pass") }] });
  assert.equal(reads, 0);
});

test("CLI is executable and prints the API result", () => {
  assert.notEqual(statSync(cli).mode & 0o111, 0);
  const inputs = [
    { stages: [{ stage: "design" }] },
    { stages: [{ stage: "review", checks: { risk: "fail" } }], language: "en" },
    { stages: [passed("retro"), passed("design")] },
  ];
  for (const input of inputs) {
    assert.deepEqual(run([], JSON.stringify(input)), {
      status: 0,
      stdout: `${JSON.stringify(evaluateWorkflow(input))}\n`,
      stderr: "",
    });
  }
});

test("CLI version and help never wait for stdin", async () => {
  const version = await runWithOpenStdin(["--version"]);
  assert.deepEqual(version, { status: 0, stdout: "1.0.0\n", stderr: "" });
  const help = await runWithOpenStdin(["--help"]);
  assert.equal(help.status, 0);
  assert.equal(help.stderr, "");
  assert.match(help.stdout, /^Usage: .*pstack-workflow[\s\S]*stdin[\s\S]*\n$/);
});

test("CLI rejects every other argument list without echoing it", () => {
  const input = JSON.stringify({ stages: [{ stage: "design" }] });
  for (const args of [["SECRET"], ["-h"], [""], ["--"], ["--version", "--help"], ["--version", "SECRET"], ["--help=1"]]) {
    assertRejected(run(args, input));
  }
});

test("CLI accepts exactly 65536 bytes and rejects one more", () => {
  const json = JSON.stringify({ stages: [{ stage: "design" }] });
  const exact = json + " ".repeat(MAX_BYTES - Buffer.byteLength(json));
  assert.equal(run([], exact).status, 0);
  assertRejected(run([], `${exact} `));
});

test("CLI rejects overflow before EOF", async () => {
  assertRejected(await runWithOpenStdin([], " ".repeat(MAX_BYTES + 1)));
});

test("CLI rejects malformed documents without echoing them", () => {
  const valid = '{"stages":[{"stage":"design"}]}';
  const documents = [
    "",
    " \n",
    valid.slice(0, -1),
    `${valid}${valid}`,
    `${valid}\nSECRET`,
    `\uFEFF${valid}`,
    "null",
    "[]",
    '{"SECRET":"SECRET"}',
    '{"stages":[{"stage":"SECRET"}]}',
    `${"[".repeat(30000)}${"]".repeat(30000)}`,
    Buffer.concat([Buffer.from('{"stages":[{"stage":"design'), Buffer.from([0xff]), Buffer.from('"}]}')]),
    Buffer.concat([Buffer.from(valid), Buffer.from([0xc3])]),
  ];
  for (const document of documents) assertRejected(run([], document));
});

test("CLI rejects duplicate decoded keys in any one object", () => {
  const documents = [
    '{"stages":[{"stage":"design"}],"language":"en","language":"en"}',
    '{"stages":[{"stage":"design"}],"language":"en","langu\\u0061ge" : "ja"}',
    '{"stages":[{"stage":"design","stage":"design"}]}',
    '{"stages":[{"stage":"design","checks":{"goal":"fail","boundary":"pass","g\\u006fal":"pass"}}]}',
  ];
  for (const document of documents) assertRejected(run([], document));
  const repeatedAcrossObjects = '{"stages":[{"stage":"design","checks":{}},{"stage":"review","checks":{}}]}';
  assert.equal(run([], repeatedAcrossObjects).status, 0);
});

test("CLI exits 2 when stdout is closed", async () => {
  const child = spawn(process.execPath, [cli], { stdio: "pipe" });
  let stderr = "";
  child.stdin.on("error", () => {});
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  const stdoutClosed = once(child.stdout, "close");
  child.stdout.destroy();
  await stdoutClosed;
  const closed = once(child, "close");
  child.stdin.end('{"stages":[{"stage":"design"}]}');
  const [status] = await closed;
  assert.equal(status, 2);
  assert.equal(stderr, "Invalid workflow.\n");
});

for (const [file, language] of [["README.md", "en"], ["README.ja.md", "ja"]]) {
  test(`${file} examples run as written`, () => {
    const readme = readFileSync(new URL(file, import.meta.url), "utf8");
    const blocks = [...readme.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map(([, body]) => body);
    const runExample = (marker) => {
      const matches = blocks.filter((body) => body.includes(marker));
      assert.equal(matches.length, 1, marker);
      const { status, stdout, stderr } = spawnSync("sh", ["-c", matches[0]], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}` },
      });
      assert.equal(status, 0);
      assert.equal(stderr, "");
      return stdout;
    };

    const lines = runExample("bin/pstack-workflow --version").trimEnd().split("\n");
    const result = JSON.parse(lines.at(-1));
    assert.equal(lines[0], "1.0.0");
    assert.match(lines[1], /^Usage: /);
    assert.equal(result.language, language);
    assert.deepEqual(decision(result), ["repair", { stage: "prepr", key: "review" }]);

    assert.equal(runExample('from "./workflow.js"'), "inspect diagnosis isolate\n");
  });
}
