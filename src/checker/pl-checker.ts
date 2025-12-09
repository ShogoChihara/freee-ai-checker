import { FreeeTrialBalance, FreeeJournal, FreeeAccount, CheckResult, TaxStatusInfo } from '../types/freee';

export class PLChecker {
  /**
   * P/L（損益計算書）の検討を実行
   * すべての勘定科目に対して検討事項を出力
   */
  check(
    trialBalances: FreeeTrialBalance[],
    journals: FreeeJournal[],
    accounts: FreeeAccount[],
    taxStatusInfo?: TaxStatusInfo
  ): CheckResult[] {
    const results: CheckResult[] = [];

    // undefinedや空配列の場合のチェック
    if (!trialBalances) trialBalances = [];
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
      const balanceInfo = `当期発生額: ${balance.toLocaleString()}円（借方: ${debitBalance.toLocaleString()}円、貸方: ${creditBalance.toLocaleString()}円）`;

      // 科目タイプ別の検討事項
      if (safeIncludes(accountName, '売上高') || safeIncludes(accountName, '売上') && !safeIncludes(accountName, '売上原価')) {
        if (balance === 0) {
          consideration = `${balanceInfo}【要確認】売上が計上されていません 計上漏れがないか確認してください`;
        } else {
          consideration = `${balanceInfo} 収益認識基準に基づき、売上の期間帰属が正しく処理されているか確認してください（特に期末前後の計上時期） 期ずれの売り上げがないか確認してください 決算の翌月以降の入金チェック、納品済みの未請求や請負で未完了のプロジェクトを確認してください`;
        }
      } else if (safeIncludes(accountName, '期首棚卸高')) {
        // 消費税区分に基づいた検討事項を生成
        if (taxStatusInfo && taxStatusInfo.previousPeriod === '免税事業者' && taxStatusInfo.currentPeriod === '原則課税') {
          consideration = `${balanceInfo}【要確認】前期免税事業者かつ今期原則課税のため、消費税の棚卸調整が必要です`;
        } else if (taxStatusInfo && taxStatusInfo.previousPeriod !== '不明' && taxStatusInfo.currentPeriod !== '不明') {
          consideration = `${balanceInfo} 前期${taxStatusInfo.previousPeriod}、当期${taxStatusInfo.currentPeriod} 消費税の棚卸調整要否を確認してください`;
        } else {
          consideration = `${balanceInfo} 前期免税事業者かつ今期原則課税の場合、消費税の棚卸調整が必要です`;
        }
      } else if (safeIncludes(accountName, '売上原価') || safeIncludes(accountName, '仕入')) {
        // 総勘定元帳から品目タグの付けもれをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals.filter(j => j.account_item_id === accountId);
        const itemsWithoutTag = accountJournals.filter(j => !j.item_name || j.item_name.trim() === '').length;
        const totalJournals = accountJournals.length;
        
        let tagCheck = '';
        if (totalJournals > 0 && itemsWithoutTag > 0) {
          const tagCoverage = ((totalJournals - itemsWithoutTag) / totalJournals * 100).toFixed(1);
          tagCheck = ` 品目タグ未設定: ${itemsWithoutTag}件/${totalJournals}件（カバレッジ: ${tagCoverage}%）`;
        }
        
        consideration = `${balanceInfo} 主要取引先には取引先タグを設定してインボイス管理を確認してください${tagCheck}`;
      } else if (safeIncludes(accountName, '期末棚卸高')) {
        // 消費税区分に基づいた検討事項を生成
        // 注：翌期の消費税区分は取得できないため、当期が原則課税の場合に注意喚起
        if (taxStatusInfo && taxStatusInfo.currentPeriod === '原則課税') {
          consideration = `${balanceInfo}【要確認】今期原則課税のため、翌期が免税事業者の場合は消費税の棚卸調整が必要です 税込または税抜経理の確認をしてください`;
        } else if (taxStatusInfo && taxStatusInfo.currentPeriod !== '不明') {
          consideration = `${balanceInfo} 当期${taxStatusInfo.currentPeriod} 税込または税抜経理の確認をしてください 翌期が免税事業者の場合は消費税の棚卸調整が必要です`;
        } else {
          consideration = `${balanceInfo} 税込または税抜経理の確認をしてください 今期原則課税かつ翌期免税事業者の場合消費税の棚卸調整が必要です`;
        }
      } else if (safeIncludes(accountName, '役員報酬')) {
        consideration = `${balanceInfo} 定期同額の確認をしてください`;
      } else if (safeIncludes(accountName, '役員賞与')) {
        consideration = `${balanceInfo} 事前確定の提出確認をしてください 今期も提出する場合は注意してください`;
      } else if (safeIncludes(accountName, '給与') || safeIncludes(accountName, '給料') || safeIncludes(accountName, '賃金') || safeIncludes(accountName, '給与手当')) {
        consideration = `${balanceInfo} 家族などみなし役員に該当する者がいる場合は注意してください 人件費明細を作成してください 所得拡大の確認をしてください`;
      } else if (safeIncludes(accountName, '賞与')) {
        consideration = `${balanceInfo} 賞与引当金との整合性、源泉徴収を確認してください`;
      } else if (safeIncludes(accountName, '法定福利費')) {
        consideration = `${balanceInfo} 社会保険料の会社負担分が適切に計上されているか確認してください`;
      } else if (safeIncludes(accountName, '福利厚生費')) {
        consideration = `${balanceInfo} 従業員に対する対象外（香典祝金ギフト券など）を確認してください`;
      } else if (safeIncludes(accountName, '外注費')) {
        consideration = `${balanceInfo} 期を跨ぐ売上に係る費用が含まれていないか確認してください`;
      } else if (safeIncludes(accountName, '広告宣伝費')) {
        consideration = `${balanceInfo} 協賛があった場合は詳細確認をしてください`;
      } else if (safeIncludes(accountName, '旅費') || safeIncludes(accountName, '交通費') || safeIncludes(accountName, '旅費交通費')) {
        consideration = `${balanceInfo} 決算期以降出発の航空券や乗車券または宿泊費などがある場合は前払費用に振替してください 宿泊税を確認してください`;
      } else if (safeIncludes(accountName, '租税公課')) {
        // 総勘定元帳から品目タグの付けもれをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals.filter(j => j.account_item_id === accountId);
        const itemsWithoutTag = accountJournals.filter(j => !j.item_name || j.item_name.trim() === '').length;
        const totalJournals = accountJournals.length;
        
        let tagCheck = '';
        if (totalJournals > 0 && itemsWithoutTag > 0) {
          const tagCoverage = ((totalJournals - itemsWithoutTag) / totalJournals * 100).toFixed(1);
          tagCheck = ` 品目タグ未設定: ${itemsWithoutTag}件/${totalJournals}件（カバレッジ: ${tagCoverage}%）`;
        }
        
        consideration = `${balanceInfo} 全てに品目タグを付与してください 損金不算入のものがある場合は検討表に記載してください${tagCheck}`;
      } else if (safeIncludes(accountName, '地代家賃') || safeIncludes(accountName, '賃借料')) {
        // 総勘定元帳から金額のぶれをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals.filter(j => j.account_item_id === accountId);
        const amounts = accountJournals.map(j => Math.abs(j.amount || 0)).filter(a => a > 0);
        
        let amountCheck = '';
        if (amounts.length > 1) {
          const avgAmount = amounts.reduce((sum, a) => sum + a, 0) / amounts.length;
          const maxAmount = Math.max(...amounts);
          const minAmount = Math.min(...amounts);
          const variance = maxAmount - minAmount;
          const varianceRate = avgAmount > 0 ? (variance / avgAmount * 100).toFixed(1) : 0;
          
          if (varianceRate > 10) { // 10%以上の変動がある場合
            amountCheck = ` 金額変動: 最大${maxAmount.toLocaleString()}円、最小${minAmount.toLocaleString()}円、変動率${varianceRate}%`;
          }
        }
        
        consideration = `${balanceInfo} 移転や新規契約があった場合は契約書を添付してください${amountCheck}`;
      } else if (safeIncludes(accountName, '保険料')) {
        consideration = `${balanceInfo} 契約毎に品目タグをつける保険契約を確認し資産計上が必要なものがないか確認してください`;
      } else if (safeIncludes(accountName, 'リース料')) {
        // 総勘定元帳から金額のぶれと品目タグをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals.filter(j => j.account_item_id === accountId);
        const amounts = accountJournals.map(j => Math.abs(j.amount || 0)).filter(a => a > 0);
        const itemsWithoutTag = accountJournals.filter(j => !j.item_name || j.item_name.trim() === '').length;
        const totalJournals = accountJournals.length;
        
        let checks = '';
        if (amounts.length > 1) {
          const avgAmount = amounts.reduce((sum, a) => sum + a, 0) / amounts.length;
          const maxAmount = Math.max(...amounts);
          const minAmount = Math.min(...amounts);
          const variance = maxAmount - minAmount;
          const varianceRate = avgAmount > 0 ? (variance / avgAmount * 100).toFixed(1) : 0;
          
          if (varianceRate > 10) {
            checks += ` 金額変動: 最大${maxAmount.toLocaleString()}円、最小${minAmount.toLocaleString()}円、変動率${varianceRate}%`;
          }
        }
        if (totalJournals > 0 && itemsWithoutTag > 0) {
          const tagCoverage = ((totalJournals - itemsWithoutTag) / totalJournals * 100).toFixed(1);
          checks += ` 品目タグ未設定: ${itemsWithoutTag}件/${totalJournals}件（カバレッジ: ${tagCoverage}%）`;
        }
        
        consideration = `${balanceInfo} 契約毎に品目タグ（契約満了日を記載）をつけてください また、8%の契約が残っている場合は税率注意してください${checks}`;
      } else if (safeIncludes(accountName, '消耗品費')) {
        consideration = `${balanceInfo} 10万円以上の取引があれば資産計上が必要です 10万円以上で資産計上不要のものは備考欄にその旨を記載してください`;
      } else if (safeIncludes(accountName, '水道光熱費')) {
        // 総勘定元帳から品目タグの付けもれをチェック
        const accountId = tb.account_item_id;
        const accountJournals = journals.filter(j => j.account_item_id === accountId);
        const itemsWithoutTag = accountJournals.filter(j => !j.item_name || j.item_name.trim() === '').length;
        const totalJournals = accountJournals.length;
        
        let tagCheck = '';
        if (totalJournals > 0 && itemsWithoutTag > 0) {
          const tagCoverage = ((totalJournals - itemsWithoutTag) / totalJournals * 100).toFixed(1);
          tagCheck = ` 品目タグ未設定: ${itemsWithoutTag}件/${totalJournals}件（カバレッジ: ${tagCoverage}%）`;
        }
        
        consideration = `${balanceInfo} 品目タグを付与してください${tagCheck}`;
      } else if (safeIncludes(accountName, '接待交際費') || safeIncludes(accountName, '交際費') || safeIncludes(accountName, '交際接待費')) {
        consideration = `${balanceInfo}【要確認】飲食費や接待費が交際費として正しく集計されているか確認してください インボイスまたは免税事業者からの領収書等の保存要件を満たしているか確認してください 8%手土産、対象外香典祝金ギフト券など ゴルフ場利用税を確認してください`;
      } else if (safeIncludes(accountName, '寄付金') || safeIncludes(accountName, '寄附金')) {
        consideration = `${balanceInfo}【要確認】領収書の確認をしてください 別表作成のチェックボックスを確認してください`;
      } else if (safeIncludes(accountName, '通信費')) {
        consideration = `${balanceInfo} 通信費の内容を確認してください`;
      } else if (safeIncludes(accountName, '雑費')) {
        if (balance > 0) {
          consideration = `${balanceInfo}【要確認】雑費の内容を精査し、適切な勘定科目への振替を検討してください`;
        } else {
          consideration = `${balanceInfo} 問題ありません`;
        }
      } else if (safeIncludes(accountName, '雑収入') || safeIncludes(accountName, '雑益')) {
        consideration = `${balanceInfo} 内容が不明確な雑益がないか確認してください 現金過不足などは原因を究明し、適切な勘定科目に振り替えられているか確認してください 社宅があった場合の期間対応がとれているか確認してください`;
      } else if (safeIncludes(accountName, '雑損失') || safeIncludes(accountName, '雑損')) {
        consideration = `${balanceInfo} 内容が不明確な雑損失がないか確認してください 現金過不足などは原因を究明し、適切な勘定科目に振り替えられているか確認してください`;
      } else if (safeIncludes(accountName, '受取配当金')) {
        consideration = `${balanceInfo} 資料添付をしてください 別表作成のチェックボックスを確認してください`;
      } else if (safeIncludes(accountName, '受取利息')) {
        consideration = `${balanceInfo} 源泉所得税の処理、益金不算入の適用を確認してください`;
      } else if (safeIncludes(accountName, '貸倒損失') || safeIncludes(accountName, '貸倒')) {
        consideration = `${balanceInfo}【要確認】貸倒れの事実、損金算入要件を確認してください`;
      } else if (safeIncludes(accountName, '修繕費')) {
        consideration = `${balanceInfo} 資本的支出との区分が適切か確認してください`;
      } else if (safeIncludes(accountName, '減価償却費')) {
        consideration = `${balanceInfo} 固定資産台帳との整合性、償却計算の正確性を確認してください`;
      } else if (safeIncludes(accountName, '支払手数料') || safeIncludes(accountName, '手数料')) {
        consideration = `${balanceInfo} 内容の妥当性を確認してください`;
      } else if (safeIncludes(accountName, '支払利息') || safeIncludes(accountName, '利息')) {
        consideration = `${balanceInfo} 借入金との整合性、未払利息の計上を確認してください`;
      } else if (safeIncludes(accountName, '固定資産売却') || safeIncludes(accountName, '売却益') || safeIncludes(accountName, '売却損')) {
        consideration = `${balanceInfo}【要確認】売却価額、帳簿価額の計算を確認してください`;
      } else if (safeIncludes(accountName, '法人税') || safeIncludes(accountName, '住民税') || safeIncludes(accountName, '事業税')) {
        consideration = `${balanceInfo} 税額計算との整合性を確認してください`;
      } else {
        // その他の科目
        if (balance === 0) {
          consideration = `${balanceInfo} 当期発生なし`;
        } else {
          consideration = `${balanceInfo} 計上内容の妥当性を確認してください`;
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

