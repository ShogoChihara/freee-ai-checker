import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../config';
import { CheckResult } from '../types/freee';

export class GeminiService {
  private genAI: GoogleGenerativeAI;
  private model: any;

  constructor() {
    if (!config.gemini.apiKey) {
      throw new Error('GEMINI_API_KEYが設定されていません');
    }
    try {
      this.genAI = new GoogleGenerativeAI(config.gemini.apiKey);
      // 最新のモデル名を使用（gemini-1.5-flash または gemini-1.5-pro）
      this.model = this.genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
    } catch (error) {
      console.error('Gemini API初期化エラー:', error);
      throw error;
    }
  }

  /**
   * 決算検討結果をAIで分析
   */
  async analyzeResults(
    bsResults: CheckResult[],
    plResults: CheckResult[],
    crResults: CheckResult[]
  ): Promise<string> {
    const prompt = `あなたは会計の専門家です。以下の決算検討結果を分析し、重要なポイントと改善提案を簡潔にまとめてください。

## B/S検討結果
${bsResults.map(r => `- ${r.accountName}: ${r.consideration}`).join('\n')}

## P/L検討結果
${plResults.map(r => `- ${r.accountName}: ${r.consideration}`).join('\n')}

## C/R検討結果
${crResults.map(r => `- ${r.accountName}: ${r.consideration}`).join('\n')}

上記の検討結果を分析し、以下の観点で簡潔にまとめてください：
1. 重要な問題点や注意すべき点
2. 優先的に対応すべき項目
3. 改善提案

回答は日本語で、箇条書きで簡潔にお願いします。`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      if (!text || text.trim() === '') {
        console.warn('決算検討結果分析: 空のレスポンス');
        throw new Error('AI分析の結果が空でした');
      }
      return text;
    } catch (error: any) {
      console.error('Gemini API エラー:', error);
      // エラーの詳細をログに出力
      if (error.message) {
        console.error(`エラーメッセージ: ${error.message}`);
      }
      if (error.status) {
        console.error(`HTTPステータス: ${error.status}`);
      }
      if (error.response) {
        console.error(`エラーレスポンス:`, error.response);
      }
      throw new Error(`AI分析に失敗しました: ${error.message || '不明なエラー'}`);
    }
  }

  /**
   * 検討事項をAIで補強
   */
  async enhanceConsideration(accountName: string, consideration: string): Promise<string> {
    const prompt = `会計の専門家として、以下の検討事項をより具体的で実用的な内容に補強してください。

勘定科目: ${accountName}
検討事項: ${consideration}

元の検討事項の内容を保持しつつ、以下の観点で補強してください：
1. 具体的な確認方法や手順
2. 注意すべきポイント
3. 実務的な対応方法

回答は元の検討事項に続けて、簡潔に追加する形でお願いします。回答は日本語で、2-3文程度にまとめてください。`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      if (!text || text.trim() === '') {
        console.warn(`検討事項補強: 空のレスポンス (${accountName})`);
        return consideration;
      }
      const enhanced = text.trim();
      // 元の検討事項にAI分析を追加
      return `${consideration}\n\n【AI分析】${enhanced}`;
    } catch (error: any) {
      console.error(`Gemini API エラー (${accountName}):`, error);
      // エラーの詳細をログに出力
      if (error.message) {
        console.error(`エラーメッセージ: ${error.message}`);
      }
      if (error.status) {
        console.error(`HTTPステータス: ${error.status}`);
      }
      if (error.response) {
        console.error(`エラーレスポンス:`, error.response);
      }
      // エラーが発生した場合は元の検討事項を返す
      return consideration;
    }
  }

  /**
   * 総勘定元帳を元にAIで検討を実行（P/L、C/R用）
   */
  async analyzeGeneralLedger(
    accountName: string,
    accountId: number,
    journals: any[],
    accountCategory: string
  ): Promise<string> {
    // APIキーの確認
    if (!config.gemini.apiKey) {
      console.warn(`AI分析: GEMINI_API_KEYが設定されていません (${accountName})`);
      return 'AI分析: APIキーが設定されていません';
    }

    // 該当勘定科目の仕訳データを集計
    const accountJournals = journals.filter(j => j.account_item_id === accountId);
    
    if (accountJournals.length === 0) {
      return '総勘定元帳にデータがありません';
    }

    // 仕訳データを要約
    const totalDebit = accountJournals.reduce((sum, j) => sum + (j.debit || 0), 0);
    const totalCredit = accountJournals.reduce((sum, j) => sum + (j.credit || 0), 0);
    const journalCount = accountJournals.length;
    
    // 主要な取引先や品目を抽出（上位10件）
    const partners = new Map<string, { amount: number; count: number }>();
    const items = new Map<string, { amount: number; count: number; maxAmount: number; minAmount: number }>();
    
    accountJournals.forEach(j => {
      const amount = Math.abs(j.amount || 0);
      
      if (j.partner_name) {
        const existing = partners.get(j.partner_name) || { amount: 0, count: 0 };
        partners.set(j.partner_name, {
          amount: existing.amount + amount,
          count: existing.count + 1,
        });
      }
      
      if (j.item_name) {
        const existing = items.get(j.item_name) || { amount: 0, count: 0, maxAmount: 0, minAmount: Infinity };
        items.set(j.item_name, {
          amount: existing.amount + amount,
          count: existing.count + 1,
          maxAmount: Math.max(existing.maxAmount, amount),
          minAmount: Math.min(existing.minAmount, amount),
        });
      }
    });
    
    // 取引先の詳細情報
    const topPartners = Array.from(partners.entries())
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 10)
      .map(([name, data]) => `${name}: ${data.amount.toLocaleString()}円（${data.count}件）`)
      .join('\n');
    
    // 品目の詳細情報（金額、取引回数、最大額、最小額）
    const topItems = Array.from(items.entries())
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 10)
      .map(([name, data]) => {
        const avgAmount = data.count > 0 ? Math.round(data.amount / data.count) : 0;
        return `${name}: 合計${data.amount.toLocaleString()}円、${data.count}件、平均${avgAmount.toLocaleString()}円、最大${data.maxAmount.toLocaleString()}円、最小${data.minAmount.toLocaleString()}円`;
      })
      .join('\n');

    // 異常値の検出（高額取引、頻繁な取引など）
    const highAmountThreshold = totalDebit > 0 ? totalDebit / journalCount * 3 : 100000; // 平均の3倍以上
    const highAmountItems: string[] = [];
    items.forEach((data, name) => {
      if (data.maxAmount >= highAmountThreshold) {
        highAmountItems.push(`${name}: ${data.maxAmount.toLocaleString()}円（平均の3倍以上）`);
      }
    });

    // プロンプトの長さを制限（Gemini APIの制限を考慮）
    const maxPromptLength = 30000; // 安全のため30,000文字に制限
    
    let prompt = `あなたは会計の専門家です。以下の総勘定元帳データを分析し、決算検討事項を生成してください。

【勘定科目情報】
勘定科目: ${accountName}
勘定科目カテゴリ: ${accountCategory}
仕訳件数: ${journalCount}件
借方合計: ${totalDebit.toLocaleString()}円
貸方合計: ${totalCredit.toLocaleString()}円

【主要取引先（上位10件）】
${topPartners || '取引先データなし'}

【主要品目（上位10件）】
${topItems || '品目データなし'}

${highAmountItems.length > 0 ? `【高額取引（注意が必要な品目）】\n${highAmountItems.join('\n')}\n` : ''}

上記の総勘定元帳データを分析し、以下の観点で検討事項を生成してください：
1. 計上内容の妥当性（品目ごとの金額、取引回数の妥当性）
2. 確認すべきポイント（高額取引、頻繁な取引、異常値の有無）
3. 品目ごとの検証事項（各品目の計上内容、取引先との整合性）
4. 注意すべき事項（計上漏れ、計上ミスの可能性）
5. 実務的な対応方法（確認手順、添付資料の要否）
6. 品目タグの付けもれ（品目タグが設定されていない取引や、品目タグの付けもれがないか）
7. 金額のぶれ（家賃、リース料など定額の取引で金額にぶれがないか、月次で金額が変動していないか）
8. 消費税関連の確認事項（課税区分、インボイス保存、免税事業者からの仕入れ、課税売上割合など）

特に以下の点を重視してください：
- 品目タグの付けもれ: 品目タグが設定されていない取引や、同じ品目でタグが統一されていない取引がないか確認
- 金額のぶれ: 地代家賃、リース料、保険料など定額の取引で、月次で金額が変動していないか、契約書と一致しているか確認
- 家賃やリースなど金額にぶれがないか: 毎月同じ金額が計上されているか、契約変更があった場合は契約書を確認
- 消費税関連:
  * 仕入、経費、売上について、課税・非課税・不課税の区分が正しく判定されているか（特に賃借料（社宅/駐車場）、雑収入、保険料など）
  * 課税仕入れについて、原則として適格請求書等（インボイス）が保存されているか
  * 免税事業者からの仕入れについて、経過措置に応じた処理（例：80%控除）が適用されているか
  * 課税売上割合の計算に誤りはないか（非課税売上（例：受取利息、土地の譲渡）が正しく区分されているか）
  * 固定資産の取得価額に含まれる消費税額の処理が正しく行われているか
  * 複数の事業を行う場合、共通部門の経費や貯蔵品の振替処理が、継続的な処理方法に基づき正しく按分されているか

検討事項は簡潔に、実務で使える形で箇条書きで出力してください。各項目は「確認してください」「確認」「要確認」などのキーワードを含めてください。
特に品目ごとの検証が必要な場合は、具体的な品目名を挙げて検討事項を生成してください。
回答は日本語で、3-7項目程度にまとめてください。`;

    // プロンプトが長すぎる場合は警告を出して続行
    if (prompt.length > maxPromptLength) {
      console.warn(`プロンプトが長すぎます (${accountName}): ${prompt.length}文字（制限: ${maxPromptLength}文字）`);
      // プロンプトを短縮（主要部分のみ保持）
      const topPartnersShort = topPartners ? topPartners.split('\n').slice(0, 5).join('\n') : '取引先データなし';
      const topItemsShort = topItems ? topItems.split('\n').slice(0, 5).join('\n') : '品目データなし';
      
      prompt = `あなたは会計の専門家です。以下の総勘定元帳データを分析し、決算検討事項を生成してください。

【勘定科目情報】
勘定科目: ${accountName}
勘定科目カテゴリ: ${accountCategory}
仕訳件数: ${journalCount}件
借方合計: ${totalDebit.toLocaleString()}円
貸方合計: ${totalCredit.toLocaleString()}円

【主要取引先（上位5件）】
${topPartnersShort}

【主要品目（上位5件）】
${topItemsShort}

上記の総勘定元帳データを分析し、以下の観点で検討事項を生成してください：
1. 計上内容の妥当性
2. 確認すべきポイント（高額取引、異常値の有無）
3. 品目タグの付けもれ
4. 金額のぶれ（家賃、リース料など定額の取引）
5. 消費税関連の確認事項（課税区分、インボイス保存、免税事業者からの仕入れ）

検討事項は簡潔に、実務で使える形で箇条書きで出力してください。各項目は「確認してください」「確認」「要確認」などのキーワードを含めてください。
回答は日本語で、3-7項目程度にまとめてください。`;
    }

    try {
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();
      if (!text || text.trim() === '') {
        console.warn(`総勘定元帳AI分析: 空のレスポンス (${accountName})`);
        return 'AI分析の結果が空でした';
      }
      return text.trim();
    } catch (error: any) {
      console.error(`総勘定元帳AI分析エラー (${accountName}):`, error);
      // エラーの詳細をログに出力
      if (error.message) {
        console.error(`エラーメッセージ: ${error.message}`);
      }
      if (error.status) {
        console.error(`HTTPステータス: ${error.status}`);
      }
      if (error.response) {
        console.error(`エラーレスポンス:`, error.response);
      }
      // エラーが発生した場合は、元の検討事項の代わりにエラーメッセージを返す
      return `AI分析に失敗しました（${error.message || '不明なエラー'}）`;
    }
  }

  /**
   * 複数の検討結果を一括で補強
   */
  async enhanceResults(results: CheckResult[]): Promise<CheckResult[]> {
    if (!config.gemini.apiKey) {
      // APIキーが設定されていない場合は元の結果を返す
      return results;
    }

    try {
      // 各検討結果に対してAI分析を実行（並列処理で効率化）
      // ただし、大量のリクエストを避けるため、最大10件までに制限
      const resultsToEnhance = results.slice(0, 10);
      const resultsToKeep = results.slice(10);
      
      const promises = resultsToEnhance.map(async (result) => {
        try {
          // レート制限を避けるため、少し待機
          await new Promise(resolve => setTimeout(resolve, 100));
          const enhancedConsideration = await this.enhanceConsideration(
            result.accountName,
            result.consideration
          );
          return {
            ...result,
            consideration: enhancedConsideration,
          };
        } catch (error) {
          console.error(`AI分析エラー (${result.accountName}):`, error);
          // エラーが発生した場合は元の結果を返す
          return result;
        }
      });

      // すべてのAI分析が完了するまで待つ
      const enhancedResults = await Promise.all(promises);
      // 補強した結果と元の結果を結合
      return [...enhancedResults, ...resultsToKeep];
    } catch (error) {
      console.error('AI分析一括処理エラー:', error);
      // エラーが発生した場合は元の結果を返す
      return results;
    }
  }
}

