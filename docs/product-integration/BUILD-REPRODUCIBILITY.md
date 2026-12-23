# 製品Buildの再現

必要なものは Git と Node.js 24.12.0 だけです。`npm install` は不要です。

```
git clone --branch integration/cq-45d-46a <repository>
node tools/build-production.mjs <まだないフォルダー> inventory.json
node tools/ci.mjs --integration
```

- 入力は、Gitで管理しているファイルだけです。改行はLFに揃えてから読むので、Windowsでも結果は変わりません。
- 同じCommitからは、全ファイルが同じハッシュになります。`inventory.json` に、全ファイルと各モジュールのハッシュ、全体の `aggregate` が入ります。
- `aggregate` は、`<sha256>  <path>\n` を名前順に並べた文字列のSHA-256です。

次の場合はBuildが止まります。

- Manifestのキー・権限・ホスト・Content Scriptが決まった内容と違う
- 一覧にないファイルが `popup/`・`icons/`・`_locales/` にある、または足りない
- ContentにWorkerの認可処理が、Workerに取得処理が混ざる
- 開発用の語、個人のパス、別の送信手段、文字列から作るコードが含まれる
