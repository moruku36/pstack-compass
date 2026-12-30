#!/usr/bin/env node
// Compares a local copy of cursor/plugins' pstack folder with pstack-upstream.json.
// Exit status: 0 no drift (or lock updated), 1 drift, 2 invalid use or unreadable copy.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import lock from "../pstack-upstream.json" with { type: "json" };

const LOCK = new URL("../pstack-upstream.json", import.meta.url);
const PLAYBOOK_DIR = "skills/poteto-mode/playbooks";
const HELP = `Usage: node tools/check-upstream.js PSTACK_DIR [--update]

Lists the skills and playbooks that differ from the versions pstack.js summarizes.
Review each one, edit pstack.js, then record the new state with --update, which
needs PSTACK_DIR to be inside an unmodified git clone.
`;

// Line endings depend on the checkout, so they do not count as a change.
const hash = (path) => createHash("sha256").update(readFileSync(path, "utf8").replaceAll("\r\n", "\n")).digest("hex");

function readUpstream(root) {
  const skills = readdirSync(join(root, "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => `skills/${name}/SKILL.md`);
  const playbooks = readdirSync(join(root, PLAYBOOK_DIR))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `${PLAYBOOK_DIR}/${name}`);
  const { version } = JSON.parse(readFileSync(join(root, ".cursor-plugin", "plugin.json"), "utf8"));
  const files = Object.fromEntries([...skills, ...playbooks].sort().map((path) => [path, hash(join(root, path))]));
  return { version, files };
}

function compare(before, after) {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return paths.flatMap((path) => {
    if (before[path] === after[path]) return [];
    return [`${!(path in before) ? "added" : !(path in after) ? "removed" : "changed"} ${path}`];
  });
}

function readCommit(root) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
  if (git("status", "--porcelain", "--", ".") !== "") throw new Error("PSTACK_DIR has local changes");
  return git("log", "-1", "--format=%H", "--", ".");
}

function main([root, option, ...rest]) {
  if (root === "--help" && option === undefined) {
    process.stdout.write(HELP);
    return 0;
  }
  if (!root || root.startsWith("--") || rest.length > 0 || (option !== undefined && option !== "--update")) {
    throw new Error("invalid arguments. See --help.");
  }
  const { version, files } = readUpstream(root);
  const changes = compare(lock.files, files);
  if (version !== lock.version) changes.unshift(`version ${lock.version} -> ${version}`);
  process.stdout.write(changes.length > 0 ? `${changes.join("\n")}\n` : `pstack ${version}: no drift\n`);
  if (option === undefined) return changes.length > 0 ? 1 : 0;

  writeFileSync(LOCK, `${JSON.stringify({ version, commit: readCommit(root), files }, null, 2)}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`check-upstream: ${error.message}\n`);
  process.exitCode = 2;
}
