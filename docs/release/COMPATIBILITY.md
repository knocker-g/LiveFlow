# ブラウザごとの見立て

「実測」は動かして確かめたもの、「静的」はコードと各ブラウザの公開仕様から見たものです。静的な見立ては合格を意味しません。

| ブラウザ | 区分 | 見立て |
|---|---|---|
| Chrome（パソコン） | 実測 | 対応。123以上（根拠は下） |
| Edge（パソコン） | 実測 | 対応。利用者の環境での通常の利用と、隔離環境での取得・表示・2タブ・「戻る」・通信エラーのあとの復帰を確かめた。必要な版はChromeと同じ |
| Firefox（パソコン） | 静的 | **このままでは動かない**。Firefoxは `background.service_worker` に対応せず、`background.scripts` が必要（[MDN](https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)）。`documentId` はMDNに項目があるが、Portの送信元と注入の結果に入る版の確認が要る（[MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId)）。ない版では、Workerの送信元確認がすべて拒否する |
| Android版のChromium系で拡張に対応するもの | 静的 | 未確認。対象は `www.youtube.com` のパソコン向け画面だけで、`m.youtube.com` では起動しない。最初の候補はQuetta。Chromeウェブストアの拡張に対応し（[Quetta](https://www.quetta.net/features/extensions)）、2026年8月の版は中身がChromium 148と報じられている（[MakeUseOf](https://www.makeuseof.com/this-private-android-browser-feels-like-chrome-without-the-bloat/)）ので、使うAPIの版は足りる。パソコン向け画面での配置と、Workerが裏でどれだけ動き続けるかは、動かさないと分からない |
| Firefox（Android） | 静的 | パソコン版と同じ理由で動かない。`m.youtube.com` も対象外 |
| Chrome（Android） | 静的 | 拡張機能に対応していない |

幅を狭めたパソコンのChromeでは表示を確かめました。これはAndroidでの合格ではありません。Androidは、代表の1機種・1ブラウザでの確認を公開の前に行います。

## 最低の版：123

| 使っているもの | 必要な版 |
|---|---|
| 「戻る」用にページを残すとき、ブラウザが拡張の接続を閉じる（[Chrome](https://developer.chrome.com/blog/bfcache-extension-messaging-changes)） | **123** |
| Content Scriptの `world`、CSSの `color-mix` | 111 |
| Portの送信元の `documentId`・`documentLifecycle`、`scripting` の `documentIds` | 106 |
| `storage.session` | 102 |

- 実測：隔離したChrome 116と123で、ライブの取得と表示、「戻る」、途中で閉じた・移動したページのあとの再開が動きました。111〜115と、117〜122、124〜158は動かしていません。
- 116でも動きましたが、「戻る」はページをメモリに残さない動作での結果です。設計の前提がそろう123を最低の版にしました。
- Manifestに `"minimum_chrome_version": "123"` を書いています。122以下のブラウザには入りません。Buildは、この値が違うと止まります。
- 途中で消えたページの確認は、ブラウザの返す文面が決まった2種のどちらかのときだけ成り立ちます。文面が変わった版では、読取りの枠を戻さず止まったままになります（安全側）。
