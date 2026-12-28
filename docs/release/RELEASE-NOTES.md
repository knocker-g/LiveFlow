# リリースノート / Release notes

[GitHub Release](https://github.com/knocker-g/LiveFlow/releases/tag/v1.0.0) の説明文の控えです。 / A copy of the text of the GitHub Release.

## LiveFlow 1.0.0

English follows the Japanese text.

動きを軽くし、不具合を直した版です。新しい設定や表示の機能はありません。

**軽くしたこと**

- 弾幕の計算、コメントの大きさの計測、ページの確認を減らしました。コメントを間引く、なめらかさや画質を下げるといった方法は使っていません。
- 作り物のページで比べた測定では、処理の負荷が0.9.0より下がりました。発熱や電池の減り方は、機種、動画、コメントの量、ほかの拡張機能によって変わります。軽くなることを、すべての環境で約束するものではありません。

**画像の表示**

- 弾幕をOFFにして戻したあとや、チャットの読取りを始め直したあとも、同じ動画の間は、取得した画像を使い続けます。取り直しが減ります。
- 流しきれないほどコメントが多いときは、アイコンが人型の絵のままになるコメントが、0.9.0より増えることがあります。
- 画像の取得に失敗し続けているときの案内が、設定画面に出ない不具合を直しました。

**Super Chat**

- 本文のメンバー絵文字が、名前の文字のまま出る不具合を直しました。画像で表示します。
- 本文が長めのSuper Chatが、文字を小さくすれば入るのに表示されないことがある不具合を直しました。

LiveFlowは、チャット欄を閉じたまま、YouTubeのコメントを動画の上に流す拡張機能です。パソコン版のChromeとEdge（バージョン123以上）と、AndroidのQuetta（PC版サイト）に対応しています。読み取り専用で、投稿やアカウントの操作はしません。[変更点の一覧](https://github.com/knocker-g/LiveFlow/blob/main/CHANGELOG.md)

### 使う前に

- **非公式の方法で読みます。** YouTubeの公式APIではなく、YouTubeのページが使うチャットの読取りを使います。YouTubeやGoogleが認めたものではありません。
- **YouTubeの利用規約に合うとは保証できません。** Cookieやログイン情報は送りませんが、アカウントに影響が出る可能性は否定できません。納得できる場合だけ使ってください。
- **次のどちらかがあれば、原因がはっきりするのを待たずに、すぐ配布を止めます。** YouTubeやGoogleから停止を求められたとき。LiveFlowとの関連が疑われるアカウントの規制の報告が、1件でもあったとき。自動では再開しません。[詳しい決まり](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.md#配布を止めるとき)
- YouTube側の変更で、動かなくなることがあります。
- 開発者へは何も送りません。読取りの記録は端末に残り、動画IDが残る場合もあります。[プライバシーについて](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/release/PRIVACY.ja.md)

### 入れ方

1. 下の `liveflow-1.0.0-product.zip` を、消さない場所に展開します。「Source code」のZIPはそのままでは動きません。
2. `chrome://extensions`（Edgeは `edge://extensions`）で「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」で、`manifest.json` のあるフォルダーを選びます。
4. 開いているYouTubeのタブを再読み込みします。

[更新と削除の手順](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.md#インストールと更新)

**0.9.0から更新する人へ**：同じフォルダーの中身を入れ替え、拡張機能の一覧で更新ボタン（↻）を押し、YouTubeのタブを再読み込みします。権限は変わらず、設定は引き継がれます。

**0.1.0から更新する人へ**：`scripting` と、`www.youtube.com`・`youtube.com` へのアクセスが増えたため、ブラウザが確認を求めることがあります。[理由](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.md#権限)

### 分かっている制約

- 短い時間に続けて動画を移ると、流れ始めが遅れることがあります。
- シークや広告のあと、20秒ほど流れないことがあります。
- ライブが終わってリプレイへ切り替わるとき、再読み込みが必要な場合があります。

[すべての制約](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/release/PRE-RELEASE.md)

### 困ったとき

- 動画の下のバーに「―」や「⚠」が出たら、押すと理由と再読み込みのボタンが出ます。
- 不具合と提案は [Issues](https://github.com/knocker-g/LiveFlow/issues) へ。
- 安全に関わる問題と、アカウントの警告や制限は、[非公開の報告](https://github.com/knocker-g/LiveFlow/security/advisories/new) へ（GitHubへのログインが必要）。

Fork、外部の開発者、保守の協力者を歓迎します。[参加の方法](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/MAINTAINING.md#開発に参加する)

---

## English

This version makes LiveFlow lighter and fixes problems. It has no new settings and no new way to show comments.

**Lighter**

- There is less work for the comments, for measuring their size and for looking at the page. This was not done by leaving out comments or by lowering the smoothness or the picture quality.
- In measurements with a made-up page the load was lower than with 0.9.0. Heat and battery use depend on the device, the video, the number of comments and other extensions. There is no promise that it is lighter everywhere.

**Pictures**

- After the comments were turned off and on, or the reads started anew, the pictures already loaded are used again while the same video goes on, so fewer are loaded twice.
- When there are more comments than fit on the screen, more avatars than with 0.9.0 may stay a plain figure.
- The settings did not show the hint that pictures keep failing to load. They do now.

**Super Chat**

- Member emoji in the text were shown as names. They are pictures now.
- Some Super Chats with a longer text were not shown although smaller letters would have made them fit. They are shown now.

LiveFlow shows the comments of YouTube over the video, with the chat panel closed. It is for Chrome and Edge on a computer, version 123 or later, and for Quetta on Android, on the desktop site. It only reads. It never posts and never acts on your account. [All changes](https://github.com/knocker-g/LiveFlow/blob/main/CHANGELOG.md)

### Before you use it

- **It reads in an unofficial way.** It does not use the official API of YouTube but the chat reads of the YouTube page. YouTube and Google have not approved it.
- **There is no guarantee that it fits the Terms of Service of YouTube.** It sends no cookies or logins, but an effect on your account can not be ruled out. Use it only if you accept that.
- **The distribution stops at once, without waiting until the cause is clear,** when YouTube or Google asks for it, or when there is even one report of an account restriction that may be connected with LiveFlow. It never starts again by itself. [The full rule](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.en.md#when-the-distribution-stops)
- A change on the side of YouTube can stop it from working.
- It sends nothing to the developer. Records of the reads stay on your device, in some cases with the video ID. [Privacy](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/release/PRIVACY.en.md)

### Install

1. Unpack `liveflow-1.0.0-product.zip` from below in a place where it can stay. The "Source code" archives do not run as they are.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on "Developer mode".
3. Choose "Load unpacked" and pick the folder that holds `manifest.json`.
4. Reload the open YouTube tabs.

[How to update and remove it](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.en.md#install-and-update)

**When you update from 0.9.0**: replace what is in the same folder, press the reload button (↻) of LiveFlow in the list of extensions, and reload the YouTube tabs. The permissions are the same and your settings stay.

**When you update from 0.1.0**: `scripting` and the access to `www.youtube.com` and `youtube.com` are new, and the browser may ask you to confirm them. [The reasons](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/README.en.md#permissions)

### Known limits

- After many quick changes of the video, the comments may start late.
- After a seek or an ad there may be no comments for about 20 seconds.
- When a live stream ends and turns into its replay, you may have to reload the page.

[All limits, in Japanese](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/release/PRE-RELEASE.md)

### When something is wrong

- When the bar below the video shows "―" or "⚠", press it to see why and to get a reload button.
- Problems and ideas go to the [issues](https://github.com/knocker-g/LiveFlow/issues).
- Security problems, and a warning or restriction of your account, go in a [private report](https://github.com/knocker-g/LiveFlow/security/advisories/new) (you need to be signed in to GitHub).

Forks, other developers and people who want to help maintain it are welcome. [How to take part](https://github.com/knocker-g/LiveFlow/blob/v1.0.0/docs/MAINTAINING.md#take-part)

---

`liveflow-1.0.0-product.zip`
SHA-256: `e2fb3977c3bf60220fab40d345a665baffe4f43900b9a3a19f48457dd6ac3aa2`
Commit: `032a932cfc1148ed470a0774a6ed19dca7775e63`
