# リリースノート / Release notes

[GitHub Release](https://github.com/knocker-g/LiveFlow/releases/tag/v0.9.0) の説明文の控えです。 / A copy of the text of the GitHub Release.

## LiveFlow 0.9.0

English follows the Japanese text.

チャット欄を閉じたまま、YouTubeのコメントを動画の上に流します。ライブ、配信中のプレミア公開、チャットのリプレイがあるアーカイブで使えます。読み取り専用で、投稿やアカウントの操作はしません。

- 広告、シーク、動画の移動、「戻る」、通信の切断のあとも自動で再開します。
- アイコン、メンバー絵文字、Super Chatのカードを表示します。
- パソコン版のChromeとEdge（バージョン123以上）と、AndroidのQuetta（PC版サイト）に対応しています。Firefoxには対応していません。

### 使う前に

- **非公式の方法で読みます。** YouTubeの公式APIではなく、YouTubeのページが使うチャットの読取りを使います。YouTubeやGoogleが認めたものではありません。
- **YouTubeの利用規約に合うとは保証できません。** Cookieやログイン情報は送りませんが、アカウントに影響が出る可能性は否定できません。納得できる場合だけ使ってください。
- **次のどちらかがあれば、原因がはっきりするのを待たずに、すぐ配布を止めます。** YouTubeやGoogleから停止を求められたとき。LiveFlowとの関連が疑われるアカウントの規制の報告が、1件でもあったとき。自動では再開しません。[詳しい決まり](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.md#配布を止めるとき)
- YouTube側の変更で、動かなくなることがあります。
- 開発者へは何も送りません。読取りの記録は端末に残り、動画IDが残る場合もあります。[プライバシーについて](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/docs/release/PRIVACY.ja.md)

### 入れ方

1. 下の `liveflow-0.9.0-product.zip` を、消さない場所に展開します。「Source code」のZIPはそのままでは動きません。
2. `chrome://extensions`（Edgeは `edge://extensions`）で「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」で、`manifest.json` のあるフォルダーを選びます。
4. 開いているYouTubeのタブを再読み込みします。

[更新と削除の手順](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.md#インストールと更新)

**0.1.0から更新する人へ**：`scripting` と、`www.youtube.com`・`youtube.com` へのアクセスが増えたため、ブラウザが確認を求めることがあります。[理由](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.md#権限)

### 困ったとき

- 動画の下のバーに「―」や「⚠」が出たら、押すと理由と再読み込みのボタンが出ます。
- 不具合と提案は [Issues](https://github.com/knocker-g/LiveFlow/issues) へ。
- 安全に関わる問題と、アカウントの警告や制限は、[非公開の報告](https://github.com/knocker-g/LiveFlow/security/advisories/new) へ（GitHubへのログインが必要）。

Fork、外部の開発者、保守の協力者を歓迎します。[参加の方法](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/docs/MAINTAINING.md#開発に参加する)

---

## English

Shows the comments of YouTube over the video, with the chat panel closed: live streams, premieres that are on air, and past streams with a chat replay. It only reads. It never posts and never acts on your account.

- Goes on by itself after ads, seeks, other videos, "Back" and broken connections.
- Shows avatars, member emoji and Super Chat cards.
- For Chrome and Edge on a computer, version 123 or later, and for Quetta on Android, on the desktop site. Firefox is not supported.

### Before you use it

- **It reads in an unofficial way.** It does not use the official API of YouTube but the chat reads of the YouTube page. YouTube and Google have not approved it.
- **There is no guarantee that it fits the Terms of Service of YouTube.** It sends no cookies or logins, but an effect on your account can not be ruled out. Use it only if you accept that.
- **The distribution stops at once, without waiting until the cause is clear,** when YouTube or Google asks for it, or when there is even one report of an account restriction that may be connected with LiveFlow. It never starts again by itself. [The full rule](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.en.md#when-the-distribution-stops)
- A change on the side of YouTube can stop it from working.
- It sends nothing to the developer. Records of the reads stay on your device, in some cases with the video ID. [Privacy](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/docs/release/PRIVACY.en.md)

### Install

1. Unpack `liveflow-0.9.0-product.zip` from below in a place where it can stay. The "Source code" archives do not run as they are.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on "Developer mode".
3. Choose "Load unpacked" and pick the folder that holds `manifest.json`.
4. Reload the open YouTube tabs.

[How to update and remove it](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.en.md#install-and-update)

**When you update from 0.1.0**: `scripting` and the access to `www.youtube.com` and `youtube.com` are new, and the browser may ask you to confirm them. [The reasons](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/README.en.md#permissions)

### When something is wrong

- When the bar below the video shows "―" or "⚠", press it to see why and to get a reload button.
- Problems and ideas go to the [issues](https://github.com/knocker-g/LiveFlow/issues).
- Security problems, and a warning or restriction of your account, go in a [private report](https://github.com/knocker-g/LiveFlow/security/advisories/new) (you need to be signed in to GitHub).

Forks, other developers and people who want to help maintain it are welcome. [How to take part](https://github.com/knocker-g/LiveFlow/blob/v0.9.0/docs/MAINTAINING.md#take-part)

---

`liveflow-0.9.0-product.zip`
SHA-256: `7d690e2b95cab16119a098749ffc5a5bf19a29ece80e7c86fffb5e8147a90933`
