# pstack-openclaw
An independent, opt-in OpenClaw plugin for engineering checklists and evidence-based review.


開発工程の自己申告を3項目ずつ整理し、次に確認することを1つ示すOpenClawプラグインです。提供するのは任意ツール `pstack_checklist` だけです。

## 使う条件

対象はOpenClaw 2026.12.21です。ホストのNode.js要件は `>=24.16.0 <25 || >=26.1.0` です。次の条件がすべてそろうまで、ツールは使えません。

1. ホスト側でプラグインを有効にする。`plugins.allow` を使っている場合は `pstack-openclaw` も加える。
2. プラグイン設定で `enabled: true` と `allowedAgentId` を指定する。
3. 対象エージェントのツール許可リストに `pstack_checklist` を加える。既存の許可項目は残す。

プラグイン設定の例です。`example-agent` は実際のエージェントIDに置き換えてください。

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

IDは1〜64文字です。先頭は英小文字か数字、2文字目以降は英小文字、数字、`_`、`-` を使えます。設定の不足、余分なキー、IDの不一致があれば、ツールを提供しません。

## 工程とキー

| stage | checksのキー(順序どおり) |
| --- | --- |
| `design` | `goal`, `boundary`, `rollback` |
| `diagnosis` | `reproduce`, `isolate`, `counterexample` |
| `review` | `independence`, `risk`, `evidence` |
| `prepr` | `tests`, `review`, `permission` |
| `retro` | `outcome`, `cause`, `prevention` |

値は `pass`、`fail`、`unknown` のいずれかです。省略した項目は `unknown` になります。

## 使用例

「pstackチェックリストで設計を確認して。目標は決まったが、戻す手順がない」と依頼した場合の引数です。

```json
{
  "stage": "design",
  "checks": { "goal": "pass", "rollback": "fail" }
}
```

結果は `kind: "repair"`、`next: "rollback"`、`gaps: ["boundary", "rollback"]` です。`fail` を先に扱い、なければ最初の `unknown` を示します。すべて `pass` なら `recorded` になりますが、承認や準備完了を意味しません。

## 制約

- 自己申告を整理するだけです。内容の真偽は確認しません。
- テスト、レビュー、承認、公開可否の判定は行いません。
- ファイル、ネットワーク、シェル、モデルは使わず、履歴も保存しません。
- エージェントIDの照合はツールの提供範囲を絞るもので、送信者の認証ではありません。
- プラグインはサンドボックス化されません。ホストを信頼できることが前提です。

## 無効にする

プラグイン設定の `enabled` を `false` にするか、ツール許可リストから `pstack_checklist` を外します。プラグイン全体を止めるには、`plugins.entries` 側の `enabled` を `false` にします。

## テスト

ソースのルートで `node --test test.js` を実行します。依存の追加やプラグインの有効化は不要です。模擬ホストで登録、許可条件、引数の拒否、5工程それぞれの27通りの組合せを確認します。実際のGatewayでの利用可否を保証する試験ではありません。

## 参考

本ツールは非公式の独自実装です。自動起動や委任は行いません。

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack): 着想の参考のみ。本プラグインとの提携関係はなく、コードは再利用していません。
