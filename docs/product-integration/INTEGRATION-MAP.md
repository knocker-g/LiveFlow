# LiveFlow 0.9.0 製品統合 — 差分一覧

検証済みの隔離版（以下「検証版」。Aggregate `9e9a8553d685…c41d7a80`）を、通常のSourceから作れる製品にするための対応表です。

## 1. 基準

| 対象 | 位置付け | 結果 |
|---|---|---|
| 公開済みの既定ブランチ `ee4f6df` | このブランチの親 | 製品の公開履歴。ここへ積む |
| 未公開の製品作業ツリー `f1b3a0c` | 比較元 | `ee4f6df` は祖先。新しい認可方式・取得Ownerの元 |
| 検証版の合成元 `src/` | 比較元 | `f1b3a0c` の `src/` と改行以外は同じ。製品側だけにある修正の取りこぼしはない |
| 検証版の合成後 Content 47・Worker 9 モジュール | 移植元 | 下の表のとおり全件を分類 |
| 設定UI S5-R | 移植元 | Popupの本体・設定保存は検証版に取込み済み。表示文言と画像設定だけを製品用に直す |

レビュー用ブランチ（`review/*`）は親のない別履歴なので、Mergeしていません。内容だけを移しました。

## 2. モジュール対応

| 検証版 | 製品 | 区分 |
|---|---|---|
| `dev-b-authority`（Content） | `read-authority.js` | 差分統合。Contentで動かないWorker用の処理を除去 |
| `dev-b-authority`（Worker） | `read-authority-worker.js` | 差分統合。Workerで動かないContent用の処理を除去 |
| `persistent-store`（Worker） | `read-ledger-store.js` | 移植 |
| `persistent-store`・`bootstrap-coordinator`・`bootstrap-extractor`（Content側の複製） | なし | 除去。到達しない複製 |
| `bootstrap-coordinator`・`bootstrap-extractor`（Worker） | 同名 | 差分統合 |
| `bootstrap-contract`・`native-facts` | 同名 | ContentとWorkerで1ファイルに統合 |
| `image-budget`・`image-permit`・`image-helper`・`image-url-gate`・`image-candidate`・`response-body` | 同名 | 移植 |
| `image-diagnostic` | `image-pipeline.js` | 機能と診断を分離して移植 |
| `dev-b-transport` | `read-transport.js` | 移植 |
| `dev-d-client` | `content-controller.js` | 機能と診断を分離して移植 |
| `dev-d-accounting` | `read-accounting.js` | 移植 |
| `dev-d-reconcile` | `navigation-reconciler.js` | 移植 |
| `dev-d-body-guard` | `request-body-guard.js` | 移植 |
| `dev-d-response-policy` | `response-policy.js` | 移植。隔離版専用の根拠名を製品用に変更 |
| `dev-full-l1` | `owner-retirement.js` | 移植 |
| `acquisition-owner`・`replay-control-plane-core`・`private-pending-scope`・`private-lifetime`・`production-content`・`chat-read-core`・`epoch-exit-controller`・`occurrence-provenance`・`owner-terminal-link`・`runtime-source-registry`・`bridge-admission`・`production-manifest` | 同名 | 差分統合 |
| `youtube-chat`・`overlay-core`・`scheduler-foundations`・`scheduler-runtime`・`scheduler-state-machine`・`geometry-adapter`・`normal-overlap-policy`・`opportunity-aware-density`・`pending-selection`・`phase5-tuning`・`settings-core`・`chat-frame-role-core` | 同名 | 差分統合 |
| `d1-console`・`source-ledger`・`ten-stage-collector`・`diagnostic-scope-core` | なし | 開発専用。除去（状態を動かしている部分は先に本体へ移す） |

## 3. 製品側から外すもの

- `page-state-main`・`chat-frame-role-main`・`replay-schema-probe(-core)`・`schema-diagnostics-core`：以前のMAIN World方式。検証版では使っておらず、ページから見える入口になるため製品へ入れません。
- 上のモジュールと旧方式だけを調べる試験・補助ツール。

## 4. 保存領域と識別子

- 取得会計のIndexedDB名と、画像予算の保存キーは**検証版のまま**にします。名前を変えると、使った分の記録が別の場所から始まり、予算が初期化されるためです。利用者には見えません。
- Port名など、Build内で両端が同時に入れ替わる識別子だけを製品用の名前にします。
