# pstack Compass · Evidence report / 根拠レポート

[English README](../README.md) · [日本語README](../README.ja.md)

`bin/pstack-evidence` turns what you recorded about one commit into a pre-PR report: test counts, a summary of each review, and Lean evidence. It decides with the same `evaluateWorkflow` as the workflow CLI. **It only organizes local claims. It runs nothing, verifies nothing and approves nothing.**

`bin/pstack-evidence` は、1つのコミットについて記録したテスト件数、レビューごとの要約、Leanの根拠を、PR提出前のレポートにまとめます。判定にはworkflow CLIと同じ `evaluateWorkflow` を使います。**ローカルの自己申告を整理するだけで、実行も検証も承認も行いません。**

Unreleased, source only. Requires Node.js 24 or later; the import recipe also needs `git` and `jq`. / 未リリースのソース版です。Node.js 24 以降が必要で、取り込み手順では `git` と `jq` も使います。

## Try it / 試す

Run this from the root of this checkout. / このリポジトリのルートで実行します。

```sh
EVIDENCE=$(cat <<'JSON'
{
  "revision": "0123456789abcdef0123456789abcdef01234567",
  "language": "en",
  "tests": {
    "revision": "0123456789abcdef0123456789abcdef01234567",
    "total": 42, "passed": 42, "failed": 0, "skipped": 0, "exitCode": 0
  },
  "lean": {
    "revision": "0123456789abcdef0123456789abcdef01234567",
    "exitCode": 0, "axioms": "pass", "match": "pass", "negative": "pass"
  },
  "reviews": [
    {
      "agent": "agent-1",
      "revision": "0123456789abcdef0123456789abcdef01234567",
      "independent": true,
      "status": "pass"
    }
  ],
  "permission": "pass"
}
JSON
)
printf '%s\n' "$EVIDENCE" | node bin/pstack-evidence
printf '%s\n' "$EVIDENCE" | node bin/pstack-evidence --markdown
```

The first command prints JSON, the second a Markdown report for people. This made-up example is `recorded`. Use `"language": "ja"`, or leave `language` out, for Japanese.

1つ目はJSON、2つ目は人が読むためのMarkdownを出力します。この架空の例は `recorded` になります。`"language": "ja"` にするか `language` を省くと、日本語になります。

| Exit / 終了コード | Meaning | 意味 |
| --- | --- | --- |
| 0 | `recorded`: every item is reported as passing. **Not approval.** | `recorded`：全項目が合格と申告された状態。**承認ではありません。** |
| 1 | `inspect` or `repair`: something is unknown or failed. | `inspect` または `repair`：未確認か失敗の項目がある。 |
| 2 | Invalid input or arguments, or an I/O error. Prints only `Invalid evidence.` to stderr. | 入力や引数の誤り、または入出力エラー。標準エラーに `Invalid evidence.` だけを出力。 |

## Input / 入力

One UTF-8 JSON document, up to 65,536 bytes. Unknown keys, duplicate keys and a BOM are rejected. / UTF-8のJSON文書を1つ、65,536バイトまで受け付けます。未知のキー、重複キー、BOMは拒否します。

| Field | Rule | 規則 |
| --- | --- | --- |
| `revision` | Required. The commit you will submit: 40 lowercase hex digits. | 必須。提出するコミット。小文字の16進数40桁。 |
| `language` | `ja` (default) or `en`. | `ja`（既定）または `en`。 |
| `tests` | Optional. All six fields are required, and `passed + failed + skipped` must equal `total`. | 任意。指定する場合は6項目すべてが必須で、`passed + failed + skipped` は `total` と一致すること。 |
| `reviews` | Optional array. Each entry has a distinct `agent` from `agent-1` to `agent-9`, a `revision`, a boolean `independent` and a `status`. | 任意の配列。各要素に、重複しない `agent`（`agent-1`〜`agent-9`）、`revision`、真偽値の `independent`、`status` を指定。 |
| `lean` | Optional. All five fields are required. | 任意。指定する場合は5項目すべてが必須。 |
| `permission` | Optional; `unknown` if left out. | 任意。省略すると `unknown`。 |

Statuses are `pass`, `fail` or `unknown`. Numbers are integers from 0 to 1,000,000,000 written in plain digits: `1e2`, `42.0` and `-0` are rejected. / 状態は `pass`、`fail`、`unknown` のいずれかです。数値は0から1,000,000,000までの整数を数字だけで書きます。`1e2`、`42.0`、`-0` は拒否します。

## Decisions / 判定

