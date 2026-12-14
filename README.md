# markdown.bz examples

[markdown共有ツール](https://markdown.bz)の公式APIサンプル、依存パッケージなしのNode.js CLI、GitHub Actionです。Markdownを送信すると、ブラウザで読める完成URLを受け取れます。アカウントやAPIキーは不要で、表示期限は30日が既定です。

## すぐ試す

Node.js 20以降で実行できます。

```bash
git clone https://github.com/743starlight/markdownbz-examples.git
cd markdownbz-examples
node bin/markdownbz.mjs README.md
```

成功すると共有URLだけを出力します。

```text
https://markdown.bz/d/xxxxxxxxxxxxxxxx
```

インストールせずGitHubから直接実行する場合:

```bash
npx github:743starlight/markdownbz-examples README.md
```

## CLI

```text
markdownbz <file|-> [options]
```

```bash
# 30日間（既定）
node bin/markdownbz.mjs README.md

# 7日間
node bin/markdownbz.mjs report.md --expiry-days 7

# Googleなどの検索対象として公開（既定は検索非公開）
node bin/markdownbz.mjs public-guide.md --allow-indexing

# 標準入力
cat README.md | node bin/markdownbz.mjs -

# パスワードはシェル履歴へ直接書かず環境変数から渡す
MARKDOWN_PASSWORD='example-password' \
  node bin/markdownbz.mjs private.md --password-env MARKDOWN_PASSWORD
```

利用できる期限は`3`、`7`、`30`、`60`、`100`で、既定は`30`です。APIでは無期限の共有を作れません（無期限は[markdown.bz](https://markdown.bz/upload)にGoogleでログインして公開した場合だけ選べます）。`--json`を付けると`slug`、`publicUrl`、`expiresAt`を含むJSONを出力します。共有URLは誰でもアクセスできますが、検索エンジンへの公開は既定で無効です。一般公開してよい文書だけ`--allow-indexing`を指定してください。この設定は検索結果への掲載だけを制御し、OGP・X（Twitter）Cardなどのリンクプレビューには影響しません。パスワードとは併用できません。

## curl / Node.js

最小のcurl例は[`examples/publish.sh`](examples/publish.sh)、設定付きのNode.js例は[`examples/publish-with-settings.mjs`](examples/publish-with-settings.mjs)にあります。

```bash
./examples/publish.sh README.md
node examples/publish-with-settings.mjs README.md
```

## GitHub Actions

このリポジトリのActionを別リポジトリから利用できます。

```yaml
permissions:
  contents: read

steps:
  - uses: actions/checkout@v7
  - id: publish
    uses: 743starlight/markdownbz-examples@v1
    with:
      markdown-path: report.md
      expiry-days: '7'
      allow-indexing: 'false'
  - run: echo "${{ steps.publish.outputs.public-url }}"
```

パスワードを設定する場合はリポジトリのActions secretへ保存し、`password: ${{ secrets.MARKDOWN_PASSWORD }}`として渡してください。本文や完成URLを公開ログへ不用意に出力しないでください。

このリポジトリ自身にも手動実行専用の[サンプルworkflow](.github/workflows/publish-markdown.yml)があります。Actions画面の **Run workflow** からのみ実行され、pushでは文書を自動公開しません。

## API

- エンドポイント: `POST https://markdown.bz/api/v1/documents`
- Content-Type: `text/markdown` または `application/json`
- 成功: `201 Created`
- 完成URL: レスポンスの`publicUrl`および`Location`ヘッダー
- Markdown上限: 1MB
- 公式仕様: [APIドキュメント](https://markdown.bz/api-docs) / [OpenAPI 3.1](https://markdown.bz/openapi.json)

API v1はローカル画像のアップロードに対応しません。画像を含む文書はHTTPSの外部画像URLを使うか、ブラウザ版でMarkdownと画像をアップロードしてください。

## 安全上の注意

- 個人情報、秘密情報、APIキー、認証情報を公開しないでください。
- パスワード保護はエンドツーエンド暗号化ではありません。
- 検索公開は既定で無効です。公開情報だけに`--allow-indexing`または`allow-indexing: 'true'`を指定してください。検索非公開でもOGP・X（Twitter）Cardなどのリンクプレビューは有効です。
- 公開後の本文編集と期限延長はできません。修正時は新しいURLを作成してください。

脆弱性の連絡方法は[SECURITY.md](SECURITY.md)を参照してください。

## 開発

外部依存はありません。Node.js 20以降でテストできます。

```bash
npm test
```

## License

[MIT](LICENSE)
