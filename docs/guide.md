# pstack Prism · User guide

[English README](../README.md) · [日本語ガイド](guide.ja.md)

Run commands from the repository root with Node.js 24 or later.

<a id="workflow"></a>

## Workflow decisions, input and output

**How the next step is chosen**

- `repair`: the first `fail` in any stage, ahead of every `unknown`.
- `inspect`: if nothing failed, the first `unknown`.
- `recorded`: everything is `pass`. `next` is `null`, and you are asked to verify the evidence.
- Ties follow your stage order, then the key order in the stage table below.

**Input and output**

- The root accepts only `stages` and `language` (`ja` by default, or `en`). Each stage may appear once and accepts only `stage`, `checks` and `detail`.
- Statuses are `pass`, `fail` or `unknown`. Omitted checks count as `unknown`.
- `detail` is for `prepr` only. Even an empty `{}` adds the four checks in the detail table below.
- With no arguments, the CLI reads one UTF-8 JSON document from stdin, up to 65,536 bytes including whitespace. It rejects a BOM, duplicate keys and extra documents.
- Any result, including `repair`, exits with 0. Invalid input, unknown arguments and I/O errors exit with 2 and print only `Invalid workflow.` to stderr. The API throws an `Error` with the same message.
- `stages` is a required array. Each entry requires `stage`; `checks` and `detail` are optional. Pass plain JSON-like data to the API. One invalid stage rejects the whole request without partial results.
- The CLI prints a single JSON object followed by a newline. The API returns the same object: `version` (`"1.0.0"`), `language`, `stages` in input order, overall `kind`, `next` (`{stage, key}` or `null`), suggested `action` and a `notice`.
- Each entry in the output `stages` is an `evaluateChecklist` result as described below. Its own `next` is a key or `null`.

**Limits**

The result only organizes what you reported. It does not run tests, perform a review, check your evidence, grant approval or give permission to execute anything. It does not access the network, your settings or your files, and it stores nothing.

Workflow v1.0.0 is currently available only in the source tree and has not been released. Its version is independent of plugin/core 0.3.0, CLI/MCP 0.4.0 and the config printer 0.5.0, which are unchanged.

The project is now called **pstack Prism** (formerly Compass). The existing CLI and MCP identifier `pstack-compass` and all workflow APIs are unchanged. Keep using the plugin ID `pstack-openclaw` in your OpenClaw configuration.

For a single stage, you can also use the standalone module below or the optional OpenClaw tool `pstack_checklist`. The tool is off by default. Use it only when the user explicitly asks.

## Standalone example · v0.3.0 (unreleased)

Run this from the repository root with Node.js 24 or later. You don't need OpenClaw, a configuration file or an install step.

```sh
node --input-type=module <<'JS'
import { evaluateChecklist } from "pstack-openclaw/core";

const result = evaluateChecklist({
  stage: "design",
  language: "en",
  checks: { goal: "pass", rollback: "fail" }
});
console.log(result.kind, result.next); // repair rollback
console.log(result.action);
JS
```

`evaluateChecklist(args)` validates the input and returns the same object as the tool's `details`: `stage`, `items`, `gaps`, `kind`, `next`, `action` and `notice`. It runs synchronously and throws an `Error` for invalid input. It does not read agent settings or grant access to the tool. The OpenClaw adapter checks the agent ID both when it offers the tool and when the tool runs.

<a id="cli"></a>

## CLI and MCP · v0.4.0 (source checkout only)

Run these examples from the repository root with Node.js 24 or later. The CLI and MCP server use the same core as the **v0.3.0** plugin. They are not bundled in the plugin package, installed globally, or controlled by OpenClaw agent settings. Starting either does not enable the plugin.

~~~sh
export PATH="$PWD/bin:$PATH"
pstack-compass --version
pstack-compass --help
pstack-compass check --stage prepr --language ja
node bin/pstack-compass check --stage design --language en --json
printf '%s\n' '{"stage":"prepr","language":"en","checks":{"tests":"pass"},"detail":{"proof":"fail"}}' | pstack-compass check --stdin --json
~~~

`check` prints a checklist immediately. Japanese is the default; use `--language en` for English. Only `--stdin` reads input: send one complete JSON object and close the stream. Put `stage`, `language`, `checks` and any pre-PR `detail` in that object instead of mixing it with stage or language flags. Add `--json` to either form for the same object as `evaluateChecklist`. The last example recommends repairing `proof`. Exit 0 means the command succeeded, **not** that the checks passed. Invalid usage or input exits 2 with a diagnostic on stderr.

