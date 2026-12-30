# pstack Prism · Align intent and evidence

**English** | [日本語](alignment.ja.md) · [README](../README.md)

The new optional alignment mode connects three ideas: durable design principles, measurable project goals, and empirical comparison. Inspired by [Lauren Tan's December 28 post (mirror)](https://www.xitter.cf/poteto/status/2137630422595231887) and [December 29 follow-up (mirror)](https://www.teapawt.org/poteto/status/2137749795133354178). This is an independent interpretation, not an official pstack implementation or a claim about the author's unpublished system.

Unlike the existing checklist, the mode calculates whether **reported measurements agree with a separately locked contract**. It does not run the measurements, authenticate evidence, grant approvals, or enable agent execution.

## Try it (Node.js 24+, no install)

```sh
node bin/pstack-alignment --fingerprint < examples/alignment-contract.json
node bin/pstack-alignment < examples/alignment.json
node --test test-alignment.js
```

The example uses **fictional** commit and artifact hashes and measurements. It reports `recorded` for a fixed regression control and a p95 latency reduction from 100 to 80 ms, with a maximum target of 80 ms and minimum improvement of 20 ms. It demonstrates the interface, not a real performance result. To experiment, copy the example to a separate file. If you change the goal without changing the independently retained lock, the result is `repair`.

## Three layers

1. **Design principles:** define a concrete pass/fail observation for each non-negotiable principle (e.g. the original acceptance control passes, no unauthorized outbound request is observed). Give each a stable ID and a digest of a fixed observation method. A failed principle vetoes a successful metric. Broad prose still requires human interpretation; the boolean observation only covers the specified check.
2. **Project goals:** state metric, unit, threshold, direction, and optionally minimum improvement before work. A metric can be configured as `at_least`, `at_most`, or `equal`. Optional `minImprovement` is non-negative and only available for directional comparisons.
3. **Empirical research:** retain the starting revision and compare baseline and target revisions using the same frozen measurement method. Record measured integers, outcome, and artifact digests. A missing observation, a test that never ran, an error, or a different method/revision cannot become a pass.

## Lock and collect

- Before any implementation or measurement, a responsible person reviews the contract and method, hashes the method files, runs `--fingerprint`, and retains the contract and printed hash **outside the fixing agent's editable state**. Hashes are SHA-256 lowercase hex (64 digits). A changed method, description, goal, principle, or array order changes the contract hash; whitespace and JSON object-key order do not.
- Run the actual fixed measurement on a clean baseline and target checkout separately. Capture original output and compute the artifact digest outside the tool. Example shells: `sha256sum result.json` (Linux), `shasum -a 256 result.json` (macOS), or PowerShell `Get-FileHash result.json -Algorithm SHA256`. The tool does not read files or verify their content.
- Provide the retained digest as `lockedContractSha256`, the candidate commit as `targetRevision`, and the originally measured contract digest as `evidence.contractSha256`. Do not recompute and overwrite the lock after observing the result. A different contract requires a new review and a new experiment. A revision change requires fresh measurements.

## JSON input

Use a single strict UTF-8 JSON document (64 KiB maximum; duplicate keys, BOM, unknown fields, and non-plain integer tokens are rejected). See the complete [contract](../examples/alignment-contract.json) and [report](../examples/alignment.json).

| Object | Required fields |
|---|---|
| Contract | `version: 1`, `baselineRevision` (40 lowercase hex), `principles` and `goals` (1–32 each, unique IDs across both) |
| Principle | `id`, `description`, `expected` (boolean), `methodSha256` |
| Goal | `id`, `description`, `unit`, `operator`, `target`, `methodSha256`; optional `minImprovement` |
| Evaluation | `contract`, `lockedContractSha256`, `targetRevision`; optional `language` (`ja` default / `en`), `evidence` |
| Evidence | `contractSha256`; optional `principles` (entries `id` + `observation`), `goals` (entries `id` + optional `baseline` and `candidate`) |
| Observation | `revision`, `methodSha256`, `outcome`: `measured` requires `artifactSha256` and `value`; `error` requires artifact hash and no value; `not-run` has neither. Principle value is boolean; goal value is integer. |

IDs are lowercase ASCII starting with a letter (maximum 48 characters); descriptions up to 240 characters, units up to 32. Values are signed plain integers in ±1,000,000,000; use scaled units (e.g. microseconds) for precision. For `at_most`, improvement = baseline − candidate; for `at_least`, candidate − baseline. Both the actual threshold and prescribed minimum improvement must hold. `equal` checks exact equality. Goal observations use the fixed baseline revision and a distinct target revision.

## Decisions and limits

- Exit 0, `recorded`: the submitted observations meet the locked criteria. **Not approval.**
- Exit 1, `repair`: contract, revision or method mismatch, failed measurement, missed goal or violated principle. The first failure wins over missing evidence; no superseded goal may quietly pass.
- Exit 1, `inspect`: no failure was detected but evidence was absent or not run.
- Exit 2: invalid document / arguments / I/O. One fixed error; no raw input or underlying errors are echoed.

The output is a local JSON summary with one next item and stable reason codes. Hashes supplied by an agent are claims, not verification of their preimages. The tool cannot prevent someone who changes both the trusted lock and evidence, fabricates a measurement, chooses a weak oracle, or systematically biases sampling. Retain the lock independently, check artifacts, and use the [independent fault-detection evaluation](evaluation.md) and [revision-bound evidence report](evidence.md) as separate checks. Existing workflow, playbooks, MCP, approvals, and runtime are unchanged.
