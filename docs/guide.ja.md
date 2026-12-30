# pstack Prism · 利用ガイド

[日本語README](../README.ja.md) · [English guide](guide.md)

コマンドはリポジトリのルートから実行してください。Node.js 24 以降が必要です。

<a id="workflow"></a>

## 複数工程の判定と入出力

**次にやることの決まり方**

- `repair`：全工程を通して最初の `fail`。どの `unknown` よりも優先されます。
- `inspect`：`fail` がなければ、最初の `unknown`。
- `recorded`：すべて `pass`。`next` は `null` になり、根拠の確認を促します。
- 同順位の場合は、渡した工程の順、次に後述の工程表にあるキーの順で決まります。

**入力と出力**

- ルートに指定できるのは `stages` と `language`（既定は `ja`、ほかに `en`）だけです。同じ工程は 1 回だけ指定でき、各工程に使えるのは `stage`、`checks`、`detail` だけです。
- 状態は `pass`、`fail`、`unknown` のいずれかです。省略した項目は `unknown` として扱います。
- `detail` は `prepr` 専用です。空の `{}` でも、後述の詳細表にある 4 項目が追加されます。
- CLI は引数なしで実行すると、標準入力から UTF-8 の JSON 文書を 1 つ読み取ります。上限は空白を含めて 65,536 バイトです。BOM、重複キー、余分な文書は受け付けません。
- `repair` を含め、結果が得られれば終了コードは 0 です。不正な入力、未知の引数、入出力エラーでは終了コードが 2 になり、標準エラーに `Invalid workflow.` だけを出力します。API は同じメッセージの `Error` を投げます。
- `stages` は必須の配列です。各要素の `stage` は必須で、`checks` と `detail` は省略できます。API には通常の JSON 相当のデータを渡します。1 工程でも不正なら、部分結果を返さず入力全体を拒否します。
- CLI は改行で終わる JSON を 1 件出力し、API は同じ内容をオブジェクトで返します。出力は `version`（`"1.0.0"`）、`language`、入力順の `stages`、全体の `kind`、`next`（`{stage, key}` または `null`）、提案 `action`、注意書き `notice` です。
- `stages` の各要素は後述の `evaluateChecklist` の結果です。工程内の `next` は項目名または `null` です。

**できないこと**

結果は、自己申告の内容を整理したものにすぎません。テストの実行、レビューの実施、根拠の検証は行わず、承認や実行許可を与えるものでもありません。ネットワーク、設定、ユーザーのファイルにはアクセスせず、何も保存しません。

workflow v1.0.0 は現在ソースツリーでのみ利用でき、まだリリースされていません。バージョンは plugin/core 0.3.0、CLI/MCP 0.4.0、設定出力ツール 0.5.0 とは独立しており、これらに変更はありません。

プロジェクト名を **pstack Prism**（旧Compass）に変更しました。既存CLI・MCP識別子 `pstack-compass` とWorkflow APIは変更しません。OpenClawの設定では、引き続きプラグインID `pstack-openclaw` を使ってください。

1 工程だけなら、以下の単体モジュールや任意の OpenClaw ツール `pstack_checklist` も使えます。ツールは既定で無効です。利用者が明示的に依頼したときだけ使います。

## 単体での使用例 · v0.3.0（未リリース）

Node.js 24以上で、リポジトリのルートから次の例を実行できます。OpenClawや設定ファイルは不要で、インストール作業もありません。

```sh
node --input-type=module <<'JS'
import { evaluateChecklist } from "pstack-openclaw/core";

const result = evaluateChecklist({
  stage: "design",
  language: "ja",
  checks: { goal: "pass", rollback: "fail" }
});
console.log(result.kind, result.next); // repair rollback
console.log(result.action);
JS
```

`evaluateChecklist(args)` は入力を検査し、ツールの `details` と同じオブジェクト（`stage`、`items`、`gaps`、`kind`、`next`、`action`、`notice`）を同期的に返します。不正な入力には `Error` を投げます。単体モジュールはエージェント設定を参照せず、ツールの利用権限も与えません。OpenClaw側のアダプターが、ツールを提供するときと実行するときの両方でエージェントIDを確認します。

<a id="cli"></a>

