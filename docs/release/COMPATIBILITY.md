# ブラウザごとの見立て

「実測」は動かして確かめたもの、「静的」はコードと各ブラウザの公開仕様から見たものです。静的な見立ては合格を意味しません。

| ブラウザ | 区分 | 見立て |
|---|---|---|
| Chrome（パソコン） | 実測 | 対応。123以上（根拠は下） |
| Edge（パソコン） | 実測 | 対応。利用者の環境での通常の利用と、隔離環境での取得・表示・2タブ・「戻る」・通信エラーのあとの復帰を確かめた。必要な版はChromeと同じ |
| Firefox（パソコン） | 静的 | **このままでは動かない**。Firefoxは `background.service_worker` に対応せず、`background.scripts` が必要（[MDN](https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)）。`documentId` はMDNに項目があるが、Portの送信元と注入の結果に入る版の確認が要る（[MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Work_with_documentId)）。ない版では、Workerの送信元確認がすべて拒否する |
| Vivaldi（Android） | 実測 | 対応。利用者の端末1台で、ライブ、バーの操作、設定画面、別アプリからの復帰、アーカイブとシークを確かめた。PC版サイトで使う |
| Quetta（Android） | 実測 | **0.9.0の必須対応。対応済み**。利用者の端末1台で、ライブ、一時停止からの復帰、別アプリからの復帰、動画の移動を確かめた。流れ始めるまで約5秒。Mobile Desktop Profile Switcherと併用。内蔵の広告・トラッカーのブロックはONにする手順で行った（実際の設定の記録はない）。アーカイブ、シーク、広告は、この端末では個別に確かめていない |
| そのほかのAndroid版Chromium系 | 静的 | 未確認。対象は `www.youtube.com` のパソコン向け画面だけで、`m.youtube.com` では起動しない |
| Firefox（Android） | 静的 | パソコン版と同じ理由で動かない。`m.youtube.com` も対象外 |
| Chrome（Android） | 静的 | 拡張機能に対応していない |

幅を狭めたパソコンのChromeでは表示を確かめました。これはAndroidでの合格ではありません。

Quettaの問題は1つではありませんでした。最初の端末での診断では、ページの `window.ytcfg` が、通常の値ではなくGetterになっていました。その下のデータは通常の値です。前の候補はページのGetterを原則として断るので、チャットの最初の位置を読めませんでした。`window.ytcfg` だけを条件つきで読むように直しました（[条件](../product-integration/SECURITY-PREFLIGHT.md)）。ブラウザ名では判断しません。この修正のあとも、内蔵ブロックがONのライブでは「判定できません」のままでした。

同じ形にした作り物のページを使い、隔離したChrome・Edge・Vivaldi（どれもパソコン版）で、弾幕が動き始めることを確かめました。

2回目の端末での診断で、残る原因が決まりました。内蔵ブロックがONのとき、`ytcfg` の下の `data_` もGetterになることがあります。このGetterは今も動かしません。その場合だけ、ページが同じ設定を通常の値で持つ `yt.config_` から読みます（[条件](../product-integration/SECURITY-PREFLIGHT.md)）。ブロックの設定や動作には触れません。公開されている広告ブロック用の規則の1つでも、同じ形になることを確かめました。Quettaがその規則を使っているかは分かりません。この修正のあと、端末で動くことを確かめました。

端末の確認では、一度だけ「⋯ 準備中」が30秒以上続き、再読み込みで戻りました。再発はなく、どの原因だったかは決められていません。考えられるものは2つです。

- 直前のページが読取りの途中で消えたあとの、約1分の休み。設計どおりで、自動で始まる。
- YouTubeのトップページから動画へ移ったとき、ページの更新の知らせが欠けるか早すぎると、始まらないまま待ち続ける不具合。作り物のページで再現し、直した。最長でも約10秒で始まる。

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
