# pstack Compass

[English](README.md) | **日本語**

プロジェクト名を **pstack Compass** に変更しました。OpenClawの設定では、引き続きプラグインID `pstack-openclaw` を使ってください。

**次に何を確認すればいい？** Compassは、開発の各工程で3項目（PR提出前の詳細確認では7項目）の自己申告を整理し、次に取る行動を1つ提案します。JavaScriptモジュール単体でも、OpenClawの任意ツール `pstack_checklist` としても使えます。ツールは既定で無効です。利用者が明示的に依頼したときだけ使います。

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

## 開発構想

- **v0.3 · この版（未リリース）**：入力検査とチェックリストの判定を独立したESモジュールにまとめ、OpenClawアダプターでも同じ処理を使います。

以下は今後の計画で、**この版には未実装**です。

- **v0.4**：CLIとMCPからもチェックリストを使えるようにします。
- **v0.5**：Claude Code・Codexと連携します。
- **v1.0**：特定のツールや作業手順に依存せず、設計から振り返りまで幅広く使える汎用の開発品質支援を目指します。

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

## テスト

ソースのルートで `node --test test.js test-v02.js test-v03.js` を実行します。単体モジュールと模擬ホスト上のアダプターを使い、日英の出力、提供条件、不正な入力の拒否などを確認します。実際のGatewayでの利用可否を保証する試験ではありません。

## Contributors

**メンテナー：** [@moruku36](https://github.com/moruku36)

開発に使用したAIツールとエージェント：

- **Kurotchi（OpenClaw）**：開発の取りまとめ、テスト結果の確認、PRの準備を担当しました。
- **Claude Code（Claude Opus 5.6）**：プラグイン本体、テスト、Lean証明を作成しました。
- **OpenAI Codex**：コードレビュー、検証、ドキュメント作成を支援しました。

## 参考

本ツールは非公式の独自実装です。

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack)：着想の参考にしました。提携関係はなく、コードは再利用していません。
