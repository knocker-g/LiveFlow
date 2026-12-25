# リリースノートの案 / Draft of the release notes

GitHub Releaseの説明文としてそのまま使う案です。公開するときに、`CHANGELOG.md` の0.9.0とそろえ、@@…@@ を埋めます。リンクは、公開するときにタグの付いた絶対アドレスへ直します。
The text for the GitHub Release. At the release, compare it with the 0.9.0 part of `CHANGELOG.md`, fill in @@…@@ and turn the links into full addresses with the tag.

## LiveFlow 0.9.0

チャット欄を閉じたまま、YouTubeのコメントを動画の上に流します。ライブ、配信中のプレミア公開、チャットのリプレイがあるアーカイブで使えます。読み取り専用で、投稿やアカウントの操作はしません。

- 広告、シーク、動画の移動、「戻る」、通信の切断のあとも自動で再開します。
- アイコン、メンバー絵文字、Super Chatのカードを表示します。
- パソコン版のChromeとEdge（バージョン123以上）と、AndroidのQuetta（PC版サイト）に対応しています。AndroidのVivaldiでも1台で動作を確かめました。Firefoxには対応していません。

**入れ方**：下の `liveflow-0.9.0-product.zip` を、消さない場所に展開します。`chrome://extensions`（Edgeは `edge://extensions`）で「デベロッパー モード」をオンにし、「パッケージ化されていない拡張機能を読み込む」で `manifest.json` のあるフォルダーを選びます。最後に、開いているYouTubeのタブを再読み込みします。「Source code」のZIPはそのままでは動きません。更新と削除の手順は [README](../../README.md#インストールと更新) にあります。

**0.1.0から更新する人へ**：`scripting` と、`www.youtube.com`・`youtube.com` へのアクセスが増えたため、ブラウザが確認を求めることがあります。理由は [README](../../README.md#権限) にあります。更新のあと、開いているYouTubeのタブを再読み込みしてください。

**知っておいてほしいこと**：画像は `yt3.ggpht.com` と `yt4.ggpht.com` からCookieなしで取得し、端末には保存しません。コメントを二重に読まないための記録は、端末のデータベースに残ります。動画IDが残る場合もあります（[プライバシーについて](PRIVACY.ja.md)）。YouTubeのエラーや通信の切断のあとは、1分以上休みます。複数のタブで見ると、それぞれに流れない時間ができます。YouTube側の変更で動かなくなることがあります。YouTubeの公式APIではなく、YouTubeのページが使うチャットの読取りを使います。YouTubeやGoogleが認めたものではありません。詳しくは [README](../../README.md) を見てください。

**困ったとき**：動画の下のバーに「―」や「⚠」が出たら、押すと理由と再読み込みのボタンが出ます。不具合は [Issues](https://github.com/knocker-g/LiveFlow/issues) へ。安全に関わる問題は [SECURITY.md](../../SECURITY.md) の方法で知らせてください。

---

Shows the comments of YouTube over the video, with the chat panel closed: live streams, premieres that are on air, and past streams with a chat replay. It only reads. It never posts and never acts on your account.

- Goes on by itself after ads, seeks, other videos, "Back" and broken connections.
- Shows avatars, member emoji and Super Chat cards.
- For Chrome and Edge on a computer, version 123 or later, and for Quetta on Android, on the desktop site. It was also seen to work in Vivaldi on one Android device. Firefox is not supported.

**Install**: unpack `liveflow-0.9.0-product.zip` from below in a place where it can stay. Open `chrome://extensions` (Edge: `edge://extensions`), turn on "Developer mode", choose "Load unpacked" and pick the folder that holds `manifest.json`. Then reload the open YouTube tabs. The "Source code" archives do not run as they are. How to update and remove it is in the [README](../../README.en.md#install-and-update).

**When you update from 0.1.0**: `scripting` and the access to `www.youtube.com` and `youtube.com` are new, and the browser may ask you to confirm them. The reasons are in the [README](../../README.en.md#permissions). Reload the open YouTube tabs afterwards.

**Good to know**: pictures come from `yt3.ggpht.com` and `yt4.ggpht.com` without cookies and are not kept on the device. A record that keeps a read from being made twice stays in a database on the device, in some cases with the video ID ([Privacy](PRIVACY.en.md)). After an error of YouTube or a broken connection it rests for a minute or more. With several tabs, each one has times without comments. A change on the side of YouTube can stop it from working. It does not use the official API of YouTube but the chat reads of the YouTube page, and it is not approved by YouTube or Google. See the [README](../../README.en.md).

**When something is wrong**: when the bar below the video shows "―" or "⚠", press it to see why and to get a reload button. Report problems in the [issues](https://github.com/knocker-g/LiveFlow/issues), and security problems as described in [SECURITY.md](../../SECURITY.md).

ZIP: `liveflow-0.9.0-product.zip` / SHA-256: @@SHA256@@ / Commit: @@COMMIT@@
