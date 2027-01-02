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
  avoid-area                                弾幕を描かない範囲（描画だけ、保存しない）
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

### ブランチとタグ

- 製品の正本は `main` だけです。直接Pushせず、Pull Requestと、CIの `deterministic` の成功を経て統合します。Force Pushと削除はできません。承認の人数は0なので、1人でも統合できます。
- 作業ブランチは `fix/`、`feat/`、`docs/` に、内容の短い名前を続けます。統合すると自動で消えます。
- 30日動きのない作業ブランチは、続けるか、手元に保存して消すかを決めます。統合していないものは、保存して復元を確かめるまで消しません。
- リリースはタグ `v<版>` で残します。動かさず、消しません。0.9.0の公開候補のタグ（`v0.9.0-rc.1`〜`rc.7`）も、記録として残します。
- 公開候補、試験用の候補、検証の記録は、手元に置きます。公開のブランチやタグにはしません。

### リリース

1. `manifest.json` の `version` と [CHANGELOG.md](../CHANGELOG.md) を合わせます。
2. 新しいCloneでBuildし、`aggregate` が記録と一致することを確かめます。
3. `node tools/ci.mjs --integration` と、GitHub Actionsの手動実行（`integration` をオン）を通します。
4. 製品フォルダーの中身をそのままZIPにします。
5. 公開候補は、手元で固定します。Commit、`aggregate`、ZIPのSHA-256を記録し、`rc1`、`rc2` と番号を付けます。タグは作りません。固定したあとに製品を変えたら、次の番号を使い、前の候補は上書きしません。
6. 固定したものを実際のブラウザで確かめてから、公開に進みます。公開するのは、確かめた候補と同じZIPです（名前だけ変え、SHA-256が同じことを見ます）。タグ `v<版>` は注釈付きで、`main` へ統合したあとのCommitに付けます。公開の日付、`aggregate`、ZIPのSHA-256、確かめた結果は、公開のタグを付ける前に文書へ書き、「未公開」などの言葉が残っていないことを確かめます。ZIPに文書は入らないので、製品は変わりません。
7. 公開は、GitHubのReleasesだけで行います。ストアへの提出は、v2.1以降に改めて判断します。

### 配布を止めるとき

次のどちらかを知ったら、原因を調べる前に配布を止めます。

| きっかけ | すること |
|---|---|
| YouTubeやGoogleから、LiveFlowの停止を求められた | すぐに配布を止める。求められた対象と範囲を確かめて従う |
| LiveFlowとの関連が疑われる、アカウントの規制の報告を受けた | **1件目で**すぐに配布を一時停止し、調べる。ほかの報告や、因果関係の確定を待たない |

1. GitHubのReleaseを下書きに戻すか、添付したZIPを外す。古い版も同じにする。新しい版は出さない。タグは消さず、書き換えない。
2. ZIPのアドレスを直接開いて、取得できないことを確かめる。
3. README（日英）の先頭に、止めた理由と、使うのをやめるお願いを書く。報告した人の情報は書かない。
4. 受けた日時、対象の版、したこと、知らせた内容、対応した時刻を記録する。Cookieやログイン情報は受け取らない。

- リポジトリのソースコード、ほかの人のFork、すでに取得されたZIPは、この手順では止まりません。ソースコードも止めるように求められたときは、リポジトリの扱いも決めます。
- 入れてある拡張機能は、自動では止まりません。止める仕組みも、規制を見張る仕組みもありません。
- **自動では再開しません。** 停止を求められた場合は、撤回されたか、再開が認められたことを確かめます。規制の報告の場合は、調べた結果、対策、残るリスクを記録します。どちらも、配布の責任者がはっきり決めてから再開します。

### 開発に参加する

