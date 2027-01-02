# pstack Prism

**English** | [日本語](README.ja.md)

Formerly pstack Compass. Existing CLI and MCP identifiers remain compatible.

Choose any of five stages—design, diagnosis, review, pre-PR and retrospective—and get **one next step** based on your checks.

Prism organizes what you report. It does not run tests, review code or approve changes.

## Quick start

**Workflow v1.0.0** · Unreleased, source only. Run from the repository root with Node.js 24+. No installation or AI connection needed.

```sh
node bin/pstack-workflow --version
node bin/pstack-workflow --help
printf '%s\n' '{"language":"en","stages":[{"stage":"design","checks":{"goal":"pass"}},{"stage":"prepr","checks":{"tests":"pass","review":"fail"}}]}' | node bin/pstack-workflow
```

The result is `repair` for `prepr → review`: the failed review takes priority over the unanswered design checks.

If nothing failed, Prism points to the first unknown check (`inspect`). If every check is reported as passing, it returns `recorded` with no next item.

<details>
<summary>Use the JavaScript API</summary>

```sh
node --input-type=module -e '
import { evaluateWorkflow } from "./workflow.js";

const { kind, next } = evaluateWorkflow({
  language: "en",
  stages: [
    { stage: "design", checks: { goal: "pass", boundary: "pass", rollback: "pass" } },
    { stage: "diagnosis", checks: { reproduce: "pass" } },
  ],
});
console.log(kind, next.stage, next.key);
'
```

This prints `inspect diagnosis isolate`.

</details>

## Check a pstack playbook

**Playbook v1.1.0** covers the 22 playbooks, 24 principles and other skills in [pstack 0.15.51](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack). Report the steps of one playbook and get the next one to work on, with the pstack skills to read for it.

```sh
node bin/pstack-playbook --list en
printf '%s\n' '{"playbook":"bug-fix","language":"en","checks":{"reproduce":"pass"}}' | node bin/pstack-playbook
```

The second command returns `inspect` for `cause`.

## Align goals, principles and measurements

**Alignment v1.0.0** · Optional, source only. Compare reported measurements against a separately locked contract, without running tests or granting approval.

```sh
node bin/pstack-alignment --fingerprint < examples/alignment-contract.json
node bin/pstack-alignment < examples/alignment.json
```

See the [alignment guide](docs/alignment.md) for the fictional example, contract and limits.

## Evaluate agent judgment

These optional, source-only evaluators separate quality of decisions from checklist compliance and test outcomes. Neither calls a model nor approves a change.

- **Review judgment:** compare legitimate and unnecessary review comments, separating acceptance, actual edits and independent verification.
- **Approval evidence:** compare decisions from fixed reference facts with decisions after extracting evidence from source text. Separate extraction mismatches, rule-application errors, unsupported quotes, false approvals and missed approvals.

```sh
node bin/pstack-review-evaluation < examples/review-evaluation.json
node bin/pstack-approval-evaluation --prepare extractFromSource < examples/approval-contract.json
node bin/pstack-approval-evaluation < examples/approval-evaluation.json
```

The fictional approval example deliberately contains mistakes. See the [evaluation guide](docs/evaluation.md#approval-evidence-separate-extraction-from-rule-application) for paired trial packets, locked contracts, meanings of results, and limitations.

## Guides

- [pstack playbooks, and how to follow a newer pstack](docs/guide.md#playbooks)
- [Stages, check keys and detailed pre-PR checks](docs/guide.md#checks)
- [Workflow API, JSON and exit codes](docs/guide.md#workflow)
- [Pre-PR evidence report with pytest and Lean results](docs/evidence.md)
- [Evaluate process, fault detection, review judgment and approval evidence separately](docs/evaluation.md)
- [Single-stage CLI and MCP server](docs/guide.md#cli)
- [Connect or disconnect Claude Code and Codex](docs/guide.md#clients)
- [OpenClaw plugin setup](docs/guide.md#openclaw)
- [Tests, roadmap and references](docs/guide.md#tests)

## Contributors

**Maintainer:** [@moruku36](https://github.com/moruku36)

- **Claude (Claude Code · Opus 5.6)** implemented the workflow API and CLI and wrote tests and Lean proofs.
- **Kurotchi (OpenClaw)** coordinated development, reviewed test results, and prepared pull requests.
- **OpenAI Codex** assisted with code review, verification, and documentation.

An independent, unofficial implementation inspired by [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack). The playbook checklists summarize [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (MIT License).
