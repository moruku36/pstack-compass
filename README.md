# pstack-openclaw

[English](#english) · [日本語](#日本語) | v0.1.0

## English

**What should I check next?** `pstack_checklist` is an optional OpenClaw tool that takes three self-reported checks for one stage of development and suggests one next action. It returns Japanese guidance and structured results with English keys.

### Example

Suppose the design goal is clear, the scope is unconfirmed, and there is no rollback plan. Call `pstack_checklist` with:

```json
{
  "stage": "design",
  "checks": { "goal": "pass", "rollback": "fail" }
}
```

The result includes `kind: "repair"`, `next: "rollback"`, and `gaps: ["boundary", "rollback"]`. The missing rollback plan takes priority over the unconfirmed scope.

### Stages and checks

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

### Enable for one agent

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

### Limits and trust

- The tool summarizes what you report. It does not verify evidence, run tests, conduct independent reviews, approve changes, or decide whether to publish.
- It does not access files, use the network, run shell commands, call models, or store history. It does not start work automatically or delegate tasks.
- Agent ID matching limits tool availability. It does not authenticate the sender.
- Plugin code runs in the host process without its own sandbox. Use only trusted code and hosts.

### Disable

Set `plugins.entries.pstack-openclaw.config.enabled` to `false` to stop offering the tool. To disable the entire plugin, set `plugins.entries.pstack-openclaw.enabled` to `false`.

### Tests

Run `node --test test.js` from the repository root. No extra dependencies or plugin activation are needed. The tests use a mock host to check registration, access rules, invalid inputs, and all 27 status combinations for each of the five stages. They do not establish availability on a live Gateway.

### References

This is an independent, unofficial implementation.

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack) provided inspiration only. This project is not affiliated with it and reuses none of its code.

[日本語へ](#日本語)

---

## 日本語

**次に何を確認すればいい？** `pstack_checklist` は、開発の各工程で3項目の自己申告を整理し、次に取る行動を1つ提案するOpenClawの任意ツールです。日本語の案内と、英語のキーを使った構造化データを返します。

### 使用例

設計の目標は決まったものの、対象範囲は未確認で、変更を元に戻す手順がないとします。`pstack_checklist` に次の引数を渡します。

```json
{
  "stage": "design",
  "checks": { "goal": "pass", "rollback": "fail" }
}
```

結果には `kind: "repair"`、`next: "rollback"`、`gaps: ["boundary", "rollback"]` が含まれます。未確認の対象範囲よりも、手順がないと分かっているロールバックを優先します。

### 工程と確認項目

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

### 1つのエージェントで有効にする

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

### 制約と信頼の範囲

- 自己申告を整理するだけです。根拠の検証、テストの実行、独立レビュー、承認、公開可否の判定は行いません。
- ファイル、ネットワーク、シェル、モデルは使わず、履歴も保存しません。自動起動やタスクの委任も行いません。
- エージェントIDの照合はツールの提供範囲を絞るもので、送信者の認証ではありません。
- プラグインはホストのプロセス内で動作し、専用のサンドボックスはありません。信頼できるコードとホストを使ってください。

### 無効にする

ツールの提供を止めるには `plugins.entries.pstack-openclaw.config.enabled` を `false` にします。プラグイン全体を止めるには `plugins.entries.pstack-openclaw.enabled` を `false` にします。

### テスト

ソースのルートで `node --test test.js` を実行します。依存の追加やプラグインの有効化は不要です。模擬ホストで登録、許可条件、不正な引数の拒否、5工程それぞれの27通りの組み合わせを確認します。実際のGatewayでの利用可否を保証する試験ではありません。

### 参考

本ツールは非公式の独自実装です。

- [OpenClaw: Building plugins](https://docs.openclaw.ai/plugins/building-plugins)
- [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack)：着想の参考にしました。提携関係はなく、コードは再利用していません。

[English](#english)
