# 変更履歴 / Changelog

## 1.0.0（公開日は未定 / not published yet）

### 日本語

動きを軽くし、不具合を直した版です。新しい設定や表示の機能はありません。

**変更**

- 弾幕の計算、コメントの大きさの計測、ページの中の検索を軽くしました。流すコメントの数、なめらかさ、画質は落としていません。
- 弾幕をOFFにして戻したあとや、チャットの読取りを始め直したあとも、同じ動画の間は、取得した画像を使い続けます。取り直しが減ります。
- 画像のある絵文字を、少ない部品で表示するようにしました。

**修正**

- Super Chatの本文のメンバー絵文字が、名前の文字のまま出る不具合を直しました。画像で表示します。
- 本文が長めのSuper Chatが、文字を小さくすれば入るのに表示されないことがある不具合を直しました。
- 画像の取得に失敗し続けているときの案内が、設定画面に出ない不具合を直しました。

権限、通信先、取得の上限、保存する内容は、0.9.0と同じです。設定もそのまま引き継ぎます。

### English

This version makes LiveFlow lighter and fixes problems. It has no new settings and no new way to show comments.

**Changed**

- The work for the comments, for measuring their size and for looking through the page is lighter. The number of comments, the smoothness and the picture quality stay as they were.
- After the comments were turned off and on, or the reads started anew, the pictures already loaded are used again while the same video goes on, so fewer are loaded twice.
- Emoji whose picture is there are drawn with fewer parts.

**Fixed**

- Member emoji in the text of a Super Chat were shown as names. They are pictures now.
- Some Super Chats with a longer text were not shown although smaller letters would have made them fit.
- The settings did not show the hint that pictures keep failing to load.

Permissions, targets, limits and what is stored are the same as in 0.9.0. Your settings stay.

## 0.9.0（2026-12-26）

### 日本語

**追加**

- 投稿者のアイコンと、メンバー絵文字の画像表示
- Super Chat・Super Stickerのカード、メンバー・モデレーター・配信者の色分け
- 配信中のプレミア公開（待機ページを開いたままの自然な開始を含む）と、チャットのリプレイがあるアーカイブへの対応
- 動画の下のバー（ON/OFF、状態、再起動）と、日本語・英語の設定画面

**変更**

- チャット欄を閉じたまま動くようになりました。
- 広告、別のタブ、一時停止、シーク、動画の移動、ブラウザの「戻る」のあと、自動で再開します。
- 複数のタブでは、長く待っているタブから順に読みます。
- ページやほかの拡張機能が動画を縮小して表示しても、コメントは動画の右端から左端まで流れます。
- YouTubeのエラーや通信の切断のあと、1分以上（YouTubeの指定が長ければその時間）休んで自動で再開します。
- ページの中に常に置いていたコードをなくしました。
- ChromeとEdgeのバージョン123以上が必要になりました。
- AndroidのQuetta（PC版サイト）に対応しました。
- ライセンスをMIT Licenseにしました。
- 配布はGitHubのReleasesだけです。配布を止める条件を [README](README.md#配布を止めるとき) に書きました。

**権限**

- `scripting` と、`www.youtube.com`・`youtube.com` へのアクセスを追加しました。理由は [README](README.md#権限) にあります。

### English

**Added**

- Pictures of avatars and of member emoji
- Cards for Super Chats and Super Stickers, and colors for members, moderators and the channel owner
- Premieres that are on air, also when the waiting page was open before the start, and past streams with a chat replay
- A bar below the video (on and off, state, restart), and settings in Japanese and English

**Changed**

- It works with the chat panel closed.
- Comments cross the whole video also when the page or another extension shows the player smaller.
- It goes on by itself after an ad, another tab, a pause, a seek, the next video, and "Back" in the browser.
- With several tabs, the one that waited longest reads first.
- After an error of YouTube or a broken connection it rests for a minute or more, as long as YouTube asks for, and goes on by itself.
- No code of LiveFlow stays inside the page any more.
- Version 123 or later of Chrome or Edge is required.
- Quetta on Android, on the desktop site, is supported.
- LiveFlow is now under the MIT License.
- It is distributed through GitHub Releases only. The [README](README.en.md#when-the-distribution-stops) says when the distribution stops.

**Permissions**

- New: `scripting`, and access to `www.youtube.com` and `youtube.com`. The reasons are in the [README](README.en.md#permissions).

## 0.1.0

最初の版。 / The first version.
