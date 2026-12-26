# pstack Compass

**English** | [日本語](README.ja.md)

The project is now called **pstack Compass**. Keep using the plugin ID `pstack-openclaw` in your OpenClaw configuration.

**What should I check next?** Compass turns three self-reported checks (seven for a detailed pre-PR check) into one suggested next action. Use the standalone JavaScript module or the optional OpenClaw tool `pstack_checklist`. The tool is off by default. Use it only when the user explicitly asks.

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

## Roadmap

- **v0.3:** standalone ES module and OpenClaw adapter with shared validation and decisions.
- **v0.4 · this checkout, unreleased:** local CLI and MCP stdio server.

The following are plans, **not implemented** in this version:

- **v0.5:** integrate with Claude Code and Codex.
- **v1.0:** support development quality checks across tools and workflows, from design to retrospectives.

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

## Tests

Run `node --test test.js test-v02.js test-v03.js test-v04.js` from the repository root. The suites cover CLI and MCP subprocesses, the standalone module, the adapter with a mock host, both languages, access checks and invalid inputs. They do not establish availability on a live Gateway.

## Contributors

**Maintainer:** [@moruku36](https://github.com/moruku36)

AI tools and agents used in development:

- **Kurotchi (OpenClaw)** coordinated development, reviewed test results, and prepared pull requests.
- **Claude Code (Claude Opus 5.6)** wrote the plugin, CLI, MCP server, tests, and Lean proofs.
- **OpenAI Codex** assisted with code review, verification, and documentation.

## References

This is an independent, unofficial implementation.

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack) provided inspiration only. This project is not affiliated with it and reuses none of its code.
