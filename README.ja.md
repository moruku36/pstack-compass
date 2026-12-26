# pstack-openclaw

[English](README.md) | **日本語**

**次に何を確認すればいい？** `pstack_checklist` は、開発の各工程で3項目の自己申告を整理し、次に取る行動を1つ提案するOpenClawの任意ツール（v0.1.0）です。日本語の案内と、英語のキーを使った構造化データを返します。

## 使用例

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
- **`recorded`**：3項目すべてが `pass` と申告された状態です。`next` は `null` です。**承認や準備完了を意味しません。**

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

ソースのルートで `node --test test.js` を実行します。依存の追加やプラグインの有効化は不要です。模擬ホストで登録、許可条件、不正な引数の拒否、5工程それぞれの27通りの組み合わせを確認します。実際のGatewayでの利用可否を保証する試験ではありません。

## 参考

本ツールは非公式の独自実装です。

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack)：着想の参考にしました。提携関係はなく、コードは再利用していません。
