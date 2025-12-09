import { FreeeTrialBalance, FreeeJournal, FreeeAccount, CheckResult, TaxStatusInfo } from '../types/freee';

export class CRChecker {
  /**
   * C/R（製造原価報告書）の検討を実行
   * すべての勘定科目に対して検討事項を出力
   */
  check(
    trialBalances: FreeeTrialBalance[],
    accounts: FreeeAccount[],
    taxStatusInfo?: TaxStatusInfo,
    journals?: FreeeJournal[]
  ): CheckResult[] {
    const results: CheckResult[] = [];

    // undefinedや空配列の場合は空の結果を返す
    if (!trialBalances || trialBalances.length === 0) {
      return results;
    }

    // undefinedや空配列の場合のチェック
    if (!journals) journals = [];

    // 安全にincludesを呼び出すヘルパー関数
    const safeIncludes = (str: string | undefined | null, search: string): boolean => {
      return str ? str.includes(search) : false;
    };

    // 勘定科目のみをフィルタリング（大分類・中分類を除外）
    // account_item_id が存在し、0より大きい場合のみ勘定科目とみなす
    const accountItems = trialBalances.filter(tb => 
      tb.account_item_id && tb.account_item_id > 0
    );

    // すべての勘定科目に対して検討事項を生成
    accountItems.forEach(tb => {
      const balance = tb.closing_balance || 0;
      const openingBalance = tb.opening_balance || 0;
      const debitBalance = tb.debit_balance || 0;
      const creditBalance = tb.credit_balance || 0;
      
      // 残高が0で、期首残高も0、借方・貸方の発生額も0の場合は除外
      if (balance === 0 && openingBalance === 0 && debitBalance === 0 && creditBalance === 0) {
        return;
      }
      
      const accountName = tb.account_item_name || '不明な勘定科目';
      const categoryName = tb.account_category_name || '';

      let consideration = '';

      // 残高情報
      const balanceInfo = `期首残高: ${openingBalance.toLocaleString()}円 → 期末残高: ${balance.toLocaleString()}円（借方: ${debitBalance.toLocaleString()}円、貸方: ${creditBalance.toLocaleString()}円）`;

      // 科目タイプ別の検討事項
      if (safeIncludes(accountName, '材料費') || safeIncludes(accountName, '原材料')) {
        consideration = `${balanceInfo} 材料の在庫管理、実地棚卸との一致を確認してください`;
      } else if (safeIncludes(accountName, '労務費') || safeIncludes(accountName, '直接労務費')) {
        consideration = `${balanceInfo} 直接作業員の給与計算、作業時間の記録を確認してください`;
      } else if (safeIncludes(accountName, '経費') || safeIncludes(accountName, '製造間接費')) {
        // 総勘定元帳から品目タグの付けもれをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals?.filter(j => j.account_item_id === accountId) || [];
        const itemsWithoutTag = accountJournals.filter(j => !j.item_name || j.item_name.trim() === '').length;
        const totalJournals = accountJournals.length;
        
        let tagCheck = '';
        if (totalJournals > 0 && itemsWithoutTag > 0) {
          const tagCoverage = ((totalJournals - itemsWithoutTag) / totalJournals * 100).toFixed(1);
          tagCheck = ` 品目タグ未設定: ${itemsWithoutTag}件/${totalJournals}件（カバレッジ: ${tagCoverage}%）`;
        }
        
        consideration = `${balanceInfo} 製造に関連する経費の計上漏れがないか確認してください${tagCheck}`;
      } else if (safeIncludes(accountName, '仕掛品')) {
        consideration = `${balanceInfo} 仕掛品の実地棚卸、完成度の評価を確認してください`;
      } else if (safeIncludes(accountName, '製品') || safeIncludes(accountName, '完成品')) {
        consideration = `${balanceInfo} 製品の実地棚卸、評価損の計上要否を確認してください`;
      } else if (safeIncludes(accountName, '売上原価')) {
        consideration = `${balanceInfo} 売上原価の計算方法（先入先出法、平均法等）が適切か確認してください`;
      } else if (safeIncludes(accountName, '製造原価') || safeIncludes(accountName, '総製造原価')) {
        consideration = `${balanceInfo} 材料費、労務費、経費の集計が正確か確認してください`;
      } else {
        // その他の科目
        if (balance < 0) {
          consideration = `${balanceInfo}【要確認】マイナス残高です 計上内容を確認してください`;
        } else if (balance === 0 && openingBalance !== 0) {
          consideration = `${balanceInfo} 期中に残高が解消されています 処理内容を確認してください`;
        } else {
          consideration = `${balanceInfo} 残高の妥当性を確認してください`;
        }
      }

      results.push({
        accountName,
        consideration,
      });
    });

    return results;
  }
}

