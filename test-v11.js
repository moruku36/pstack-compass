import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { evaluatePlaybook, listPstack } from "./playbook.js";
import lock from "./pstack-upstream.json" with { type: "json" };

const cli = fileURLToPath(new URL("./bin/pstack-playbook", import.meta.url));
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const LANGUAGES = ["ja", "en"];
const lockedNames = (pattern) => Object.keys(lock.files).flatMap((path) => path.match(pattern)?.[1] ?? []).sort();
const lockedSkills = lockedNames(/^skills\/([^/]+)\/SKILL\.md$/);
const names = (entries) => entries.map(({ name }) => name).sort();

function run(args, input = "") {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
  return { status, stdout, stderr };
}

test("the catalog covers exactly the pinned pstack playbooks, principles and skills", () => {
  const { playbooks, principles, skills, upstream } = listPstack("en");
  assert.deepEqual(upstream, { version: lock.version, commit: lock.commit });
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(names(playbooks), lockedNames(/\/playbooks\/([^/]+)\.md$/));
  const documented = [...skills.map(({ name }) => name), ...principles.map(({ name }) => `principle-${name}`)];
  assert.deepEqual(documented.sort(), lockedSkills);
});

test("every step has a unique key, text in both languages and real skill references", () => {
  const [ja, en] = LANGUAGES.map(listPstack);
  for (const [index, { name, steps }] of en.playbooks.entries()) {
    const keys = steps.map(({ key }) => key);
    assert.equal(new Set(keys).size, keys.length, name);
    assert.deepEqual(ja.playbooks[index].steps.map(({ key }) => key), keys);
    for (const skill of steps.flatMap(({ uses }) => uses)) assert.ok(lockedSkills.includes(skill), `${name}: ${skill}`);
  }
  for (const { language, playbooks, principles, skills } of [ja, en]) {
    const texts = [
      ...playbooks.flatMap(({ title, summary, steps }) => [title, summary, ...steps.map(({ label }) => label)]),
      ...[...principles, ...skills].map(({ summary }) => summary),
    ];
    for (const text of texts) assert.equal(JAPANESE.test(text), language === "ja", text);
  }
});

test("autopilot-stack never tells the agent to merge", () => {
  const steps = (name) => listPstack("en").playbooks.find((playbook) => playbook.name === name).steps;
  assert.deepEqual(steps("autopilot-full").map(({ key }) => key), ["gates", "owners", "parallel", "swarm", "merge", "root", "standdown"]);
  assert.deepEqual(steps("autopilot-stack").map(({ key }) => key), ["gates", "owners", "stack", "swarm", "handoff", "root", "standdown"]);
});

test("steps that merge, delete or open a PR ask for permission", () => {
  const { playbooks } = listPstack("en");
  for (const [name, key] of [["shipping", "land"], ["autopilot-full", "merge"], ["worktree-cleanup", "prune"], ["opening-a-pr", "open"]]) {
    const { label } = playbooks.find((playbook) => playbook.name === name).steps.find((step) => step.key === key);
    assert.match(label, /permission/, `${name}: ${key}`);
  }
});

test("the first fail wins, then the first unknown, in every playbook", () => {
  for (const { name, steps } of listPstack().playbooks) {
    const keys = steps.map(({ key }) => key);
    const last = keys.at(-1);
    const passed = Object.fromEntries(keys.map((key) => [key, "pass"]));
    const decide = (checks) => {
      const { kind, next, gaps } = evaluatePlaybook({ playbook: name, checks });
      return [kind, next, gaps];
    };
    assert.deepEqual(decide({}), ["inspect", keys[0], keys]);
    assert.deepEqual(decide({ [last]: "fail" }), ["repair", last, keys]);
    assert.deepEqual(decide({ ...passed, [last]: "unknown" }), ["inspect", last, [last]]);
    assert.deepEqual(decide({ ...passed, [keys[0]]: "fail", [last]: "fail" }), ["repair", keys[0], [keys[0], last]]);
    assert.deepEqual(decide(passed), ["recorded", null, []]);
  }
});

test("results are localized, complete and share no mutable state", () => {
  const input = { playbook: "bug-fix", language: "en", checks: { reproduce: "pass", cause: "fail" } };
  const result = evaluatePlaybook(input);
  assert.deepEqual(Object.keys(result), [
    "version", "upstream", "language", "playbook", "title", "items", "gaps", "kind", "next", "action", "notice",
  ]);
  assert.equal(result.version, "1.1.0");
  assert.equal(result.title, "Bug fix");
  assert.ok(result.action.endsWith(result.items[1].label));
  assert.match(result.notice, /not approval/);

  const snapshot = structuredClone(result);
  result.items[1].uses.length = 0;
  result.upstream.version = "changed";
  assert.deepEqual(evaluatePlaybook(input), snapshot);

  const japanese = evaluatePlaybook({ playbook: "bug-fix" });
  assert.equal(japanese.language, "ja");
  assert.match(japanese.notice, /承認でも実行許可でもありません/);
});

test("invalid input fails with one fixed error", () => {
  const invalid = [
    undefined,
    null,
    [],
    "bug-fix",
    {},
    { playbook: "SECRET" },
    { playbook: "toString" },
    { playbook: ["bug-fix"] },
    { playbook: "bug-fix", extra: true },
    { playbook: "bug-fix", language: "fr" },
    { playbook: "bug-fix", checks: null },
    { playbook: "bug-fix", checks: [] },
    { playbook: "bug-fix", checks: { trace: "pass" } },
    { playbook: "bug-fix", checks: { fix: "done" } },
    { playbook: "bug-fix", checks: { fix: ["pass"] } },
    { playbook: "bug-fix", get checks() { throw new Error("SECRET"); } },
    Object.create({ playbook: "bug-fix" }),
  ];
  for (const input of invalid) assert.throws(() => evaluatePlaybook(input), { name: "Error", message: "Invalid playbook." });
  assert.throws(() => listPstack("fr"), { message: "Invalid playbook." });
});

