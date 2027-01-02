# リリースノート / Release notes

[GitHub Release](https://github.com/knocker-g/LiveFlow/releases/tag/v2.0.0) の説明文の控えです。 / A copy of the text of the GitHub Release.

## LiveFlow 2.0.0

English follows the Japanese text.

ライブの巻き戻し、固定コメント、見やすさを加え、長く見るときの不具合を直した版です。

**新しくできること**

- **ライブの巻き戻し**：巻き戻したり、しばらく止めてから続きを見たりしたとき、その場面のコメントを流します。ページを開いてから受け取った分のうち、最大10分です。残っていない場面では流さず、管理バーで知らせます。
- **固定コメント**：配信者が固定したコメントを、映像の上に小さく出します。設定でOFFにできます。
- **回避範囲**：弾幕を流さない場所を、自分で決められます。端では弾幕がゆっくり消えます。
- **配信者とモデレーターの優先**：コメントが多いときも、先に流します。

**見やすさ**

- 小さい画面で、文字の大きさと行の数を画面に合わせます。
- 白い文字の縁取りを太くし、映像を暗くしすぎない濃いグレーにしました。ブラウザの自動ダークでも、縁は暗い色のままです。
- メンバーの文字を明るい緑にしました。
- 長いSuper Chatと、スタンプの多い長いコメントが、流れやすくなりました。

**直した不具合**

- コメントの多いアーカイブで、シークや広告のあとに弾幕が止まり、再読み込みが必要になることがありました。1分ほど流れないこともありました。
- アーカイブで、次の動画へ移った直後や、長い一時停止、しばらく別のタブを見たあと、流れ始める前にシークや広告が入ると、弾幕が流れず再読み込みが必要でした。
- 別のアプリやタブとの間を何度も行き来すると、弾幕が戻らず再読み込みが必要になることがありました。
- ライブを止めてタブを裏に回し、戻ってから巻き戻すと、弾幕が止まることがありました。
- 一度にとても多くのコメントが届くと、弾幕が止まることがありました。
- チャットを開いた全画面などで、弾幕の行の間隔が約1.5倍に広がることがありました。
- 一時停止やシークで片付けたコメントがメモリに残り、長く見るほど増えていました。
- 削除されたコメントが、あとから流れることがありました。

作り物のページで比べた測定では、処理の負荷は1.0.0とほぼ同じで、小さい画面では流れるコメントが増えました。スマートフォンの発熱は「1.0.0より軽くなった」という報告が1件ありますが、使った人の体感で、温度や電池の減りは測っていません。発熱や電池の減り方は、機種、動画、コメントの量、ほかの拡張機能によって変わります。

LiveFlowは、チャット欄を閉じたまま、YouTubeのコメントを動画の上に流す拡張機能です。パソコン版のChromeとEdge（バージョン123以上）と、AndroidのQuetta（PC版サイト）に対応しています。読み取り専用で、投稿やアカウントの操作はしません。[変更点の一覧](https://github.com/knocker-g/LiveFlow/blob/main/CHANGELOG.md)

### 使う前に

- **非公式の方法で読みます。** YouTubeの公式APIではなく、YouTubeのページが使うチャットの読取りを使います。YouTubeやGoogleが認めたものではありません。
- **YouTubeの利用規約に合うとは保証できません。** Cookieやログイン情報は送りませんが、アカウントに影響が出る可能性は否定できません。納得できる場合だけ使ってください。
- **次のどちらかがあれば、原因がはっきりするのを待たずに、すぐ配布を止めます。** YouTubeやGoogleから停止を求められたとき。LiveFlowとの関連が疑われるアカウントの規制の報告が、1件でもあったとき。自動では再開しません。[詳しい決まり](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.md#配布を止めるとき)
- YouTube側の変更で、動かなくなることがあります。
- 開発者へは何も送りません。読取りの記録は端末に残り、動画IDが残る場合もあります。[プライバシーについて](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/release/PRIVACY.ja.md)

### 入れ方

1. 下の `liveflow-2.0.0-product.zip` を、消さない場所に展開します。「Source code」のZIPはそのままでは動きません。
2. `chrome://extensions`（Edgeは `edge://extensions`）で「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」で、`manifest.json` のあるフォルダーを選びます。
4. 開いているYouTubeのタブを再読み込みします。

[更新と削除の手順](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.md#インストールと更新)

**0.9.0・1.0.0から更新する人へ**：同じフォルダーの中身を入れ替え、拡張機能の一覧で更新ボタン（↻）を押し、YouTubeのタブを再読み込みします。権限は変わらず、設定は引き継がれます。

**0.1.0から更新する人へ**：`scripting` と、`www.youtube.com`・`youtube.com` へのアクセスが増えたため、ブラウザが確認を求めることがあります。[理由](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.md#権限)

### 分かっている制約

- 短い時間に続けて動画を移ると、流れ始めが遅れることがあります。
- シークや広告のあと、20秒ほど流れないことがあります。アーカイブを長く止めたあとや、別のタブやアプリから戻ったあとは、20〜40秒ほどかかり、初めは少し前のコメントが遅れて流れることがあります。
- 巻き戻した場面では、まだ取得していなかったスタンプは名前の文字になり、アイコンは出ません。
- ライブが終わってアーカイブへ切り替わったときは、ページの再読み込みが必要です。自動では切り替わりません。
- アーカイブを裏のタブで開いて30秒以上おいたときや、読み込みを始める一瞬（0.1秒ほど）にちょうど離れたり止めたりしたときは、弾幕が流れず、ページの再読み込みが必要になることがあります。

[すべての制約](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/release/PRE-RELEASE.md)

### 困ったとき

- 動画の下のバーに「―」や「⚠」が出たら、押すと理由と再読み込みのボタンが出ます。
- 不具合と提案は [Issues](https://github.com/knocker-g/LiveFlow/issues) へ。
- 安全に関わる問題と、アカウントの警告や制限は、[非公開の報告](https://github.com/knocker-g/LiveFlow/security/advisories/new) へ（GitHubへのログインが必要）。

Fork、外部の開発者、保守の協力者を歓迎します。[参加の方法](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/MAINTAINING.md#開発に参加する)

---

## English

This version adds comments for a rewound live, the pinned message and easier reading, and fixes problems of long viewing.

**New**

- **Rewinding a live**: when you rewind, or go on after a longer pause, the comments of that moment are shown: up to ten minutes of what was received since the page was opened. Where nothing is kept, none are shown and the bar tells you so.
- **The pinned message** is shown in a small box over the video. It can be turned off in the settings.
- **Avoid area**: you can choose a place that comments keep clear of. They fade at its edges.
- **The streamer and moderators first**: their comments go first, also when there are many.

**Easier to read**

- On a small screen, the size of the letters and the number of rows follow the screen.
- White letters have a wider outline, in a dark gray that darkens the video less. It stays dark in the automatic dark mode of a browser.
- The letters of members are a lighter green.
- Long Super Chats and long comments with many stamps are shown more often.

**Fixed**

- In past streams with many comments, comments could stop after a seek or an ad until the page was reloaded, or stay away for about a minute.
- Going back and forth between the video and other apps or tabs could stop the comments until the page was reloaded.
- In past streams, a seek or an ad before the comments had started, right after another video, after a long pause or after some time in another tab, kept them away until the page was reloaded.
- After a live was paused in a hidden tab, a rewind could stop the comments.
- Comments could stop when a very large number of them came at once.
- Rows of comments could be about one and a half times as far apart as they should be, for example in fullscreen with the chat open.
- Comments taken away by a pause or a seek stayed in memory, more and more the longer you watched.
- Deleted comments could still start afterwards.

In measurements with a made-up page the load is about the same as with 1.0.0, and more comments are shown on a small screen. One person found that a phone gets less warm than with 1.0.0. That is an impression: neither the temperature nor the battery was measured. Heat and battery use depend on the device, the video, the number of comments and other extensions.

LiveFlow shows the comments of YouTube over the video, with the chat panel closed. It is for Chrome and Edge on a computer, version 123 or later, and for Quetta on Android, on the desktop site. It only reads. It never posts and never acts on your account. [All changes](https://github.com/knocker-g/LiveFlow/blob/main/CHANGELOG.md)

### Before you use it

- **It reads in an unofficial way.** It does not use the official API of YouTube but the chat reads of the YouTube page. YouTube and Google have not approved it.
- **There is no guarantee that it fits the Terms of Service of YouTube.** It sends no cookies or logins, but an effect on your account can not be ruled out. Use it only if you accept that.
- **The distribution stops at once, without waiting until the cause is clear,** when YouTube or Google asks for it, or when there is even one report of an account restriction that may be connected with LiveFlow. It never starts again by itself. [The full rule](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.en.md#when-the-distribution-stops)
- A change on the side of YouTube can stop it from working.
- It sends nothing to the developer. Records of the reads stay on your device, in some cases with the video ID. [Privacy](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/release/PRIVACY.en.md)

### Install

1. Unpack `liveflow-2.0.0-product.zip` from below in a place where it can stay. The "Source code" archives do not run as they are.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on "Developer mode".
3. Choose "Load unpacked" and pick the folder that holds `manifest.json`.
4. Reload the open YouTube tabs.

[How to update and remove it](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.en.md#install-and-update)

**When you update from 0.9.0 or 1.0.0**: replace what is in the same folder, press the reload button (↻) of LiveFlow in the list of extensions, and reload the YouTube tabs. The permissions are the same and your settings stay.

**When you update from 0.1.0**: `scripting` and the access to `www.youtube.com` and `youtube.com` are new, and the browser may ask you to confirm them. [The reasons](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/README.en.md#permissions)

### Known limits

- After many quick changes of the video, the comments may start late.
- After a seek or an ad there may be no comments for about 20 seconds. After a long pause of a past stream, or some time in another tab or app, it can take about 20 to 40 seconds, and the first ones may be late.
- For a rewound moment, stamps that were not loaded before are shown as names, and avatars are left out.
- When a live stream ends and becomes a past stream, the page has to be reloaded. LiveFlow does not change over by itself.
- A past stream that was opened in a background tab and left there for 30 seconds or more, or one that was left or paused just in the instant (about 0.1 seconds) when a read starts, may show no comments until the page is reloaded.

[All limits, in Japanese](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/release/PRE-RELEASE.md)

### When something is wrong

- When the bar below the video shows "―" or "⚠", press it to see why and to get a reload button.
- Problems and ideas go to the [issues](https://github.com/knocker-g/LiveFlow/issues).
- Security problems, and a warning or restriction of your account, go in a [private report](https://github.com/knocker-g/LiveFlow/security/advisories/new) (you need to be signed in to GitHub).

Forks, other developers and people who want to help maintain it are welcome. [How to take part](https://github.com/knocker-g/LiveFlow/blob/v2.0.0/docs/MAINTAINING.md#take-part)

---

`liveflow-2.0.0-product.zip`
SHA-256: `676dc1636801cd142a28019663af987cc2c492474c95936156a2e00759a3d10a`