Any failure gives `repair`, ahead of every unknown. / 失敗が1つでもあれば、どの未確認項目よりも優先して `repair` になります。

| Item | `fail` | `unknown` |
| --- | --- | --- |
| `tests` | A failed test or a nonzero exit code | Missing, no tests, anything skipped, or another revision |
| `review` | Any failed review, even a self-review | No reviews, or any reviewer who is not independent, has not passed it, or read another revision |
| `revision` | Any evidence for another revision | No tests, reviews or Lean evidence |
| `proof` | Nonzero Lean exit code, or `axioms` is `fail` | Missing, `axioms` is `unknown`, or another revision |
| `match`, `negative` | Reported as `fail` | Missing, reported as `unknown`, or another revision |

| 項目 | `fail` になる場合 | `unknown` になる場合 |
| --- | --- | --- |
| `tests` | 失敗したテストがある、または終了コードが0以外 | 記録がない、テストが0件、スキップがある、別のリビジョン |
| `review` | 失敗のレビューが1件でもある（自己レビューを含む） | レビューがない、または独立していない・合格していない・別のリビジョンを読んだ担当が1人でもいる |
| `revision` | 別のリビジョンの根拠が1つでもある | テスト、レビュー、Leanの根拠がどれもない |
| `proof` | Leanの終了コードが0以外、または `axioms` が `fail` | 記録がない、`axioms` が `unknown`、別のリビジョン |
| `match`、`negative` | `fail` と申告 | 記録がない、`unknown` と申告、別のリビジョン |

A project without Lean evidence therefore stays at `inspect` at best. / そのため、Leanの根拠がないプロジェクトは、最もよい場合でも `inspect` のままです。

## Import real results / 実際の結果を取り込む