test("the CLI prints the API result, the list, the version and help", () => {
  const input = { playbook: "opening-a-pr", language: "ja", checks: { isolate: "pass" } };
  assert.deepEqual(run([], JSON.stringify(input)), {
    status: 0,
    stdout: `${JSON.stringify(evaluatePlaybook(input))}\n`,
    stderr: "",
  });
  assert.deepEqual(run(["--version"]), { status: 0, stdout: "1.1.0\n", stderr: "" });
  assert.match(run(["--help"]).stdout, /^Usage:/);

  assert.equal(run(["--list"]).stdout, run(["--list", "ja"]).stdout);
  for (const language of LANGUAGES) {
    const { status, stdout } = run(["--list", language]);
    assert.equal(status, 0);
    const { playbooks, principles, skills } = listPstack(language);
    for (const { name, steps } of playbooks) {
      assert.ok(stdout.includes(`\n${name} (`), name);
      for (const { key, label } of steps) assert.ok(stdout.includes(`\n  ${key}: ${label}`), key);
    }
    for (const { name } of principles) assert.ok(stdout.includes(`\nprinciple-${name} (`), name);
    for (const { name, summary } of skills) assert.ok(stdout.includes(`\n${name}: ${summary}`), name);
  }
});

test("the CLI rejects bad arguments and documents without echoing them", () => {
  const valid = '{"playbook":"bug-fix"}';
  const cases = [
    [["SECRET"], valid],
    [["--list", "fr"], ""],
    [["--list", "en", "SECRET"], ""],
    [["--version", "SECRET"], ""],
    [[], ""],
    [[], `${valid}${valid}`],
    [[], `\uFEFF${valid}`],
    [[], '{"playbook":"SECRET"}'],
    [[], '{"playbook":"bug-fix","checks":{"fix":"fail","f\\u0069x":"pass"}}'],
    [[], valid + " ".repeat(65536)],
  ];
  for (const [args, input] of cases) {
    assert.deepEqual(run(args, input), { status: 2, stdout: "", stderr: "Invalid playbook.\n" });
  }
});

test("the guides' example runs as written", () => {
  for (const [file, language] of [["docs/guide.md", "en"], ["docs/guide.ja.md", "ja"]]) {
    const guide = readFileSync(new URL(file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
    const [, json] = guide.match(/^printf '%s\\n' '(.*)' \| node bin\/pstack-playbook$/m);
    const result = JSON.parse(run([], json).stdout);
    assert.deepEqual([result.language, result.playbook, result.kind, result.next], [language, "bug-fix", "repair", "verify"]);
  }
});

test("check-upstream reports drift, ignores line endings and updates the lock", () => {
  const temp = mkdtempSync(join(tmpdir(), "pstack-upstream-"));
  try {
    const compass = join(temp, "compass");
    const pstack = join(temp, "plugins", "pstack");
    mkdirSync(join(compass, "tools"), { recursive: true });
    for (const file of ["package.json", "tools/check-upstream.js"]) {
      cpSync(fileURLToPath(new URL(file, import.meta.url)), join(compass, file));
    }
    writeFileSync(join(compass, "pstack-upstream.json"), '{"version":"0.0.1","commit":"","files":{"skills/gone/SKILL.md":""}}');
    const save = (path, text) => {
      mkdirSync(join(pstack, path, ".."), { recursive: true });
      writeFileSync(join(pstack, path), text);
    };
    save(".cursor-plugin/plugin.json", '{"version":"0.0.2"}');
    save("skills/how/SKILL.md", "how\n");
    save("skills/poteto-mode/playbooks/feature.md", "feature\n");
    save("skills/poteto-mode/SKILL.md", "mode\n");
    const git = (...args) => execFileSync("git", ["-C", pstack, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: "pipe" });
    const check = (...args) => {
      const { status, stdout } = spawnSync(process.execPath, [join(compass, "tools/check-upstream.js"), pstack, ...args], { encoding: "utf8" });
      return [status, stdout.trimEnd().split("\n")];
    };
    const drift = [
      "version 0.0.1 -> 0.0.2",
      "removed skills/gone/SKILL.md",
      "added skills/how/SKILL.md",
      "added skills/poteto-mode/SKILL.md",
      "added skills/poteto-mode/playbooks/feature.md",
    ];
    assert.deepEqual(check(), [1, drift]);

    git("init", "-q");
    assert.equal(check("--update")[0], 2, "uncommitted files cannot be pinned");
    git("add", ".");
    git("commit", "-q", "-m", "pstack");
    assert.deepEqual(check("--update"), [0, drift]);
    const { version, commit } = JSON.parse(readFileSync(join(compass, "pstack-upstream.json"), "utf8"));
    assert.deepEqual([version, commit], ["0.0.2", git("rev-parse", "HEAD").trim()]);
    assert.deepEqual(check(), [0, ["pstack 0.0.2: no drift"]]);

    save("skills/how/SKILL.md", "how\r\n");
    assert.deepEqual(check(), [0, ["pstack 0.0.2: no drift"]]);
    save("skills/how/SKILL.md", "how, revised\n");
    assert.deepEqual(check(), [1, ["changed skills/how/SKILL.md"]]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
