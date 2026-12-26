# pstack-openclaw

**English** | [日本語](README.ja.md)

**What should I check next?** `pstack_checklist` is an optional OpenClaw tool (v0.1.0) that takes three self-reported checks for one stage of development and suggests one next action. It returns Japanese guidance and structured results with English keys.

## Example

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
- **`recorded`**: all three checks were reported as `pass`. `next` is `null`. This is **not approval or a readiness decision**.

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

Run `node --test test.js` from the repository root. No extra dependencies or plugin activation are needed. The tests use a mock host to check registration, access rules, invalid inputs, and all 27 status combinations for each of the five stages. They do not establish availability on a live Gateway.

## References

This is an independent, unofficial implementation.

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack) provided inspiration only. This project is not affiliated with it and reuses none of its code.
