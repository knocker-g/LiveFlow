# 変更履歴 / Changelog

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
