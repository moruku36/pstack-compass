# Evaluating process and fault detection separately

**English** | [日本語](evaluation.ja.md) · [README](../README.md)

This is an experiment plan for pstack Compass, not a claim that Compass improves code or test quality. The plugin remains an opt-in organizer of self-reports; neither a checklist nor a test score grants approval.

## Motivation

In [laiso's December 26, 2026 experiment](https://blog.lai.so/pstack/), Claude Code with Opus 5.5 followed a test-first order in 14/15 runs with pstack and 1/15 without it. In a separate mutation check on one of the tasks, three generated suites per condition were tested against five seeded defects: 5/15 detections with pstack and 9/15 without. Those suite–defect observations are correlated, and one task cannot establish a general difference in detection quality. Following a prescribed sequence is not the same outcome as catching bugs.

## Locked comparison

1. Compare the same bug-fix task with and without Compass. Hold the underlying pstack setting, exact model, harness/configuration, starting revision, issue text, tool access, time and token budgets fixed. Use isolated fresh sessions and worktrees, alternate or randomize arm order, and record seeds where available.
2. Before opening either arm, an evaluator independent of the fixing agent freezes the acceptance cases, the intended defect and one or more distinct, non-equivalent seeded defects. Keep these additional fault cases separate from the agent's worktree and instructions. Start with a small matched pilot; publish the number of tasks and repetitions before running it.
3. Record the first production-code edit and the first regression test failure for the intended reason from execution evidence, not checklist claims. A test written and demonstrated to fail after the fix is a useful retrospective check but is not test-first.
4. Independently verify that the delivered fix satisfies the original acceptance cases. Without changing its generated tests, run those same tests on the clean fixed revision, the version with the intended defect restored, and a separate copy for each additional seeded defect. Do not apply mutations cumulatively. Keep the exact commands, revisions, test cases and exit status or assertion evidence.
5. Count an additional defect as detected only when a test passes on the clean version and fails for the intended behavioral difference on that mutant. A crash, no tests, skips, timeout or unrelated setup failure is not evidence of detection; record it as unknown or invalid. Record clean-control failures separately. Exclude equivalent or invalid mutations according to the frozen oracle, not after seeing a preferred arm's results.

## Report two outcomes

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

## Limits

The plan and synthetic control do not change the checklist, evidence input schema, merge requirements, permissions or runtime behavior. See [evidence reporting](evidence.md) for the existing revision-bound summary and its limits. Do not use these observations or exit codes to automate approvals.
