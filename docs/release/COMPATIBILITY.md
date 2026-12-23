# ブラウザごとの見立て

「実測」は動かして確かめたもの、「静的」はコードと各ブラウザの公開仕様から見たものです。静的な見立ては合格を意味しません。

| ブラウザ | 区分 | 見立て |
|---|---|---|
| Chrome（パソコン） | 実測 | 対応。使っている機能から見た最低の版は111（Content Scriptの `world` 指定、CSSの `color-mix`）。古い版は未確認で、Manifestにも最低の版は書いていない |
| Edge（パソコン） | 静的 | 同じエンジンと拡張APIなので動く見込み。確認が必要 |
| Firefox（パソコン） | 静的 | **このままでは動かない**。Firefoxは `background.service_worker` に対応せず、`background.scripts` が必要（[MDN](https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)）。`documentId` はMDNに項目があるが、Portの送信元と注入の結果に入る版の確認が要る（[MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId)）。ない版では、Workerの送信元確認がすべて拒否する |
| Android版のChromium系で拡張に対応するもの | 静的 | 未確認。狭い幅の表示と指の大きさには合わせたが、対象は `www.youtube.com` のパソコン向け画面だけで、`m.youtube.com` では起動しない |
| Firefox（Android） | 静的 | パソコン版と同じ理由で動かない。`m.youtube.com` も対象外 |
| Chrome（Android） | 静的 | 拡張機能に対応していない |

幅を狭めたパソコンのChromeでは表示を確かめました。これはAndroidでの合格ではありません。
