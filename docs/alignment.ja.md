# pstack Prism · 目的と根拠を一致させる

[English](alignment.md) | **日本語** · [README](../README.ja.md)

新しい任意の判定モードは、持続的な設計原則・測定可能な目標・実測比較を結びつけます。[Lauren Tan氏の12月28日の投稿（ミラー）](https://www.xitter.cf/poteto/status/2137630422595231887) と[12月29日の続報（ミラー）](https://www.teapawt.org/poteto/status/2137749795133354178) に着想を得た独立実装であり、公式pstackの新バージョンや未公開環境の再現ではありません。

従来のチェックリストとは別に、**申告された計測値が、先に固定した条件に合うかを計算**します。計測・根拠の真偽確認・実行やマージの承認は行いません。

## すぐに試す（Node.js 24以上、インストール不要）

```sh
node bin/pstack-alignment --fingerprint < examples/alignment-contract.json
node bin/pstack-alignment < examples/alignment.json
node --test test-alignment.js
```

例のリビジョン・根拠ハッシュ・計測値はすべて**架空**です。従来の受入確認に合格し、p95レイテンシを100→80 ms（上限80 ms、20 ms以上改善）とした例で `recorded` が返ります。実際の性能改善を実証したものではありません。例を別ファイルにコピーし、保存した固定ハッシュを変えずに目標を変更すると `repair` になります。

## 3つの柱

1. **設計原則**：守るべき制約を具体的な真偽値の観測に落とす（例：元の受入条件に合格したか、未許可の外部送信がないか）。各原則のIDと観測方法のハッシュを固定し、原則違反は成功指標が良くても見送ります。抽象的な原則の意味は人による確認も必要です。
2. **プロジェクト目標**：着手前に単位・上下限・改善方向・必要な改善幅を固定します。`at_least`（以上）、`at_most`（以下）、`equal`（等しい）を指定でき、前二者には最小改善幅も指定できます。
3. **実証的調査**：基準版と変更版を同じ固定方法で実測し、計測値・終了状態・根拠ハッシュを記録します。未実行や根拠不足、実行エラー、異なるリビジョンや方法の値を合格にしません。

## 条件の固定と計測

- 実装や実測の**前**に担当者が契約（contract）と観測方法をレビューし、方法のファイルのSHA-256を記録します。`--fingerprint` で得た契約ハッシュと元契約を、修正担当AIが書き換えられない場所に別保存します。空白やJSONのキー順は影響しませんが、配列順や条件の変更はハッシュに反映されます。
- 基準版・対象版を別々のクリーンなチェックアウトで計測し、成果物のSHA-256をツール外で計算します。Linuxは `sha256sum result.json`、macOSは `shasum -a 256 result.json`、PowerShellは `Get-FileHash result.json -Algorithm SHA256` などを使えます。本ツールはファイルを読み取って検証するものではありません。
- `lockedContractSha256` に担当者が保管した値、`targetRevision` に対象コミット、`evidence.contractSha256` に計測時の契約ハッシュを指定します。計測後に固定値を再計算して上書きしません。契約変更は新しい実験として再レビュー、版変更は計測やり直しが必要です。

## JSON入出力

UTF-8 JSONを1文書だけ（64 KiBまで）入力します。BOM、重複キー、未知の項目、指数・小数・負のゼロ等の整数でない表記は拒否します。完全な例： [契約](../examples/alignment-contract.json)、[報告入力](../examples/alignment.json)。

| 項目 | 必須・任意フィールド |
|---|---|
| 契約 | `version: 1`、`baselineRevision`（小文字16進40桁）、`principles`、`goals`（各1〜32件、IDは全体で一意） |
| 原則 | `id`、`description`、`expected`（真偽値）、`methodSha256` |
| 目標 | `id`、`description`、`unit`、`operator`、`target`、`methodSha256`、任意 `minImprovement` |
| 判定入力 | `contract`、`lockedContractSha256`、`targetRevision`、任意 `language`（ja既定/en）、`evidence` |
| 根拠 | `contractSha256`、任意 `principles`（`id`・`observation`）、`goals`（`id`、任意 `baseline`・`candidate`） |
| 観測 | `revision`、`methodSha256`、`outcome`：`measured` は `artifactSha256`・`value` 必須、`error` は成果物ハッシュのみ必要、`not-run` はどちらもなし。原則の値は真偽値、目標は整数。 |

IDは英小文字から始まる最大48文字、説明240文字、単位32文字まで。ハッシュは小文字16進64桁。数値は±10億以内の整数（小数精度はマイクロ秒等の単位で表現）。`at_most` は基準値−対象値、`at_least` は対象値−基準値が改善幅。閾値と改善幅を両方満たす必要があります。`equal` は完全一致で、最小改善幅は指定できません。基準版と対象版は異なるコミットであることが必要です。

## 判定と限界

- 終了0・`recorded`：申告値が固定条件と一致。**承認ではありません。**
- 終了1・`repair`：契約や版・方法の不一致、計測エラー、目標未達、原則違反。未確認より失敗を優先します。
- 終了1・`inspect`：失敗はないが根拠不足、未実行。
- 終了2：入力、引数、入出力の異常。原文や詳細エラーは出力しません。

AIが渡したハッシュは申告値にすぎず、対応する実データや実行履歴の証明ではありません。固定値と根拠の両方を偽装する、弱い判定基準を選ぶ、都合の良い測定だけを記録するといった問題は防げません。担当者が固定条件と根拠を独立して保管・確認し、[独立した欠陥検出評価](evaluation.ja.md) と[版にひも付いた根拠レポート](evidence.md) も別に利用してください。既存のチェックリスト、Workflow、Playbook、MCP、承認や実行時動作は変更しません。