## CLI・MCP · v0.4.0（リポジトリからのみ利用可能）

Node.js 24以上で、リポジトリのルートから実行します。CLIとMCPサーバーは **v0.3.0** のプラグインと同じ判定処理を使います。プラグインの配布物には含まれず、グローバルインストールも不要です。OpenClawのエージェント設定は適用されません。起動してもプラグインは有効になりません。

~~~sh
export PATH="$PWD/bin:$PATH"
pstack-compass --version
pstack-compass --help
pstack-compass check --stage prepr --language ja
node bin/pstack-compass check --stage design --language en --json
printf '%s\n' '{"stage":"prepr","language":"en","checks":{"tests":"pass"},"detail":{"proof":"fail"}}' | pstack-compass check --stdin --json
~~~

`check` は入力を待たずにチェックリストを表示します。既定は日本語で、英語には `--language en` を指定します。`--stdin` を指定した場合だけ標準入力を読みます。JSONオブジェクトを1つ渡して入力を閉じてください。工程や言語のフラグは併用せず、`stage`、`language`、`checks`、必要ならPR提出前の `detail` をJSONに含めます。どちらの形式でも `--json` を指定すると `evaluateChecklist` と同じオブジェクトを返します。最後の例では `proof` の修正を勧めます。終了値0はコマンドの成功で、**全項目の合格ではありません**。引数や入力が不正な場合は標準エラーに理由を出し、終了値2を返します。

### 標準入出力でMCPを使う

ローカルのクライアントから `pstack-compass mcp` を起動します。`mcpServers` 形式の設定例です。絶対パスを置き換え、クライアントからNode.jsを起動できるようにしてください。

    {
      "mcpServers": {
        "pstack-compass": {
          "command": "node",
          "args": ["/path/to/pstack-compass/bin/pstack-compass", "mcp"]
        }
      }
    }

対応版は [MCP 2025-06-18](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle) のみです。UTF-8のJSON-RPC 2.0を1行に1件送り、バッチは使いません。リクエストIDは毎回異なる文字列または安全な範囲の整数にします。`initialize` の応答で版を確認し、非対応なら切断、対応していればIDなしで `notifications/initialized` を送信します。初期化中も `ping` は使えます。`tools/list` が返すのは `pstack_checklist` だけです。`tools/call` の `params.name` にこの名前、`params.arguments` にCLIと同じJSON入力を渡すと、選んだ言語のテキストと `structuredContent` のJSONが返ります。引数が不正な場合はプロトコルエラーです。標準入力を閉じると終了します。

信頼できるローカルクライアントから利用してください。入力上限はCLIでは文書ごと、MCPでは1行ごと（LFを除く）に1 MiBです。認証、HTTP待ち受け、自動実行はありません。クライアント側でアクセスを制限し、明示的な依頼があったときだけ呼び出します。どちらの形式でもテストや承認は行いません。

<a id="clients"></a>

## Claude Code・Codexとの連携

クライアントとの連携は任意です。`bin/pstack-config` は小さな設定例を表示するだけなので、内容を確認して手動で追記してください。クライアント設定の読み取りや変更、サーバーの起動、ネットワーク通信は行いません。必要なのはNode.js 24以降とこのソース一式だけで、インストール作業は不要です。

### Claude Code

1. このソースのルートで `node bin/pstack-config claude` を実行します。
2. チェックリストを使いたいプロジェクトのルートにある `.mcp.json` を開きます。ファイルがなければ、表示されたJSONで新規作成します。すでにある場合は、既存の `mcpServers` の中に `pstack-compass` の項目だけを追加します。ほかの項目は残し、出力のリダイレクトでファイルを上書きしないでください。
3. そのプロジェクトでClaude Codeを再起動します。プロジェクトと設定の両方を確認し、信頼できる場合だけサーバーを承認してください。
4. プロジェクト内で `claude mcp list` を実行し、接続状態を確認します。承認待ちのサーバーは、まだ接続されていません。

### Codex

