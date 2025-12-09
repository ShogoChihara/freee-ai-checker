# freee決算検討ツール

freee APIと連携して決算検討を行い、B/S・P/L・C/Rの検討事項をマークダウン形式で出力するツールです。

## 機能

- freee APIから会計データを取得
- 決算検討の自動チェック
  - **B/S検討**: 現金・預金残高、固定資産の減価償却、負債の計上漏れ、前受金・前払金の確認など
  - **P/L検討**: 売上の計上時期、経費の計上漏れ、消費税区分、期末在庫の確認など
  - **C/R検討**: 消費税の計算、課税・非課税・免税の区分、申告書との整合性チェック
- マークダウン形式での結果出力

## セットアップ

### 1. 依存関係のインストール

```bash
npm install
```

### 2. 環境変数の設定

`.env`ファイルを作成し、以下の情報を設定してください：

```env
FREEE_CLIENT_ID=your_client_id
FREEE_CLIENT_SECRET=your_client_secret
FREEE_ACCESS_TOKEN=your_access_token
FREEE_COMPANY_ID=your_company_id
```

#### freee APIの認証情報の取得方法

1. [freee Developers](https://developer.freee.co.jp/)にアクセス
2. アプリケーションを作成
3. OAuth2認証フローでアクセストークンを取得
4. 事業所IDを取得

詳細は[freee API ドキュメント](https://developer.freee.co.jp/reference/accounting/reference)を参照してください。

### 3. ビルド

```bash
npm run build
```

## 使用方法

### 実行

```bash
npm start
```

または開発モードで実行：

```bash
npm run dev
```

### 出力

実行後、`決算検討結果.md`ファイルが生成されます。このファイルには以下の形式で検討結果が記載されます：

```markdown
# 決算検討結果

## B/S検討

|勘定科目|検討事項|
|--------|--------|
|現金|残高: 1,000,000円。銀行口座や金庫の実残高と帳簿残高の一致を確認してください。|
...

## P/L検討

|勘定科目|検討事項|
|--------|--------|
|売上高|売上高: 10,000,000円。売上の計上時期（発生主義）が適切か確認してください。|
...

## C/R検討

|勘定科目|検討事項|
|--------|--------|
|消費税（課税）|借方: 100,000円、貸方: 1,100,000円。消費税の計算が正しいか確認してください。|
...
```

## プロジェクト構成

```
freee-ai-checker/
├── src/
│   ├── index.ts              # メインエントリーポイント
│   ├── config.ts             # 設定管理
│   ├── freee/
│   │   └── client.ts         # freee APIクライアント
│   ├── checker/
│   │   ├── bs-checker.ts     # B/S検討ロジック
│   │   ├── pl-checker.ts     # P/L検討ロジック
│   │   └── cr-checker.ts     # C/R検討ロジック
│   ├── output/
│   │   └── markdown.ts       # マークダウン出力
│   └── types/
│       └── freee.ts          # freee APIの型定義
├── package.json
├── tsconfig.json
└── README.md
```

## 技術スタック

- TypeScript
- Node.js
- axios（HTTPクライアント）
- dotenv（環境変数管理）

## ライセンス

MIT

