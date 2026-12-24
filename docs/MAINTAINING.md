# 保守の手引き / Maintaining LiveFlow

[English below](#english)

## 日本語

### Buildと試験

必要なのは Git と Node.js 24.12.0 だけです。外部のライブラリはなく、`npm install` も不要です。

```
git clone <repository>
node tools/build-production.mjs <まだないフォルダー> inventory.json
node tools/ci.mjs --integration
```

ふだんの変更では、`node tools/ci.mjs --base <比べる元のCommitの完全なSHA>` で関係する試験だけを動かせます。詳しくは [deterministic-ci.md](deterministic-ci.md) を見てください。

- 入力は、Gitで管理しているファイルだけです。改行はLFに揃えてから読むので、OSが違っても結果は同じです。
- 同じCommitからは、全ファイルが同じハッシュになります。`inventory.json` に、各ファイルと各モジュールのハッシュ、全体の `aggregate`（`<sha256>  <path>\n` を名前順に並べた文字列のSHA-256）が入ります。
- 次の場合はBuildが止まります。権限やManifestのキーが決まった内容と違う、一覧にないファイルがある、ContentとWorkerの処理が混ざる、開発用の語・個人のパス・別の送信手段・文字列から作るコードが入る。

### コードの見取り図

```
YouTubeのページ ─ content.js（ISOLATED）                      ─ worker.js（Service Worker）
  production-content / content-controller   起動と配線           read-authority-worker  許可の判断、順番
  navigation-reconciler                     動画の移動、再開      read-ledger-store      読取りの記録（IndexedDB）
  acquisition-owner / read-accounting       読取り1件ずつの実行   bootstrap-*            最初の位置の抽出
  chat-read-core / replay-control-plane     応答の解析、再生位置  image-permit / -budget 画像の許可と上限
  youtube-chat / scheduler-* / overlay-core 弾幕とバー
  image-pipeline                            画像
```

設定画面は `popup/`、文言は `_locales/` です。文言は日英の両方に足します。

### 変えるときに守ること

どれも、YouTubeと利用者のアカウントを守るための決まりです。緩めるには、設計の判断が要ります。

- 読み取り専用。通信先は、チャットの読取り2種と画像の2ホストだけ。Cookieを付けない。
- 読取りは全タブで同時に1件。許可は1回だけ使える。送ったかもしれない要求を、もう一度送らない。
- 結果の分からない読取りの記録は「使用済み・結果不明」のまま残す。全タブで1件分の枠は、ページがもうないか、ページの中で完全に終わったと確かめ、60秒以上待ってから戻す。時間がたっただけでは戻さない。
- エラーのあとは60秒以上、`Retry-After` が長ければその時間、全タブで休む。
- データベース名と画像の上限の保存キーを変えない。変えると、使った分の記録が失われる。
- 権限とManifestのキーは、`tools/build-production.mjs` の一覧と同時にしか変えられない。

詳しくは [product-integration/SECURITY-PREFLIGHT.md](product-integration/SECURITY-PREFLIGHT.md) を見てください。

### 壊れやすいところ

| 外の変化 | 起きること | 見るところ |
|---|---|---|
| YouTubeのページの作りやチャットの応答が変わる | 流れない、または「チャットの状態を判定できません」 | `bootstrap-extractor`、`chat-read-core`、`native-facts` |
| 画像のアドレスの形が変わる | アイコンが出ず、絵文字が名前になる | `image-url-gate` |
| ブラウザが「ページがない」と答えるときの文面が変わる | 読取りの途中でページを閉じると、全タブが止まったままになる | `read-authority-worker` の `documentGone` |

公開試験は、作り物のページと応答だけを使います。実際のYouTubeとブラウザでの動きは、リリースのたびに人が確かめます。通信が切れたあとの再開は、公開試験では部品ごとにしか確かめていません。

### リリース

1. `manifest.json` の `version` と [CHANGELOG.md](../CHANGELOG.md) を合わせます。
2. 新しいCloneでBuildし、`aggregate` が記録と一致することを確かめます。
3. `node tools/ci.mjs --integration` と、GitHub Actionsの手動実行（`integration` をオン）を通します。
4. 製品フォルダーの中身をそのままZIPにします。
5. 公開候補は、注釈付きのタグ `v<版>-rc.<番号>` で固定します。固定したあとに製品を変えたら、次の番号を使います。タグと成果物は上書きしません。
6. 固定したものを実際のブラウザで確かめてから、公開に進みます。

### 公開したあとの不具合

受付は [GitHubのIssues](https://github.com/knocker-g/LiveFlow/issues)、安全に関わるものは [SECURITY.md](../SECURITY.md) の方法です。返事や修正の期限は約束しません。

| 種類 | 例 | すること |
|---|---|---|
| 最優先 | 情報の漏れ、想定外の宛先への通信、上限を超える取得、YouTubeへの書込み | すぐに「使うのをやめる」案内を出し、直した版を出す。直せるまで配布を止める |
| 高い | 多くの人で流れない、全部のタブが止まって戻らない、YouTubeの変更で動かない | 作り物のページで再現してから直す |
| ふつう | 一部の動画だけ流れない、表示の乱れ、文言 | まとめて次の版で直す |
| 受けない | 書込み・投稿の機能、取得の回数を増やす要望、広告を避ける機能 | 理由を添えて閉じる |

- 書いてもらうこと：LiveFlowの版、ブラウザとその版、したこと、バーの表示、Consoleの `[LiveFlow]` の行。動画のアドレス、コメント、アカウント情報が書かれていたら、消すようにお願いします。
- 直すのは最新の版だけです。修正は `0.9.1` のように最後の数字を上げます。権限を増やすとき、決まりを緩めるときは、急ぎの修正に含めません。
- 急ぎでも、公開試験、再現Build、実際のブラウザでの確認は省きません。
- 直した版で別の問題が出たら、前の版の内容を新しい番号で出し直します。公開したタグと成果物は上書きしません。

## English

### Build and test

You need Git and Node.js 24.12.0, nothing else. There are no outside libraries and no `npm install`.

```
git clone <repository>
node tools/build-production.mjs <a folder that does not exist yet> inventory.json
node tools/ci.mjs --integration
```

For an ordinary change, `node tools/ci.mjs --base <full SHA of the commit to compare with>` runs the tests that it touches. See [deterministic-ci.md](deterministic-ci.md).

- Only files under Git go in. Line ends are made LF first, so every system gives the same result.
- The same commit gives the same hash for every file. `inventory.json` holds the hashes of files and modules, and the `aggregate`: the SHA-256 of the lines `<sha256>  <path>\n` in the order of the names.
- The build stops when a permission or a key of the manifest is not the listed one, when a file is not on the list, when the work of the page and of the Worker mix, and when words of development, personal paths, other ways to send or code made from text would get in.

### Map of the code

The picture is in the [Japanese part](#コードの見取り図). In short: `content.js` runs beside the page. `content-controller` and `navigation-reconciler` start it and follow the video, `acquisition-owner` and `read-accounting` make one read at a time, `chat-read-core` and `replay-control-plane-core` understand the answers, `youtube-chat`, `scheduler-*` and `overlay-core` draw, and `image-pipeline` brings the pictures. `worker.js` decides who may read and when (`read-authority-worker`), keeps the record of reads (`read-ledger-store`), takes the first position from the page (`bootstrap-*`), and counts the pictures (`image-permit`, `image-budget`). The settings are in `popup/`, the texts in `_locales/`, always in both languages.

### What a change has to keep

These rules protect YouTube and the account of the viewer. To loosen one is a decision about the design.

- Read only. The two chat reads and the two picture hosts are the only targets, without cookies.
- One read at a time for all tabs. A permission is used once. A request that may have been sent is never sent again.
- The record of a read with an unknown end stays "used, unknown". The one place all tabs share comes back only when the page is known to be gone, or to have ended completely in itself, and 60 seconds or more have passed. Time alone never gives it back.
- After an error all tabs rest for 60 seconds, or for `Retry-After` when that is longer.
- The name of the database and the key of the picture counts stay. A new name would lose what was already used.
- Permissions and keys of the manifest change only together with the list in `tools/build-production.mjs`.

### Where it can break

| Change outside | What happens | Where to look |
|---|---|---|
| YouTube changes its page or the answers of the chat | No comments, or "Chat status unknown" | `bootstrap-extractor`, `chat-read-core`, `native-facts` |
| Pictures get another form of address | No avatars, emoji as names | `image-url-gate` |
| The browser uses other words for "this page does not exist" | After a page was closed in the middle of a read, no tab reads any more | `documentGone` in `read-authority-worker` |

The public tests use made-up pages and answers only. The real YouTube and real browsers are checked by a person at each release. Going on after a broken connection is covered by the public tests only part by part.

### Release

1. Bring `version` in `manifest.json` and [CHANGELOG.md](../CHANGELOG.md) together.
2. Build from a new clone and compare the `aggregate` with the record.
3. Pass `node tools/ci.mjs --integration` and the workflow on GitHub, started by hand with `integration` on.
4. Make the ZIP from the product folder as it is.
5. Freeze a candidate with an annotated tag `v<version>-rc.<number>`. When the product changes afterwards, take the next number. A tag and its files are never replaced.
6. Check the frozen files in a real browser. Then comes the publication.

### Problems after the release

They come in through the [issues](https://github.com/knocker-g/LiveFlow/issues), and security problems as described in [SECURITY.md](../SECURITY.md). There is no promise about the time of an answer or a fix.

| Kind | Examples | What to do |
|---|---|---|
| First | Leaked data, traffic to other targets, reads beyond the limits, anything written to YouTube | Tell people at once to stop using it, then bring out a fixed version. Take the files down until there is one |
| High | No comments for many people, all tabs stop and stay stopped, a change of YouTube breaks it | Repeat it with a made-up page first, then fix it |
| Ordinary | Some videos only, the look, texts | Collect them for the next version |
| Not taken | Posting or writing, more reads, avoiding ads | Close it with the reason |

- Ask for the version of LiveFlow, the browser and its version, what was done, what the bar said, and the `[LiveFlow]` lines of the console. When a report shows the address of a video, comments or account details, ask to remove them.
- Only the latest version is fixed. A fix raises the last number, as in `0.9.1`. New permissions and looser rules are never part of an urgent fix.
- Also in a hurry, the public tests, the reproduced build and the check in a real browser stay.
- When a fix brings another problem, bring out the earlier content under a new number. A published tag and its files are never replaced.