### MCP over stdio

Run `pstack-compass mcp` from a local client. For clients using `mcpServers`, replace the example absolute path below. Make sure the client can find Node.js.

    {
      "mcpServers": {
        "pstack-compass": {
          "command": "node",
          "args": ["/path/to/pstack-compass/bin/pstack-compass", "mcp"]
        }
      }
    }

The server speaks [MCP 2025-06-18](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle) only. Send one UTF-8 JSON-RPC 2.0 message per line, no batches. Use a fresh string or safe integer ID per request. Send `initialize`, check the returned version (disconnect if unsupported), then send `notifications/initialized` without an ID. `ping` works during initialization. `tools/list` exposes only `pstack_checklist`; `tools/call` takes the same JSON input under `params.arguments` with `params.name` set to that tool. Results include localized text and JSON in `structuredContent`. Invalid arguments return a protocol error. Close stdin to stop the server.

Use trusted local clients. The CLI accepts up to 1 MiB per input document; the server accepts up to 1 MiB per line (excluding LF). There is no authentication, HTTP listener or automatic execution. Restrict access in the client and call the tool only on explicit request. Neither interface runs checks or grants approval.

<a id="clients"></a>

## Connect Claude Code or Codex

Connecting a client is optional. `bin/pstack-config` prints a small configuration fragment for you to review and merge by hand. It does not read or change client settings, start the server or use the network. You need Node.js 24 or later and this source checkout; there is nothing to install.

### Claude Code

1. From the root of this checkout, run `node bin/pstack-config claude`.
2. Open `.mcp.json` in the root of the project where you want to use the checklist. If the file does not exist, create it with the printed JSON. If it exists, add only the `pstack-compass` entry inside its existing `mcpServers` object. Keep the other entries, and do not redirect the output over the file.
3. Restart Claude Code in that project. Approve the server only if you have reviewed and trust both the project and the configuration.
4. Run `claude mcp list` in the project to check the connection status. A server awaiting approval is not connected yet.

### Codex

1. From the root of this checkout, run `node bin/pstack-config codex`.
2. Add the printed table to `~/.codex/config.toml`, or to `config.toml` in `CODEX_HOME` if you set it. Keep your other settings. If a `[mcp_servers.pstack-compass]` table already exists, update it instead of adding a second one. This user-level setting applies across your projects.
3. Restart Codex.
4. Run `codex mcp get pstack-compass` to check the saved settings. This does not prove that the server connects; check that the tool is available in a new Codex session.

### Use it

Ask for the checklist explicitly, in either language. For example:

- "Use `pstack_checklist` from pstack-compass to show the design checklist in English."
- 「pstack-compassの`pstack_checklist`を使って、設計のチェックリストを日本語で表示して」

Call the tool only when the user asks for it. This is guidance, not something the server enforces: the client controls access and approval. The tool returns a checklist; it does not run checks or approve work.

### Update or remove

- **Update:** the fragment contains absolute paths. If you move this checkout or change your Node.js installation, print it again and replace the old entry.
- **Remove from Claude Code:** delete only the `pstack-compass` entry from the project's `.mcp.json`, then restart.
- **Remove from Codex:** delete only the `[mcp_servers.pstack-compass]` table from `config.toml`, then restart.

### Privacy and limits