1. このソースのルートで `node bin/pstack-config codex` を実行します。
2. 表示されたテーブルを `~/.codex/config.toml` に追加します。`CODEX_HOME` を設定している場合は、その中の `config.toml` に追加します。ほかの設定は残してください。`[mcp_servers.pstack-compass]` がすでにある場合は、二重に追加せず既存のテーブルを更新します。これはユーザー単位の設定で、どのプロジェクトにも適用されます。
3. Codexを再起動します。
4. `codex mcp get pstack-compass` を実行し、保存された設定を確認します。これは接続の成功を示すものではないため、新しいCodexセッションでツールが利用できることも確認してください。

### 使い方

日本語または英語で、チェックリストを使うことをはっきり依頼します。例：

- 「pstack-compassの`pstack_checklist`を使って、設計のチェックリストを日本語で表示して」
- "Use `pstack_checklist` from pstack-compass to show the design checklist in English."

ツールは、ユーザーから依頼があったときだけ呼び出してください。これは利用上の指針であり、サーバーが強制するものではありません。アクセスと承認はクライアント側で管理します。ツールはチェックリストを返すだけで、テストの実行や作業の承認は行いません。

### 更新と解除

- **更新**：設定には絶対パスが含まれます。このソースを移動したときやNode.jsの導入先が変わったときは、もう一度表示して古い項目と置き換えてください。
- **Claude Codeから解除**：プロジェクトの `.mcp.json` から `pstack-compass` の項目だけを削除し、再起動します。
- **Codexから解除**：`config.toml` から `[mcp_servers.pstack-compass]` のテーブルだけを削除し、再起動します。

### プライバシーと制限

