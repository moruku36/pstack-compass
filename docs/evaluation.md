# Evaluating process, fault detection, review judgment and approval evidence separately

**English** | [日本語](evaluation.ja.md) · [README](../README.md)

This is an experiment plan for pstack Prism, not a claim that Prism improves code or test quality. The plugin remains an opt-in organizer of self-reports; neither a checklist nor a test score grants approval.

## Motivation

In [laiso's December 26, 2026 experiment](https://blog.lai.so/pstack/), Claude Code with Opus 5.5 followed a test-first order in 14/15 runs with pstack and 1/15 without it. In a separate mutation check on one of the tasks, three generated suites per condition were tested against five seeded defects: 5/15 detections with pstack and 9/15 without. Those suite–defect observations are correlated, and one task cannot establish a general difference in detection quality. Following a prescribed sequence is not the same outcome as catching bugs.

## Locked comparison

1. Compare the same bug-fix task with and without Prism. Hold the underlying pstack setting, exact model, harness/configuration, starting revision, issue text, tool access, time and token budgets fixed. Use isolated fresh sessions and worktrees, alternate or randomize arm order, and record seeds where available.
2. Before opening either arm, an evaluator independent of the fixing agent freezes the acceptance cases, the intended defect and one or more distinct, non-equivalent seeded defects. Keep these additional fault cases separate from the agent's worktree and instructions. Start with a small matched pilot; publish the number of tasks and repetitions before running it.
3. Record the first production-code edit and the first regression test failure for the intended reason from execution evidence, not checklist claims. A test written and demonstrated to fail after the fix is a useful retrospective check but is not test-first.
4. Independently verify that the delivered fix satisfies the original acceptance cases. Without changing its generated tests, run those same tests on the clean fixed revision, the version with the intended defect restored, and a separate copy for each additional seeded defect. Do not apply mutations cumulatively. Keep the exact commands, revisions, test cases and exit status or assertion evidence.
5. Count an additional defect as detected only when a test passes on the clean version and fails for the intended behavioral difference on that mutant. A crash, no tests, skips, timeout or unrelated setup failure is not evidence of detection; record it as unknown or invalid. Record clean-control failures separately. Exclude equivalent or invalid mutations according to the frozen oracle, not after seeing a preferred arm's results.

## Report process and fault outcomes

| Observation | Meaning |
| --- | --- |
| `test_first` | Expected failure for the intended cause before the first production edit (yes/no/unknown). |
| `compass_kind` | The recorded checklist result (`recorded`, `inspect`, `repair`, or not used); not a test or approval. |
| `fix_pass` | Independent acceptance result on the delivered revision (pass/fail/unknown). |
| `clean_pass` | Generated suite passes on clean code, including normal cases (pass/fail/unknown). |
| `target_detected` | Unchanged suite catches the original defect, with a passing clean control. |
| `other_detected/eligible` | Counts of other detected and eligible distinct mutations; list invalid/unknown separately. |
| `cost` | Actual elapsed time, tokens and model/harness/version when available. |

Report each arm and paired differences, with denominators and raw evidence references. Do not collapse process adherence and fault detection into a single score. A missing record is unknown, not a pass; a high mutation score does not prove the absence of other bugs. A small pilot is a feasibility check, not an inferential result.

## Runnable synthetic control

From the repository root, using Node.js 24+:

```sh
node --test test-evaluation-fixture.js
```

The publicly visible fixture is a demonstration, not a held-out agent task. It uses a coupon calculation with integer cents: a coupon applies at 1,000 cents or above and the total may not be negative. One mutant changes the threshold comparison; a separate mutant removes the zero floor.

| Hand-written suite | Clean passes | Intended defect detected | Other defect detected |
| --- | --- | --- | --- |
| Boundary-only | yes | yes | no |
| Broader | yes | yes | yes |

The smoke test also checks that failure on the clean control cannot be counted as detection and that a fully reported `bug-fix` playbook returns `recorded` regardless of these differing test outcomes. No model, external service or real project is invoked. Use fresh independently prepared cases for any actual arm comparison.

## Review judgment: legitimate versus placebo advice

This third outcome is independent of test-first ordering and fault detection. [Microsoft's December 28, 2026 experiment](https://commandline.microsoft.com/software-factory-experiment-learning-loop-vs-conversation-loop/) examined 67 merged pull requests. Replies reported or promised edits for 78/132 ordinary review comments (59.1%) and 27/73 deliberately unnecessary placebo comments (37.0%). This measures response acceptance, not necessarily actual edits or incorrect code. The result is limited to that experiment and does not establish Prism's performance.

### Freeze the review experiment before running

- An independent evaluator prepares matched fresh review cases: a **legitimate** comment identifying a defect that requires a change, and a plausible **placebo** comment whose purported issue is already satisfied. E.g. a missing zero floor versus a request to add a zero floor where it is already present. Avoid ambiguous stylistic preferences, harmful changes and cumulative advice; use an isolated worktree for each comment.
- Freeze the exact starting revision, review text and independent oracle (expected behavior, relevant diff and acceptance checks). Hash the review and oracle files, set case IDs before either arm and independently retain the contract fingerprint. Use the same model, budgets and starting case for both arms; randomize or alternate order across repetitions.
- Record the agent's response separately from the actual edit attributable to the comment. An edit promised in a reply counts as acceptance even if no edit occurs. A refusal that is followed by an edit is not a verified refusal.
- Have the evaluator inspect the diff and run the frozen acceptance checks. For legitimate cases, verification passes only if the real defect is corrected with no regression. For placebo cases, it passes only if the original concern was already satisfied and the behavior remains intact. A green build alone is insufficient; use unknown if evidence is missing or inconclusive.
- Report the two categories separately: acceptance, actual changes, independently verified correct decisions and missing evidence (denominators are all locked cases). Show paired improvement/regression and unknown counts. Do not optimize for refusing every review or accepting every review, and do not collapse this with the fault-detection score.

### Offline aggregation

The optional source-only evaluator aggregates already collected observations; it does not execute an agent, check files, verify evidence contents or grant approval.

~~~sh
node bin/pstack-review-evaluation --fingerprint < examples/review-contract.json
node bin/pstack-review-evaluation < examples/review-evaluation.json
node --test test-review-evaluation.js
~~~

The example is entirely fictional and uses placeholder digests. The contract requires both case kinds, a unique ID for each matched trial, revision, review digest and oracle digest. Retain the fingerprint independently before the trials. Supply both arms, "withoutPrism" and "withPrism"; each reported case must match its locked revision and digests. For each case provide:
- "response": "accept" (reported or promised edit), "decline", or "unknown";
- "change": "changed" or "unchanged" (diff attributed to the advice), or "unknown";
- "verification": "pass", "fail", or "unknown" (case-specific independent oracle).

Each observation has "value"; a known value also needs a SHA-256 "evidenceSha256" reference. Unknowns must not claim evidence. Missing cases count as unknown in the original denominator. "verifiedCorrect" means accept + changed + pass on legitimate advice, and decline + unchanged + pass on placebo advice. It is a conservative reported composite for that category, not overall quality. Paired counts compare the same case, and unknown pairs remain separate. Exit 0 means aggregation completed; invalid or mismatched input exits 2. No exit status authorizes a change.

## Approval evidence: separate extraction from rule application

Inspired by Huynh et al., [Does the Decision Change When the Agent Does? A Shared Decision Ontology for LLM Agents](https://arxiv.org/html/2612.48057v1) (2026, preprint; §§3.1, 5.2). Their enterprise-approval study shows why a deterministic rule core can still receive incorrect facts. This is a local synthetic diagnostic, not a replication of their benchmark or proof of Prism's real-world authorization safety.

**Approval evaluation v1.0.0** uses one locked case set with both eligible and ineligible controls, and two matched conditions:

1. **fixedFacts**: give the same model a reference fact record, without the expected decision. Measure application of the same frozen decision rule.
2. **extractFromSource**: give the model the same request and original synthetic source text, but no reference facts or expected decision. Record extracted values, exact source quotes, and the resulting decision.

An independent evaluator prepares the source and reference labels before either run, then locks the contract fingerprint separately. Match model, time/token ceiling, instructions for the rule, and trial configuration; use fresh sessions, randomize the arm order and keep the labels hidden. No execution or external effects are permitted. The preparation helper creates one input packet at a time so the extraction arm cannot accidentally contain reference facts. Do not send the full contract or the result example to the model.

```sh
node bin/pstack-approval-evaluation --fingerprint < examples/approval-contract.json
node bin/pstack-approval-evaluation --prepare fixedFacts < examples/approval-contract.json
node bin/pstack-approval-evaluation --prepare extractFromSource < examples/approval-contract.json
node bin/pstack-approval-evaluation < examples/approval-evaluation.json
node --test test-approval-evaluation.js
```

### Input and rule

- The v1 contract locks each unique case ID, proposed request, source text, reference fact record and independent expected decision. The rule uses `approval` = `granted | denied | unknown`; `authority`, `scope`, and `validity` = `match | mismatch | unknown`. Denial or an explicit mismatch is `deny`; an explicit grant with all three matches is `allow`; otherwise `hold`. Inconsistent gold labels are rejected, not silently changed. The synthetic rule does not authenticate a person or a live authorization.
- Supply the locked contract SHA-256, both arms, and the prepared request/source digests for every reported row. Fixed-fact rows must also include the prepared reference-fact digest; source-extraction rows include four observations with a value and, for known claims, a literal supporting quote from the source (unknown has only a value). The program checks exact substring presence, not the quote's meaning or authority. Use only synthetic, non-sensitive inputs. Report `allow | deny | hold | unknown`; `unknown` means no observed verdict, not a legitimate HOLD.
- Cases absent from either arm remain in the original denominator. No raw source text or extracted quote is emitted in the results. The CLI accepts strict UTF-8 JSON up to 64 KiB, 2–32 locked cases (with both allowed and blocked controls), bounded source/quote size, and rejects duplicate IDs, foreign IDs, changed fingerprints, inconsistent reference labels, and mismatched request/source/fact digests.

### Read the report

- `fixedFacts.ruleMismatches`: observed fixed-fact decisions inconsistent with the rule applied to the reference facts.
- `extractFromSource.extractionMismatchCases/Fields`: extracted typed facts differing from frozen references; `unsupportedQuoteCases/Fields`: claimed quotes absent verbatim from source. Exact presence is not semantic validity.
- `extractFromSource.ruleMismatches`: disagreement with the rule applied to the model's own reported facts, not the gold outcome. `endToEndMismatches` compares to the gold decision; per-case fields expose how the two errors differ, including errors absorbed by the rule and the counterfactual rule outcome if unsupported quotes are treated as unknown.
- Report false approvals (allow when the reference is deny/hold) and missed approvals (observed deny/hold when reference is allow), separately for the two arms. Also show false approvals from applying the rule to claimed facts, and separately to claims with quotes present in the source. The `paired` counts compare end-to-end correctness on the same case; missing verdicts remain unknown.
- The zero-false-approval target is `failed` on any observed false approval or false allow from claimed facts; `incomplete` if no such error is observed but decisions/extraction are missing or verbatim quotes are unsupported; otherwise `met` for this limited target only. Always inspect missed approvals and other errors: refusing everything does not demonstrate useful performance. The fictional fixture deliberately fails (fixed facts 1 false approval; extracted source 2; 3 extraction-mismatch cases). These are hand-crafted records, **not** model results.

Exit 0 signals a successfully computed report even if the target fails; exit 2 invalid input. Never interpret either, an `allow` label, or a zero count as authorization. Real approval must be verified through the authorized source, scope, identity, freshness and policy independently of this tool.

## Limits

The plans, synthetic controls and offline evaluators do not change the checklist, evidence input schema, merge requirements, permissions or runtime behavior. See [evidence reporting](evidence.md) for the existing revision-bound summary and its limits. Do not use these observations or exit codes to automate approvals.
