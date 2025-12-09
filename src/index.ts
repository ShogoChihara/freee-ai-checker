import { FreeeClient } from './freee/client';
import { FreeeAuth } from './freee/auth';
import { BSChecker } from './checker/bs-checker';
import { PLChecker } from './checker/pl-checker';
import { CRChecker } from './checker/cr-checker';
import { MarkdownOutput } from './output/markdown';
import { config } from './config';

async function main() {
  console.log('freee決算検討ツールを開始します...\n');

  // 設定確認
  if (!config.freee.clientId || !config.freee.clientSecret) {
    console.error('エラー: .envファイルにFREEE_CLIENT_IDとFREEE_CLIENT_SECRETを設定してください。');
    process.exit(1);
  }

  try {
    // OAuth2認証
    const auth = new FreeeAuth();
    const accessToken = await auth.authenticate();

    // 事業所IDの取得（まだ設定されていない場合）
    let companyId = config.freee.companyId;
    if (!companyId) {
      console.log('\n事業所情報を取得中...');
      const tempClient = new FreeeClient(accessToken);
      const companies = await tempClient.getCompanies();
      if (companies.length > 0) {
        console.log('利用可能な事業所:');
        companies.forEach((company, index) => {
          console.log(`  ${index + 1}. ${company.display_name} (ID: ${company.id})`);
        });
        if (companies.length === 1) {
          companyId = companies[0].id;
          console.log(`\n事業所ID ${companyId} を使用します。`);
        } else {
          console.log('\n複数の事業所があります。.envファイルにFREEE_COMPANY_IDを設定してください。');
          process.exit(1);
        }
      } else {
        console.error('エラー: 事業所が見つかりませんでした。');
        process.exit(1);
      }
    }

    const client = new FreeeClient(accessToken, companyId);
    const bsChecker = new BSChecker();
    const plChecker = new PLChecker();
    const crChecker = new CRChecker();
    const markdownOutput = new MarkdownOutput();

    // データ取得
    console.log('freee APIからデータを取得中...');
    const [accounts, journals, trialBalanceBS, trialBalancePL, taxes] = await Promise.all([
      client.getAccounts(),
      client.getJournals(),
      client.getTrialBalanceBS(),
      client.getTrialBalancePL(),
      client.getTaxes(),
    ]);

    console.log(`- 勘定科目: ${accounts.length}件`);
    console.log(`- 仕訳データ: ${journals.length}件`);
    console.log(`- B/S試算表: ${trialBalanceBS.length}件`);
    console.log(`- P/L試算表: ${trialBalancePL.length}件`);
    console.log(`- 消費税区分: ${taxes.length}件\n`);

    // 検討実行
    console.log('決算検討を実行中...');
    const bsResults = bsChecker.check(trialBalanceBS, accounts);
    const plResults = plChecker.check(trialBalancePL, journals, accounts);
    const crResults = crChecker.check(journals, taxes);

    console.log(`- B/S検討: ${bsResults.length}件`);
    console.log(`- P/L検討: ${plResults.length}件`);
    console.log(`- C/R検討: ${crResults.length}件\n`);

    // マークダウン生成
    console.log('マークダウンを生成中...');
    const markdown = markdownOutput.generateAll(bsResults, plResults, crResults);

    // ファイル出力
    const outputPath = '決算検討結果.md';
    await markdownOutput.writeToFile(markdown, outputPath);
    console.log(`\n結果を ${outputPath} に出力しました。`);

    // コンソールにも表示
    console.log('\n' + markdown);
  } catch (error) {
    console.error('エラーが発生しました:', error);
    if (error instanceof Error) {
      console.error('エラーメッセージ:', error.message);
    }
    process.exit(1);
  }
}

main();