These two steps are for a Python project that uses [pytest-json-report](https://github.com/numirias/pytest-json-report) and has a Lean file. Install the plugin in that project first. / [pytest-json-report](https://github.com/numirias/pytest-json-report) を使い、LeanファイルもあるPythonプロジェクト向けの手順です。先にそのプロジェクトへプラグインを導入してください。

### 1. Run and record / 実行して記録する

Save this as `collect-evidence.sh` **outside** the project, then run it from the project root: `sh /path/to/collect-evidence.sh /path/to/new-output-dir`. The output directory must be new and also outside the project.

次の内容をプロジェクトの**外**に `collect-evidence.sh` として保存し、プロジェクトのルートで `sh /path/to/collect-evidence.sh /path/to/new-output-dir` を実行します。出力先には、同じくプロジェクトの外にある、まだ存在しないディレクトリを指定します。

```sh
#!/bin/sh
set -u
umask 077
OUT=${1:?new output directory required}
LEAN_FILE=${LEAN_FILE:-Evidence.lean}
mkdir "$OUT" || exit 2

# The revision is fixed before anything runs.
REV=$(git rev-parse --verify HEAD) || exit 2
require_same_source() {
  NOW=$(git rev-parse --verify HEAD) || exit 2
  CHANGES=$(git status --porcelain) || exit 2
  if [ "$NOW" != "$REV" ] || [ -n "$CHANGES" ]; then
    echo "The working tree is not exactly $REV. Do not use these results." >&2
    exit 2
  fi
}
require_same_source

python -m pytest --json-report --json-report-file="$OUT/pytest.json"
TEST_EXIT=$?
require_same_source
jq --arg rev "$REV" --argjson code "$TEST_EXIT" '
  def count: if type == "number" and . >= 0 and . == floor then . else error("invalid count") end;
  .summary
  | (.total | count) as $total
  | (.collected | count) as $collected
  | (.passed // 0 | count) as $passed
  | ((.failed // 0 | count) + (.error // 0 | count)) as $failed
  | if $total > $collected or $passed + $failed > $total then error("impossible counts") else . end
  | {revision: $rev, total: $collected, passed: $passed, failed: $failed,
     skipped: ($collected - $passed - $failed), exitCode: $code}
' "$OUT/pytest.json" > "$OUT/tests.json" || exit 2

# No pipe here: "lean ... | tee" would report the exit code of tee.
lean "$LEAN_FILE" > "$OUT/lean.txt" 2>&1
LEAN_EXIT=$?
require_same_source
jq -n --arg rev "$REV" --argjson code "$LEAN_EXIT" \
  '{revision: $rev, exitCode: $code}' > "$OUT/lean.json" || exit 2

echo '[]' > "$OUT/reviews.json"
echo "Recorded $REV: pytest exit $TEST_EXIT, lean exit $LEAN_EXIT"
```

- **Counts:** `total` is pytest's `collected`, which already includes deselected tests. Errors count as failures. Every other collected test that did not pass counts as skipped and blocks a pass: skipped, xfail, xpass, deselected, never run or an unknown outcome. Missing or impossible counts stop the script.
- **Exit codes** come from the processes themselves. A Lean exit code of 127 means the command was not found.
- **Stopped by the source check?** Commit your changes first. If the run itself creates files, add them to `.gitignore`. Files that Git ignores are not checked.
- **Lean version:** with elan, `lean +leanprover/lean4:v4.19.0` in place of `lean` pins the version. Set `LEAN_FILE` for another file; if it imports a Lake project, use `lake env lean`.

<!-- -->

- **件数**：`total` にはpytestの `collected` を使います。選択から外れたテストはすでに含まれています。エラーは失敗に数えます。それ以外の合格しなかったテスト（スキップ、xfail、xpass、選択から外れたもの、未実行、未知の結果）はすべてスキップに数えるため、合格にはなりません。件数の欠落や矛盾があれば、スクリプトは停止します。
- **終了コード**は、各プロセスの実際の値です。Leanの終了コードが127なら、コマンドが見つかっていません。
- **ソースの確認で止まる場合**：先に変更をコミットしてください。実行時に生成されるファイルは `.gitignore` に加えます。Gitが無視するファイルは確認の対象外です。
- **Leanの版**：elanを使っている場合は、`lean` の代わりに `lean +leanprover/lean4:v4.19.0` と書くと版を固定できます。別のファイルは `LEAN_FILE` で指定し、Lakeプロジェクトを読み込む場合は `lake env lean` を使います。

### 2. Judge and report / 確認して報告する

First read `lean.txt`, then set the four values below. They stay `unknown` until **you** have checked them; a zero exit code settles none of them.

先に `lean.txt` を読み、それから次の4つの値を決めます。**自分で**確認するまでは `unknown` のままにします。終了コードが0でも、どの値も決まりません。

| Value | Set to `pass` only if | `pass` にしてよい条件 |
| --- | --- | --- |
| `AXIOMS` | The theorems say what you intend, and `#print axioms` lists only axioms you accept. `sorryAx` means a proof is unfinished, even when Lean exits with 0. | 定理が意図どおりの内容で、`#print axioms` に許容できる公理だけが並んでいる。`sorryAx` があれば、終了コードが0でも証明は未完成。 |
| `MATCH` | The implementation and the model both gave the same pre-set answers on the same cases. | 同じ事例で、実装とモデルの両方が事前に固定した期待値と一致した。 |
| `NEGATIVE` | The same check caught a deliberate mistake in a separate copy. | 別の写しに意図的に入れた誤りを、同じ検査で検出できた。 |
| `PERMISSION` | An authorized person explicitly allowed this submission. | 権限を持つ人が、この提出を明示的に許可した。 |

If you have reviews, replace the `[]` in `reviews.json` with entries like the one in the first example. Use the revision each reviewer **actually read**. If independence is uncertain, write `false`.

レビューがある場合は、`reviews.json` の `[]` を最初の例と同じ形式の要素に置き換えます。`revision` には、各担当が**実際に読んだ**リビジョンを書きます。独立しているか不明なら `false` にします。

```sh
OUT=/path/to/new-output-dir
COMPASS=/path/to/pstack-compass
AXIOMS=unknown
MATCH=unknown
NEGATIVE=unknown
PERMISSION=unknown

jq -n --arg target "$(git rev-parse HEAD)" \
  --arg axioms "$AXIOMS" --arg match "$MATCH" --arg negative "$NEGATIVE" \
  --arg permission "$PERMISSION" \
  --slurpfile tests "$OUT/tests.json" \
  --slurpfile lean "$OUT/lean.json" \
  --slurpfile reviews "$OUT/reviews.json" '
  {revision: $target, language: "en", tests: $tests[0],
   lean: ($lean[0] + {axioms: $axioms, match: $match, negative: $negative}),
   reviews: $reviews[0], permission: $permission}
' > "$OUT/evidence.json"
node "$COMPASS/bin/pstack-evidence" --markdown < "$OUT/evidence.json"
```

### Which revision goes where / リビジョンの対応

- The top-level `revision` is the commit you are about to submit.
- The `revision` inside `tests`, `lean` and each review is the commit that was **checked out when that run or review happened**. Never fill it in from the current `HEAD` afterwards.

If you commit, amend or rebase after the run, the two differ and the result is `repair`. Run step 1 again; do not edit the recorded revision.

- 最上位の `revision` は、これから提出するコミットです。
- `tests`、`lean`、各レビューの `revision` は、**その実行やレビューの時点で対象だった**コミットです。後から現在の `HEAD` で埋めないでください。

実行後にコミット、amend、rebaseをすると両者が食い違い、結果は `repair` になります。記録したリビジョンは書き換えずに、手順1をやり直してください。

## Before a PR / PR提出前の使い方

1. Commit, then run step 1 on that commit. / コミットしてから、そのコミットで手順1を実行します。
2. Have the same commit reviewed, and record each review. / 同じコミットのレビューを受け、結果をそれぞれ記録します。
3. Run step 2 and act on the one next step it gives. / 手順2を実行し、示された次の対応を1つ進めます。
4. At `recorded`, check the original evidence yourself before submitting. / `recorded` になったら、提出前に根拠の現物を自分で確認します。

Everything stays local. The CLI does not contact GitHub, post the report or store anything. Do not use exit code 0 as an automatic approval or merge condition. / すべてローカルで完結します。CLIはGitHubに接続せず、レポートの投稿も保存もしません。終了コード0を自動承認やマージの条件にしないでください。

## Limits / 制約

- **Claims, not proof.** Anyone who can write the JSON can write any value. Agent IDs are labels, not verified identities, and `independent` is self-reported.
- **Summary only.** The report has fixed text, statuses, counts, exit codes, agent IDs and the target commit ID. It has no logs, test names, review comments or input text; unknown fields are rejected, not echoed. `pytest.json` and `lean.txt` may contain private details, so check them before sharing.
- **Declared and decided values.** The review and Lean sections show `status`, `axioms`, `match` and `negative` as declared. The check list (`workflow` in JSON) shows the decision, where evidence for another revision never passes.

<!-- -->

- **申告であり、証明ではありません。** JSONを書ける人は、どんな値でも書けます。担当IDは目印にすぎず、本人確認はしていません。`independent` も自己申告です。
- **要約だけを出力します。** レポートに含まれるのは、固定の文言、状態、件数、終了コード、担当ID、対象のコミットIDです。ログ、テスト名、レビューのコメント、入力の文章は含みません。未知の項目は表示せずに拒否します。`pytest.json` と `lean.txt` には非公開の情報が含まれることがあるため、共有する前に確認してください。
- **申告値と判定値。** レビューとLeanの欄の `status`、`axioms`、`match`、`negative` は申告値です。確認項目の一覧（JSONでは `workflow`）は判定値で、別のリビジョンの根拠は合格になりません。

## Tests and Lean model / テストとLeanモデル

Run both from the root of this checkout. / このリポジトリのルートで実行します。

```sh
node --test test-evidence.js
lean Evidence.lean
```

`test-evidence.js` has five end-to-end cases: complete evidence, a failed review in Japanese Markdown, missing evidence, an escaped duplicate key and an underflowing number. They are not exhaustive, and `npm test` does not include them.

`Evidence.lean` targets Lean 4.19 and needs no other files. It is a hand-written model of the decision rule, with proofs that:

- a failure always gives `repair`, whatever is unknown;
- leaving out tests, reviews, Lean evidence or permission never gives `recorded`;
- evidence for another revision never gives `recorded`.

It also checks that the inputs of the first three tests give `recorded`, `repair` and `inspect`. The model is not generated from the JavaScript, so the proofs do not cover the CLI itself. Input parsing, limits, count sums and output are outside the model. It says nothing about your own project either: use a Lean file about your project as evidence for that project.

`test-evidence.js` には、全項目がそろった場合、失敗したレビューがある日本語Markdown、根拠がない場合、エスケープされた重複キー、アンダーフローする数値の5件の一貫テストがあります。網羅的ではなく、`npm test` にも含まれません。

`Evidence.lean` はLean 4.19向けで、ほかのファイルは不要です。判定規則を手で書き写したモデルで、次の3点を証明しています。

- 失敗があれば、未確認の項目があっても必ず `repair` になる。
- テスト、レビュー、Leanの根拠、許可のどれかを省くと、`recorded` にはならない。
- 別のリビジョンの根拠があると、`recorded` にはならない。

最初の3件のテストと同じ入力が、順に `recorded`、`repair`、`inspect` になることも確認します。モデルはJavaScriptから生成したものではないため、証明はCLIそのものには及びません。入力の解析、上限、件数の合計、出力はモデルの対象外です。利用者のプロジェクトについても何も示さないため、その根拠にはプロジェクト自体を扱うLeanファイルを使ってください。
