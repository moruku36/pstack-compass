# pstack Prism

[English](README.md) | **日本語**

旧 pstack Compass。既存CLI・MCPの識別子は互換性のため維持します。

設計、原因調査、レビュー、PR提出前、振り返りのうち、必要な工程を選んで**次に確認する1項目**を決めます。

申告した結果を整理するツールです。テストやレビューを実行したり、変更を承認したりはしません。

## すぐに試す

**Workflow v1.0.0** · 未リリースのソース版。Node.js 24 以降で、リポジトリのルートから実行します。インストールやAI接続は不要です。

```sh
node bin/pstack-workflow --version
node bin/pstack-workflow --help
printf '%s\n' '{"language":"ja","stages":[{"stage":"design","checks":{"goal":"pass"}},{"stage":"prepr","checks":{"tests":"pass","review":"fail"}}]}' | node bin/pstack-workflow
```

この例では、設計の未確認項目よりもPR前のレビュー失敗が優先され、`repair` と `prepr → review` が返ります。

失敗がなければ最初の未確認項目を示します（`inspect`）。すべて合格と申告した場合は `recorded` となり、次の項目はありません。

<details>
<summary>JavaScriptから呼び出す</summary>

```sh
node --input-type=module -e '
import { evaluateWorkflow } from "./workflow.js";

const { kind, next } = evaluateWorkflow({
  language: "ja",
  stages: [
    { stage: "design", checks: { goal: "pass", boundary: "pass", rollback: "pass" } },
    { stage: "diagnosis", checks: { reproduce: "pass" } },
  ],
});
console.log(kind, next.stage, next.key);
'
```

`inspect diagnosis isolate` と表示されます。

</details>

## pstackのプレイブックを確認する

**Playbook v1.1.0** は、[pstack 0.15.51](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack) の22のプレイブック、24の原則、その他のスキルに対応しています。1つのプレイブックの進み具合を申告すると、次に取り組む手順と、そこで読むpstackのスキルを示します。

```sh
node bin/pstack-playbook --list ja
printf '%s\n' '{"playbook":"bug-fix","language":"ja","checks":{"reproduce":"pass"}}' | node bin/pstack-playbook
```

2つ目のコマンドは `cause` の `inspect` を返します。

## 設計原則・目標・実測根拠を照合する

**Alignment v1.0.0** · 任意のソース版。事前に固定した条件と申告の計測値を照合します。テスト実行や承認は行いません。

```sh
node bin/pstack-alignment --fingerprint < examples/alignment-contract.json
node bin/pstack-alignment < examples/alignment.json
```

架空例と契約・制約については[目的と根拠の照合ガイド](docs/alignment.ja.md)を参照してください。

## 使い方

- [pstackのプレイブックと、新しいpstackへの追従方法](docs/guide.ja.md#playbooks)
- [工程と確認項目・PR前の詳細チェック](docs/guide.ja.md#checks)
- [Workflow API・JSON仕様と終了コード](docs/guide.ja.md#workflow)
- [PR提出前の根拠レポート・pytestとLeanの結果の取り込み](docs/evidence.md)
- [手順遵守・欠陥検出・レビュー判断を分ける評価実験](docs/evaluation.ja.md)
- [単一工程のCLI・MCPサーバー](docs/guide.ja.md#cli)
- [Claude Code・Codexの設定と解除](docs/guide.ja.md#clients)
- [OpenClawプラグインの使い方](docs/guide.ja.md#openclaw)
- [テスト・開発構想・参考資料](docs/guide.ja.md#tests)

## Contributors

**メンテナー：** [@moruku36](https://github.com/moruku36)

- **Claude (Claude Code · Opus 5.6)**：Workflow API・CLIの実装、テスト、Lean証明を担当。
- **Kurotchi（OpenClaw）**：開発の取りまとめ、テスト結果の確認、PRの準備を担当しました。
- **OpenAI Codex**：コードレビュー、検証、ドキュメント作成を支援しました。

本プロジェクトは [openclaw-pstack](https://github.com/fuller-stack-dev/openclaw-pstack) に着想を得た、非公式の独立実装です。プレイブックのチェックリストは、Lauren Tan氏の [pstack](https://github.com/cursor/plugins/tree/main/pstack)（MIT License）を要約したものです。
