# リリースノートの案 / Draft of the release notes

公開するときに、`CHANGELOG.md` の0.9.0とそろえて使います。@@…@@ は公開時に埋めます。
Use it with the 0.9.0 part of `CHANGELOG.md`. Fill in @@…@@ at the release.

## LiveFlow 0.9.0

チャット欄を閉じたまま、YouTubeのコメントを動画の上に流します。ライブ、配信中のプレミア公開、チャットのリプレイがあるアーカイブで使えます。読み取り専用で、投稿やアカウントの操作はしません。

- 広告、シーク、動画の移動、「戻る」、通信の切断のあとも自動で再開します。
- アイコン、メンバー絵文字、Super Chatのカードを表示します。
- パソコン版のChromeとEdge（バージョン123以上）に対応しています。

**更新する人へ**：権限が増えたため、ブラウザが確認を求めることがあります。更新のあと、開いているYouTubeのタブを再読み込みしてください。

**知っておいてほしいこと**：YouTubeのエラーや通信の切断のあとは、1分以上休みます。複数のタブで見ると、それぞれに流れない時間ができます。YouTube側の変更で動かなくなることがあります。詳しくは [README](../../README.md) を見てください。

---

Shows the comments of YouTube over the video, with the chat panel closed: live streams, premieres that are on air, and past streams with a chat replay. It only reads. It never posts and never acts on your account.

- Goes on by itself after ads, seeks, other videos, "Back" and broken connections.
- Shows avatars, member emoji and Super Chat cards.
- For Chrome and Edge on a computer, version 123 or later.

**When you update**: there are new permissions, and the browser may ask you to confirm them. Reload the open YouTube tabs afterwards.

**Good to know**: after an error of YouTube or a broken connection it rests for a minute or more. With several tabs, each one has times without comments. A change on the side of YouTube can stop it from working. See the [README](../../README.en.md).

ZIP: `liveflow-0.9.0-product.zip` / SHA-256: @@SHA256@@ / Commit: @@COMMIT@@