Fork、外部の開発者からのPull Request、保守の協力者を歓迎します。保守に加わりたい方は、[Issues](https://github.com/knocker-g/LiveFlow/issues) で声をかけてください。

- 大きな変更は、先にIssuesで相談してください。
- Pull Requestには、変えた理由と確かめたことを書き、関係する試験を通してください。
- 上の「変えるときに守ること」を守ってください。書込み、広告を避ける機能、取得の回数を増やす変更は受け取りません。
- 実際の動画のアドレス、コメント、アカウント情報、Cookieを、コード、試験、説明に入れないでください。
- Forkの配布と、YouTubeの規約の判断は、Forkの配布者が行います。このリポジトリの配布を止めても、Forkには及びません。

### 公開したあとの不具合

受付は [GitHubのIssues](https://github.com/knocker-g/LiveFlow/issues)、安全に関わるものは [SECURITY.md](../SECURITY.md) の方法です。返事や修正の期限は約束しません。

| 種類 | 例 | すること |
|---|---|---|
| 最優先（停止の要求とアカウントの規制は、上の「配布を止めるとき」） | 情報の漏れ、想定外の宛先への通信、上限を超える取得、YouTubeへの書込み | すぐに「使うのをやめる」案内を出し、直した版を出す。直せるまで配布を止める |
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

### Branches and tags

- `main` is the only source of the product. Nothing is pushed to it directly: a change comes in through a pull request with a passing `deterministic` check. It can not be force-pushed or deleted. No approval is required, so one person can merge.
- A working branch is called `fix/`, `feat/` or `docs/` with a short name of the subject. It is deleted by itself after the merge.
- When a working branch has not moved for 30 days, decide whether to go on or to keep a copy locally and delete it. Do not delete an unmerged one before the copy was restored as a test.
- Releases stay as tags, `v<version>`. A tag is never moved or deleted. The tags of the candidates of 0.9.0 (`v0.9.0-rc.1` to `rc.7`) stay too, as a record.
- Candidates, trial builds and records of checks stay on your own computer, not in public branches or tags.

### Release

1. Bring `version` in `manifest.json` and [CHANGELOG.md](../CHANGELOG.md) together.
2. Build from a new clone and compare the `aggregate` with the record.
3. Pass `node tools/ci.mjs --integration` and the workflow on GitHub, started by hand with `integration` on.
4. Make the ZIP from the product folder as it is.
5. Freeze a candidate on your own computer: write down the commit, the `aggregate` and the SHA-256 of the ZIP, and number it `rc1`, `rc2` and so on. It gets no tag. When the product changes afterwards, take the next number. An earlier candidate is never replaced.
6. Check the frozen files in a real browser. Then comes the publication. What is published is the ZIP that was checked: only its name changes, and the SHA-256 has to be the same. The tag `v<version>` is annotated and goes on the commit of `main` after the merge. The date, the `aggregate`, the SHA-256 of the ZIP and the results are written into the documents before the release tag is made, and no words such as "not published yet" may be left. The ZIP holds no documents, so the product stays the same.
7. Publish through GitHub Releases only. Whether to go to a store is decided anew from v2.1 on.

### When the distribution stops

As soon as you learn of either of these, stop the distribution before you look for the cause.

| What happened | What to do |
|---|---|
| YouTube or Google asks for LiveFlow to stop | Stop the distribution at once. Find out what the request covers and follow it |
| There is a report of an account restriction that may be connected with LiveFlow | Suspend the distribution at once, **at the first report**, and look into it. Do not wait for other reports or for proof of the cause |

1. Turn the release on GitHub back into a draft, or take the ZIP off it. Do the same with older versions, and bring out no new one. Do not delete or change a tag.
2. Open the address of the ZIP directly and make sure that it can not be downloaded.
3. At the top of both READMEs, say why it stopped and ask people to stop using it. Write nothing about the person who reported it.
4. Record when the report came, the version, what was done, what was announced and when. Do not take cookies or logins.

- These steps do not reach the source code in the repository, forks of other people, or a ZIP that was already downloaded. When a request covers the source code too, decide about the repository as well.
- An installed copy does not stop by itself. Nothing in LiveFlow can stop it from afar, and nothing watches for restrictions.
- **The distribution never starts again by itself.** After a request, make sure that it was withdrawn or that going on was allowed. After a report, record the findings, the measures and the risk that is left. In both cases the person responsible for the distribution has to decide it explicitly.

### Take part

Forks, pull requests from other developers and people who help maintain LiveFlow are welcome. If you would like to help maintain it, say so in the [issues](https://github.com/knocker-g/LiveFlow/issues).

- Talk about a large change in an issue first.
- In a pull request, say why you made the change and what you checked, and pass the tests it touches.
- Keep "What a change has to keep" above. Writing to YouTube, avoiding ads and more reads are not taken.
- Leave addresses of real videos, comments, account details and cookies out of code, tests and descriptions.
- Whoever distributes a fork is responsible for it, and for judging the terms of YouTube. A stop of this repository does not reach forks.

### Problems after the release

They come in through the [issues](https://github.com/knocker-g/LiveFlow/issues), and security problems as described in [SECURITY.md](../SECURITY.md). There is no promise about the time of an answer or a fix.

| Kind | Examples | What to do |
|---|---|---|
| First (for a request to stop or an account restriction, see "When the distribution stops" above) | Leaked data, traffic to other targets, reads beyond the limits, anything written to YouTube | Tell people at once to stop using it, then bring out a fixed version. Take the files down until there is one |
| High | No comments for many people, all tabs stop and stay stopped, a change of YouTube breaks it | Repeat it with a made-up page first, then fix it |
| Ordinary | Some videos only, the look, texts | Collect them for the next version |
| Not taken | Posting or writing, more reads, avoiding ads | Close it with the reason |

- Ask for the version of LiveFlow, the browser and its version, what was done, what the bar said, and the `[LiveFlow]` lines of the console. When a report shows the address of a video, comments or account details, ask to remove them.
- Only the latest version is fixed. A fix raises the last number, as in `0.9.1`. New permissions and looser rules are never part of an urgent fix.
- Also in a hurry, the public tests, the reproduced build and the check in a real browser stay.
- When a fix brings another problem, bring out the earlier content under a new number. A published tag and its files are never replaced.