- 絶対パスから、ユーザー名やディレクトリ名が分かることがあります。出力を共有する前に確認し、端末固有のパスを含む `.mcp.json` をコミットしないでください。
- サーバーはローカルで動作しますが、クライアントが依頼内容やツールの結果をモデルの提供元へ送信する場合があります。クライアント側のデータ設定も確認してください。
- ソースは通常のUnicodeパスに置いてください。空白、引用符、`#`、`%` を使えます。パスに制御文字、Unicodeの置換文字、`${` が含まれる場合、設定は出力しません。すべてのファイルシステムやクライアントのバージョンでの動作を保証するものではありません。
- **POSIX のみ:** チェックアウト先の実パスに、バックスラッシュ文字(`\`、U+005C)を名前に含むディレクトリが一つでもある場合はサポート対象外です。`pstack-config` と `pstack-compass` のどちらも、起動前に Node が ES モジュールを拒否することがあるためです。Windows のパス区切り文字や、生成された設定内のバックスラッシュのエスケープとは関係ありません。該当する名前を含まないパスへチェックアウトを移動し、設定を再生成して、ローカルのクライアント設定のエントリを置き換えてください。
- バージョンはそれぞれ独立しています。設定表示コマンドは0.5.0、CLIとMCPサーバーは0.4.0のまま、OpenClawプラグインは0.3.0のままです。設定表示コマンドのバージョンは `node bin/pstack-config --version`、使い方は `node bin/pstack-config --help` で確認できます。

<a id="checks"></a>

## 工程と確認項目

| `stage` | `checks` のキー（順序どおり） |
| --- | --- |
| `design` | `goal`, `boundary`, `rollback` |
| `diagnosis` | `reproduce`, `isolate`, `counterexample` |
| `review` | `independence`, `risk`, `evidence` |
| `prepr` | `tests`, `review`, `permission` |
| `retro` | `outcome`, `cause`, `prevention` |

各項目には `pass`、`fail`、`unknown` のいずれかを指定します。省略した項目は `unknown` です。`pass` 以外のキーを表の順に `gaps` に並べ、次の対応を1つ選びます。

- **`repair`**：最初の `fail` に対処します。
- **`inspect`**：`fail` がなければ、最初の `unknown` を確認します。
- **`recorded`**：選択した全項目が `pass` と申告された状態です。`next` は `null` です。**承認や準備完了を意味しません。**

## 言語の選択とPR提出前の詳細確認

どの工程でも、案内は既定で日本語です。`"language": "en"` なら英語、`"language": "ja"` なら日本語になります。説明、提案、注意書きが切り替わり、キー、状態コード、判定は変わりません。

> pstack_checklist でPR提出前の詳細確認をして。テスト、レビュー、提出許可、版の一致、負の対照は確認済み。実装とモデルの結果が違っていて、Leanの証明はまだ未確認です。

```json
{
  "stage": "prepr",
  "language": "ja",
  "checks": { "tests": "pass", "review": "pass", "permission": "pass" },
  "detail": { "revision": "pass", "match": "fail", "negative": "pass" }
}
```

結果は `gaps: ["proof", "match"]`、`kind: "repair"`、`next: "match"` です。まず期待値を結果に合わせて変えずに、不一致の原因を調べます。解消後に `match` を `pass` として再度依頼すると、次は証明の根拠を確認する提案になります。

利用者が `prepr` の詳細確認を明示的に依頼した場合だけ、`detail` を加えます。`"detail": {}` でも通常の3項目に次の4項目が順に加わります。

| `detail` のキー | 申告する内容 |
| --- | --- |
| `revision` | 提出するコミットと差分が検証した版に一致する。 |
| `proof` | 意図した定理をLeanで検査し、依存する公理を確認した。 |
| `match` | 実装とモデルに同じ入力を与え、両方が事前に固定した期待値に一致した。 |
| `negative` | 隔離した写しに意図的に入れた誤りを同じ検査で検出できた。 |

`detail` を省くと従来の3項目です。`checks` と `detail` のキーの混在、余分なキー、未対応の言語、不正な状態、他工程での `detail` は拒否します。根拠がない項目は `unknown` にしてください。ツール自体はLeanの実行もコードの検査もしません。

<a id="playbooks"></a>

## pstackのプレイブック · v1.1.0（ソース版のみ）

`bin/pstack-playbook` は、[pstack](https://github.com/cursor/plugins/tree/main/pstack) にある22のプレイブックそれぞれのチェックリストを示します。[pstack 0.15.51](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack) に対応しています。

```sh
printf '%s\n' '{"playbook":"bug-fix","language":"ja","checks":{"reproduce":"pass","cause":"pass","fix":"pass","verify":"fail"}}' | node bin/pstack-playbook
node bin/pstack-playbook --list ja
```

1つ目のコマンドは `verify` の `repair` を返します。`--list` は、全プレイブックと確認項目のキーに続けて、pstackの24の原則とその他のスキルを1行ずつ表示します。

- **入力**：`playbook` は必須です。`language`（既定は `ja`、ほかに `en`）と `checks` は省略できます。状態の種類、省略した項目の扱い、判定の順序、入力の上限、終了コードは[複数工程の判定](#workflow)と同じです。エラーメッセージは `Invalid playbook.` です。
- **条件付きの手順**：「〜なら」などの条件に当てはまらないと確かめた手順は、`pass` と申告してください。
- **出力**：`version`、`upstream`（pstackのバージョンとコミット）、`language`、`playbook`、`title`、`items`、`gaps`、`kind`、`next`、`action`、`notice` です。各項目の `uses` は、その手順で読むpstackのスキルを示します。
- **API**：`playbook.js` の `evaluatePlaybook(input)` と `listPstack(language)` は、同じ内容をオブジェクトで返します。

**工程とプレイブックの対応**

| 工程 | pstackのプレイブック | pstackのスキル |
| --- | --- | --- |
| `design` | `feature`、`refactoring`、`prototype`、`multi-phase-plan` | `architect`、`arena` |
| `diagnosis` | `bug-fix`、`perf-issue`、`runtime-forensics`、`trace-forensics` | `how`、`why` |
| `review` | `shipping`、`babysit` | `interrogate`、`blast-radius` |
| `prepr` | `opening-a-pr` | `no-comments`、`technical-writing` |
| `retro` | なし | `reflect`、`correct` |

**pstack本体との違い**

- 文章は、本プロジェクトが日本語と英語で短くまとめ直したものです。詳しい規則はpstack本体を読んでください。Prismはpstackをインストールも実行もしません。
- マージ、削除、PRの作成を伴う手順では、pstackが確認なしで進める場合でも、明示的な許可を求めます。
- `uses` は本プロジェクトによる対応付けです。プレイブックが挙げるスキルに、`poteto-mode` の共通規則を加えています。
- pstackのモデル設定、スクリプト、自動化パックのBennyは対象外です。

**新しいpstackに追従する**

```sh
git clone https://github.com/cursor/plugins.git ../plugins
node tools/check-upstream.js ../plugins/pstack
```

pstackの各スキルとプレイブックを、`pstack-upstream.json` に記録したハッシュと比べます。終了コードは、変更がなければ 0、あれば 1、エラーなら 2 です。表示されたファイルを読んで `pstack.js` を直し、同じコマンドに `--update` を付けて新しい版を記録してください。プレイブック、原則、スキルのどれかが `pstack.js` から漏れていると、テストが失敗します。

<a id="openclaw"></a>

## OpenClawでの使用例

ツールを有効にしたら、エージェントに次のように依頼できます。

> pstack_checklist で設計をチェックして。目標は決まったけど、対象範囲はまだ確認していない。変更を元に戻す手順もない。何から始めればいい？

この場合、エージェントが `pstack_checklist` に渡す引数は次のようになります。

```json
{
  "stage": "design",
  "checks": { "goal": "pass", "rollback": "fail" }
}
```

結果には `kind: "repair"`、`next: "rollback"`、`gaps: ["boundary", "rollback"]` が含まれます。未確認の対象範囲よりも、手順がないと分かっているロールバックを優先します。

## 1つのエージェントで有効にする

対象はOpenClaw `2026.12.21` です。ホストのNode.js要件は `>=24.16.0 <25 || >=26.1.0` です。

1. OpenClawでインストール済みのプラグインを有効にします。`plugins.allow` を使っている場合は `pstack-openclaw` を加えます。
2. プラグイン自身の設定で `enabled` を `true` にし、`allowedAgentId` に対象エージェントのIDを指定します。
3. 対象エージェントのツール許可リストに `pstack_checklist` を加えます。共通の許可リストを使っている場合は、そちらでも許可が必要です。既存の項目は残します。

以下は既存の設定に追加する例です。`example-agent` は実際のエージェントIDに置き換えてください。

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

IDは1〜64文字です。先頭は半角英小文字か数字、2文字目以降は `_` と `-` も使えます。設定の不足、プラグイン設定の余分なキー、IDの不一致があれば、ツールを提供しません。

## 制約と信頼の範囲

- 自己申告を整理するだけです。根拠の検証、テストの実行、独立レビュー、承認、公開可否の判定は行いません。
- ファイル、ネットワーク、シェル、モデルは使わず、履歴も保存しません。自動起動やタスクの委任も行いません。
- エージェントIDの照合はツールの提供範囲を絞るもので、送信者の認証ではありません。
- プラグインはホストのプロセス内で動作し、専用のサンドボックスはありません。信頼できるコードとホストを使ってください。

## 無効にする

ツールの提供を止めるには `plugins.entries.pstack-openclaw.config.enabled` を `false` にします。プラグイン全体を止めるには `plugins.entries.pstack-openclaw.enabled` を `false` にします。

<a id="tests"></a>

## テスト

ソースのルートで `node --test test.js test-v02.js test-v03.js test-v04.js test-v05.js test-v10.js test-v11.js test-evidence.js` を実行します。プレイブックのチェックリスト、上流との比較、根拠レポート、workflow API と日英の使用例、CLI・MCP・設定表示コマンドの子プロセス、単体モジュール、模擬ホスト上のアダプターを使い、日英の出力、提供条件、特殊なパス、不正な入力の拒否などを確認します。実際のGatewayでの利用可否や、実際のClaude Code・Codexからの接続を保証する試験ではありません。

## 開発構想

- **v0.3**：単体ESモジュールとOpenClawアダプターで入力検査と判定を共通化。
- **v0.4**：ローカルCLIと標準入出力のMCPサーバー。
- **v0.5**：Claude Code・Codexと連携するための設定表示。
- **v1.0.0 · ソース版（未リリース）**：設計から振り返りまで任意の工程をまとめて評価する workflow API・CLI。
- **v1.1.0 · ソース版（未リリース）**：pstack 0.15.51の22プレイブックに対応するチェックリストと、上流の変更の検出。

## 参考

本ツールは非公式の独自実装です。

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [pstack](https://github.com/cursor/plugins/tree/main/pstack)（Lauren Tan氏、MIT License）：v1.1.0のチェックリストは、このプレイブック、原則、スキルを要約したものです。提携関係はありません。
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack)：着想の参考にしました。提携関係はなく、コードは再利用していません。
