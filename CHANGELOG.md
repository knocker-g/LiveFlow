# 変更履歴 / Changelog

## 2.0.0（2027-01-02）

### 日本語

ライブの巻き戻し、固定コメント、見やすさを加えた版です。

**追加**

- ライブを巻き戻したり、しばらく止めてから続きを見たりしたとき、その場面のコメントを流します。ページを開いてから受け取った分のうち、最大10分です。残っていない場面では流さず、管理バーで知らせます。
- 固定コメントを、映像の上に小さく出します。設定でOFFにできます。
- 弾幕を流さない場所を、自分で決められます。端では弾幕がゆっくり消えます。
- 配信者とモデレーターのコメントを、優先して流します。

**変更**

- 小さい画面で、文字の大きさと行の数を画面に合わせます。
- 白い文字の縁取りを太くし、映像を暗くしすぎない濃いグレーにしました。ブラウザの自動ダークでも、縁は暗い色のままです。
- メンバーの文字を明るい緑にしました。
- 長いSuper Chatと、スタンプの多い長いコメントが、流れやすくなりました。小さい画面のSuper Chatは1行のカードになります。
- アーカイブの先頭から再生したときと、少し先へ進めたときの待ち時間を短くしました。

**修正**

- 削除されたコメントが、あとから流れることがある不具合を直しました。
- アーカイブで、続けて止めたり、シークしたりすると、前のコメントが残ることがある不具合を直しました。
- コメントの多いアーカイブや、広告から戻ったあとに、シークすると弾幕が止まり、再読み込みが必要になることがある不具合を直しました。
- コメントの多いアーカイブで、シークや広告のあと、1分ほど弾幕が流れないことがある不具合を直しました。
- 一時停止、シーク、広告などで片付けたコメントが、ページを閉じるまでメモリに残る不具合を直しました。
- アーカイブで、次の動画へ移った直後や、長い一時停止、しばらく別のタブを見たあと、流れ始めるまでの間にシーク・一時停止・広告・タブの切替えがあると、弾幕が流れず再読み込みが必要になる不具合を直しました。
- 別のアプリやタブとの間を何度も行き来すると、弾幕が戻らず再読み込みが必要になることがある不具合を直しました。
- ライブを止めてタブを裏に回し、戻ってから巻き戻すと、弾幕が止まることがある不具合を直しました。
- 一度にとても多くのコメントが届くと弾幕が止まり、再読み込みが必要になる不具合を直しました。
- チャットを開いた全画面などで、弾幕の行の間隔が約1.5倍に広がることがある不具合を直しました。
- 接続の引継ぎに使った動画IDを、端末の記録から早く消すようにしました。

権限、通信先、取得の上限は1.0.0と同じです。設定もそのまま引き継ぎます。

**分かっている制約**

- ページを開いた時点で最新より遅れていると、今のコメントが流れます。一度「ライブ」を押すと直ります。
- 巻き戻した場面では、まだ取得していないスタンプは名前の文字で、アイコンは出ません。巻き戻した場面のために、画像を新しく取りに行かないためです。
- 長い一時停止や、別のタブやアプリのあとでアーカイブの続きを見ると、流れ始めるまで20〜40秒ほどかかり、初めのうちは少し前のコメントが遅れて流れることがあります。
- ライブが終わってアーカイブに変わったときは、ページの再読み込みが必要です。自動では切り替わりません。
- アーカイブを裏のタブで開いて30秒以上おいたときや、読み込みを始める一瞬（0.1秒ほど）にちょうど離れたり止めたりしたときは、弾幕が流れず、ページの再読み込みが必要になることがあります。

### English

This version adds comments for a rewound live, the pinned message and easier reading.

**Added**

- When you rewind a live, or go on after a longer pause, the comments of that moment are shown: up to ten minutes of what was received since the page was opened. Where nothing is kept, none are shown and the bar tells you so.
- The pinned message is shown in a small box over the video. It can be turned off in the settings.
- You can choose an area that comments keep clear of. They fade at its edges.
- Comments of the streamer and of moderators go first.

**Changed**

- On a small screen, the size of the letters and the number of rows follow the screen.
- White letters have a wider outline, in a dark gray that darkens the video less. It stays dark in the automatic dark mode of a browser.
- The letters of members are a lighter green.
- Long Super Chats and long comments with many stamps are shown more often. On a small screen a Super Chat is a card of one row.
- The wait is shorter when a past stream is played from its start and after a short jump ahead.

**Fixed**

- Deleted comments could still start afterwards.
- In past streams, older comments could stay after several pauses or jumps in a row.
- In past streams with many comments, or after an ad, comments could stop after a jump until the page was reloaded.
- In past streams with many comments, nothing could be shown for about a minute after a jump or an ad.
- Comments taken away by a pause, a jump or an ad stayed in memory until the page was closed.
- In past streams, a jump, a pause, an ad or a change of the tab could keep the comments away until the page was reloaded, when it came before they had started: right after another video, after a long pause, or after some time in another tab.
- Going back and forth between the video and other apps or tabs could stop the comments until the page was reloaded.
- After a live was paused in a hidden tab, a rewind could stop the comments until the page was reloaded.
- Comments could stop until the page was reloaded when a very large number of them came at once.
- Rows of comments could be about one and a half times as far apart as they should be, for example in fullscreen with the chat open.
- The video ID used to hand over a connection is deleted from the records earlier.

Permissions, targets and limits are the same as in 1.0.0. Your settings stay.

**Known limits**

- When the video is behind the live as the page opens, present comments are shown. Press "Live" once to correct it.
- For a rewound moment, stamps that were not loaded before are shown as names, and avatars are left out: no new pictures are requested for it.
- When you go on with a past stream after a long pause, or after some time in another tab or app, it can take about 20 to 40 seconds until comments start, and the first ones may be late.
- When a live stream ends and becomes a past stream, the page has to be reloaded. LiveFlow does not change over by itself.
- A past stream that was opened in a background tab and left there for 30 seconds or more, or one that was left or paused just in the instant (about 0.1 seconds) when a read starts, may show no comments until the page is reloaded.

## 1.0.0（2026-12-28）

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