- The absolute paths may reveal your user name or directory names. Check before sharing the output, and do not commit machine-specific paths in `.mcp.json`.
- The server runs locally, but your client may send requests and tool results to its model provider. Check the client's own data settings.
- Keep the checkout in an ordinary Unicode path. Spaces, quotes, `#` and `%` are supported. Configuration is refused if a path contains control characters, the Unicode replacement character or `${`. Not every file system or client version is guaranteed to work.
- **POSIX only:** A checkout is unsupported if any directory name in its real path contains a literal backslash (`\`, U+005C), because Node can reject the ES modules before either `pstack-config` or `pstack-compass` starts. This is unrelated to Windows path separators or backslash escaping in generated configuration. Move the checkout to a path without such a name, then regenerate the configuration and replace your local client entries.
- Versions are separate: the configuration command is 0.5.0, the CLI and MCP server remain 0.4.0, and the OpenClaw plugin remains 0.3.0. Run `node bin/pstack-config --version` to check the configuration command, or `node bin/pstack-config --help` to see its options.

<a id="checks"></a>

## Stages and checks

| `stage` | Keys in `checks`, in order |
| --- | --- |
| `design` | `goal`, `boundary`, `rollback` |
| `diagnosis` | `reproduce`, `isolate`, `counterexample` |
| `review` | `independence`, `risk`, `evidence` |
| `prepr` | `tests`, `review`, `permission` |
| `retro` | `outcome`, `cause`, `prevention` |

Use `pass`, `fail`, or `unknown` for each check. Omitted checks count as `unknown`. The tool lists all non-passing keys in `gaps` in the order above and picks one next action:

- **`repair`**: address the first `fail`.
- **`inspect`**: if nothing failed, investigate the first `unknown`.
- **`recorded`**: all selected checks were reported as `pass`. `next` is `null`. This is **not approval or a readiness decision**.

## Language and detailed pre-PR checks

Guidance is in Japanese by default. Set `"language": "en"` for English or `"language": "ja"` for Japanese at any stage. The labels, advice and notice change; the keys, status codes and decision do not.

> Use pstack_checklist for a detailed pre-PR check in English. Tests, review, permission, revision and the negative control passed. The implementation disagreed with the model. I haven't checked the Lean proof yet.

```json
{
  "stage": "prepr",
  "language": "en",
  "checks": { "tests": "pass", "review": "pass", "permission": "pass" },
  "detail": { "revision": "pass", "match": "fail", "negative": "pass" }
}
```

The result has `gaps: ["proof", "match"]`, `kind: "repair"` and `next: "match"`. Investigate the mismatch without changing the expected results to fit. Once the mismatch is resolved and reported as `pass`, the next step is to inspect the missing proof evidence.

Only add `detail` when the user explicitly requests a detailed `prepr` checklist. Even `"detail": {}` adds four checks after the usual three, in this order:

| Key in `detail` | What you report |
| --- | --- |
| `revision` | The commit and diff to submit match what was verified. |
| `proof` | Lean checked the intended theorems and their axioms were audited. |
| `match` | The implementation and model matched the same pre-set expectations on the same inputs. |
| `negative` | The same check detected a deliberate mistake in an isolated copy. |

Omit `detail` for the original three checks. Do not mix the two sets of keys. Unknown fields, unsupported languages, invalid statuses and `detail` at other stages are rejected. Leave anything without evidence as `unknown`. The tool never runs Lean or inspects your code.

<a id="playbooks"></a>

## pstack playbooks · v1.1.0 (source checkout only)

`bin/pstack-playbook` gives you a checklist for each of the 22 playbooks in [pstack](https://github.com/cursor/plugins/tree/main/pstack). It follows [pstack 0.15.51](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack).

```sh
printf '%s\n' '{"playbook":"bug-fix","language":"en","checks":{"reproduce":"pass","cause":"pass","fix":"pass","verify":"fail"}}' | node bin/pstack-playbook
node bin/pstack-playbook --list en
```

The first command returns `repair` for `verify`. `--list` prints every playbook with its check keys, then pstack's 24 principles and its other skills, each in one line.

- **Input:** `playbook` is required. `language` (`ja` by default, or `en`) and `checks` are optional. Statuses, omitted checks, the decision rule, input limits and exit codes work as in the [workflow](#workflow). The error message is `Invalid playbook.`
- **Conditional steps:** some steps contain an "if". When you have confirmed that such a step does not apply, report `pass`.
- **Output:** `version`, `upstream` (the pstack version and commit), `language`, `playbook`, `title`, `items`, `gaps`, `kind`, `next`, `action` and `notice`. Each item lists the pstack skills to read for that step in `uses`.
- **API:** `evaluatePlaybook(input)` and `listPstack(language)` in `playbook.js` return the same data as objects.

**Which playbooks match a stage**

| Stage | pstack playbooks | pstack skills |
| --- | --- | --- |
| `design` | `feature`, `refactoring`, `prototype`, `multi-phase-plan` | `architect`, `arena` |
| `diagnosis` | `bug-fix`, `perf-issue`, `runtime-forensics`, `trace-forensics` | `how`, `why` |
| `review` | `shipping`, `babysit` | `interrogate`, `blast-radius` |
| `prepr` | `opening-a-pr` | `no-comments`, `technical-writing` |
| `retro` | none | `reflect`, `correct` |

**How this differs from pstack**

- The text is our own short summary in Japanese and English. For the full rules, read pstack itself. Prism does not install or run it.
- Steps that merge, delete or open a PR ask for explicit permission, even where pstack proceeds without asking.
- `uses` is our mapping. It combines the skills a playbook names with the general rules in pstack's `poteto-mode`.
- pstack's model settings, its scripts and the Benny automation pack are not covered.

**Follow a newer pstack**

```sh
git clone https://github.com/cursor/plugins.git ../plugins
node tools/check-upstream.js ../plugins/pstack
```

This compares each pstack skill and playbook with the hashes in `pstack-upstream.json`. It exits with 0 if nothing changed, 1 if something did and 2 on an error. Review each listed file, edit `pstack.js`, then run the same command with `--update` to record the new version. The tests fail if a playbook, principle or skill is missing from `pstack.js`.

<a id="openclaw"></a>

## OpenClaw example

Once the tool is enabled, ask your agent:

> Use pstack_checklist to check my design. The goal is clear, I haven't confirmed the scope, and I don't have a rollback plan. What should I do first?

The agent can pass these arguments to `pstack_checklist`:

```json
{
  "stage": "design",
  "checks": { "goal": "pass", "rollback": "fail" }
}
```

The result includes `kind: "repair"`, `next: "rollback"`, and `gaps: ["boundary", "rollback"]`. The missing rollback plan takes priority over the unconfirmed scope.

## Enable for one agent

Target: OpenClaw `2026.12.21`. The host requires Node.js `>=24.16.0 <25 || >=26.1.0`.

1. Enable the installed plugin in OpenClaw. If you use `plugins.allow`, include `pstack-openclaw`.
2. Set the plugin's own `enabled` flag to `true` and set `allowedAgentId` to the target agent's ID.
3. Allow the optional tool `pstack_checklist` in the target agent's tool policy. If a global tool allowlist applies, it must also permit the tool. Keep existing entries.

Merge this example into your existing configuration. Replace `example-agent` with the actual agent ID.

```json
{
  "plugins": {
    "entries": {
      "pstack-openclaw": {
        "enabled": true,
        "config": {
          "enabled": true,
          "allowedAgentId": "example-agent"
        }
      }
    }
  }
}
```

The ID must be 1–64 characters long. Start with a lowercase ASCII letter or digit. Subsequent characters may also include `_` and `-`. Missing settings, extra plugin configuration keys, or an ID mismatch prevent the tool from being offered.

## Limits and trust

- The tool summarizes what you report. It does not verify evidence, run tests, conduct independent reviews, approve changes, or decide whether to publish.
- It does not access files, use the network, run shell commands, call models, or store history. It does not start work automatically or delegate tasks.
- Agent ID matching limits tool availability. It does not authenticate the sender.
- Plugin code runs in the host process without its own sandbox. Use only trusted code and hosts.

## Disable

Set `plugins.entries.pstack-openclaw.config.enabled` to `false` to stop offering the tool. To disable the entire plugin, set `plugins.entries.pstack-openclaw.enabled` to `false`.

<a id="tests"></a>

## Tests

Run `node --test test*.js` from the repository root. The suites cover the playbook checklists, the upstream check, the evidence report, the workflow API and both sets of README workflow examples, CLI, MCP and configuration-printer subprocesses, the standalone module, the adapter with a mock host, both languages, access checks, special paths and invalid inputs. The suites also cover alignment and synthetic controls for fault detection and review judgment. They do not establish availability on a live Gateway or a connection from a real Claude Code or Codex client.

## Roadmap

- **v0.3:** standalone ES module and OpenClaw adapter with shared validation and decisions.
- **v0.4:** local CLI and MCP stdio server.
- **v0.5:** configuration output for connecting Claude Code and Codex.
- **v1.0.0 · unreleased source:** workflow API and CLI to evaluate selected stages together, from design to retrospective.
- **v1.1.0 · unreleased source:** checklists for the 22 playbooks in pstack 0.15.51, with a check for upstream changes.

## References

This is an independent, unofficial implementation.

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (MIT License) is the source of the playbooks, principles and skills that the v1.1.0 checklists summarize. This project is not affiliated with it.
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack) provided inspiration only. This project is not affiliated with it and reuses none of its code.
