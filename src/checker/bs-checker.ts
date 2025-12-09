import { FreeeTrialBalance, FreeeJournal, FreeeAccount, CheckResult, TaxStatusInfo, FreeeWalletable } from '../types/freee';

export class BSChecker {
  /**
   * B/S（貸借対照表）の検討を実行
   * すべての勘定科目に対して検討事項を出力
   */
  check(
    trialBalances: FreeeTrialBalance[],
    accounts: FreeeAccount[],
    taxStatusInfo?: TaxStatusInfo,
    walletables?: FreeeWalletable[],
    journals?: FreeeJournal[]
  ): CheckResult[] {
    const results: CheckResult[] = [];

    // undefinedや空配列の場合は空の結果を返す
    if (!trialBalances || trialBalances.length === 0) {
      return results;
    }

    // 安全にincludesを呼び出すヘルパー関数
    const safeIncludes = (str: string | undefined | null, search: string): boolean => {
      return str ? str.includes(search) : false;
    };

    // 検討事項を分割するヘルパー関数
    const splitConsiderations = (consideration: string): string[] => {
      // 「確認してください」「確認」「要確認」などのキーワードで分割
      const keywords = ['確認してください', '確認', '要確認', '確認すべき', '確認が必要', '確認が必要です', '確認をお願い', '確認をお願いします', '口座残高を突合', 'タイムラインと突合', '残高を確認'];
      const parts: string[] = [];
      let currentPart = '';
      
      // 文を分割（句点や改行で分割）
      const sentences = consideration.split(/[。\n]/).filter(s => s.trim());
      
      sentences.forEach(sentence => {
        const trimmed = sentence.trim();
        if (!trimmed) return;
        
        // キーワードが含まれている場合は新しい項目として追加
        if (keywords.some(keyword => trimmed.includes(keyword))) {
          if (currentPart) {
            parts.push(currentPart.trim());
            currentPart = '';
          }
          parts.push(trimmed);
        } else {
          // キーワードが含まれていない場合は現在の項目に追加
          if (currentPart) {
            currentPart += ' ' + trimmed;
          } else {
            currentPart = trimmed;
          }
        }
      });
      
      // 残りの部分を追加
      if (currentPart) {
        parts.push(currentPart.trim());
      }
      
      // 分割できなかった場合は元の検討事項をそのまま返す
      return parts.length > 0 ? parts : [consideration];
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
      if (safeIncludes(accountName, '現金') || safeIncludes(accountName, '小口現金')) {
        if (balance < 0) {
          consideration = `${balanceInfo}【要確認】マイナス残高です 出納帳と残高突合を確認してください`;
        } else {
          consideration = `${balanceInfo} 出納帳と残高突合を確認してください`;
        }
      } else if (safeIncludes(accountName, '預金') || safeIncludes(accountName, '普通預金') || safeIncludes(accountName, '当座預金') || safeIncludes(accountName, '定期預金')) {
        // 口座残高と試算表残高を比較
        const accountId = tb.account_item_id;
        
        // デバッグ用ログ
        console.log(`預金科目チェック: ${accountName} (ID: ${accountId}), 残高: ${balance.toLocaleString()}円`);
        console.log(`  利用可能な口座数: ${walletables?.length || 0}件`);
        if (walletables && walletables.length > 0) {
          walletables.forEach(w => {
            console.log(`    口座: ${w.name}, ID: ${w.id}, 残高: ${w.balance?.toLocaleString() || 0}円, 勘定科目ID: ${w.account_item_id || 'なし'}, 勘定科目名: ${w.account_item_name || 'なし'}`);
          });
        }
        
        // 勘定科目名でマッチング（account_item_idだけでなく、勘定科目名でもマッチング）
        const relatedWalletables = walletables?.filter(w => {
          // account_item_idでマッチング
          if (w.account_item_id && w.account_item_id === accountId) {
            console.log(`    マッチ: ${w.name} (account_item_id: ${w.account_item_id})`);
            return true;
          }
          // 勘定科目名でマッチング（部分一致）
          if (w.account_item_name && safeIncludes(w.account_item_name, accountName)) {
            console.log(`    マッチ: ${w.name} (account_item_name: ${w.account_item_name})`);
            return true;
          }
          // 口座名でマッチング（部分一致）
          if (w.name && (safeIncludes(w.name, accountName) || safeIncludes(accountName, w.name))) {
            console.log(`    マッチ: ${w.name} (口座名)`);
            return true;
          }
          return false;
        }) || [];
        
        console.log(`  関連する口座数: ${relatedWalletables.length}件`);
        
        let baseConsideration = '';
        if (balance < 0) {
          baseConsideration = `${balanceInfo}【要確認】マイナス残高です`;
        } else {
          baseConsideration = balanceInfo;
        }
        
        // 連携している口座がある場合とない場合で検討事項を分ける
        if (relatedWalletables.length > 0) {
          // 連携している口座がある場合：「タイムラインと突合」
          const considerations: string[] = [baseConsideration];
          
          relatedWalletables.forEach(walletable => {
            const walletableBalance = walletable.balance || 0;
            const difference = Math.abs(balance - walletableBalance);
            
            console.log(`    口座: ${walletable.name}, 残高: ${walletableBalance.toLocaleString()}円, 差額: ${difference.toLocaleString()}円`);
            
            // 残高が一致しない場合（1円以上の差がある場合）
            if (difference >= 1) {
              considerations.push(`タイムラインと突合（${walletable.name}: 試算表残高 ${balance.toLocaleString()}円、口座残高 ${walletableBalance.toLocaleString()}円、差額 ${difference.toLocaleString()}円）`);
            } else {
              considerations.push(`タイムラインと突合（${walletable.name}: 一致）`);
            }
          });
          
          consideration = considerations.join(' ');
        } else {
          // 連携していない口座の場合：「残高を確認」
          consideration = `${baseConsideration} 残高を確認`;
        }
      } else if (safeIncludes(accountName, '売掛金')) {
        // 総勘定元帳から取引先ごとの内訳を取得
        const accountId = tb.account_item_id;
        const accountJournals = journals?.filter(j => j.account_item_id === accountId) || [];
        
        // 取引先ごとに集計（借方=売掛金増加、貸方=回収）
        const partnerBalances = new Map<string, { 
          debit: number; 
          credit: number; 
          balance: number;
          oldestDate: string;
          latestDate: string;
          unpaidCount: number;
        }>();
        
        accountJournals.forEach(j => {
          const partnerName = j.partner_name || '取引先不明';
          const existing = partnerBalances.get(partnerName) || {
            debit: 0,
            credit: 0,
            balance: 0,
            oldestDate: j.issue_date || '',
            latestDate: j.issue_date || '',
            unpaidCount: 0,
          };
          
          existing.debit += j.debit || 0;
          existing.credit += j.credit || 0;
          existing.balance = existing.debit - existing.credit;
          
          // 日付の更新
          if (j.issue_date) {
            if (!existing.oldestDate || j.issue_date < existing.oldestDate) {
              existing.oldestDate = j.issue_date;
            }
            if (!existing.latestDate || j.issue_date > existing.latestDate) {
              existing.latestDate = j.issue_date;
            }
          }
          
          // 借方（売掛金発生）のみで貸方（回収）がない取引を未決済としてカウント
          if (j.debit > 0 && j.credit === 0) {
            existing.unpaidCount++;
          }
          
          partnerBalances.set(partnerName, existing);
        });
        
        // 未決済の取引先をピックアップ（残高が0より大きく、回収がない、または回収サイクルが長い）
        const today = new Date();
        const unpaidPartners: string[] = [];
        const longCyclePartners: string[] = [];
        
        partnerBalances.forEach((data, partnerName) => {
          if (data.balance > 0) {
            // 最新の取引日から経過日数を計算
            if (data.latestDate) {
              const latestDate = new Date(data.latestDate);
              const daysDiff = Math.floor((today.getTime() - latestDate.getTime()) / (1000 * 60 * 60 * 24));
              
              // 60日以上経過している場合は長期未回収
              if (daysDiff >= 60) {
                longCyclePartners.push(`${partnerName}: ${data.balance.toLocaleString()}円（${daysDiff}日経過）`);
              }
            }
            
            // 未決済の取引がある場合
            if (data.unpaidCount > 0) {
              unpaidPartners.push(`${partnerName}: ${data.balance.toLocaleString()}円（未決済${data.unpaidCount}件）`);
            }
          }
        });
        
        let detailInfo = '';
        if (unpaidPartners.length > 0 || longCyclePartners.length > 0) {
          detailInfo = '\n【未決済・長期未回収の取引先】';
          if (unpaidPartners.length > 0) {
            detailInfo += `\n未決済: ${unpaidPartners.slice(0, 10).join('、')}`;
            if (unpaidPartners.length > 10) {
              detailInfo += ` 他${unpaidPartners.length - 10}件`;
            }
          }
          if (longCyclePartners.length > 0) {
            detailInfo += `\n長期未回収（60日以上）: ${longCyclePartners.slice(0, 10).join('、')}`;
            if (longCyclePartners.length > 10) {
              detailInfo += ` 他${longCyclePartners.length - 10}件`;
            }
          }
        }
        
        consideration = `${balanceInfo} 回収サイクルが2月以上ある場合や回収方法が特殊な場合はその旨を記載してください${detailInfo}`;
      } else if (safeIncludes(accountName, '貸倒引当金')) {
        consideration = `${balanceInfo} 実質的に債権とみられないものの確認をしてください`;
      } else if (safeIncludes(accountName, '未収入金')) {
        consideration = `${balanceInfo} 請求書に基づき期末までに発生した未収入金が漏れなく計上されているか確認してください 認定利息計算時は計算資料を添付してください`;
      } else if (safeIncludes(accountName, '前払費用') || safeIncludes(accountName, '前払')) {
        consideration = `${balanceInfo} 短期前払費用（1年以内の役務提供）の要件を満たしているか確認してください 期間按分は正しく行われているか確認してください 社宅家賃の計上漏れはないか確認してください`;
      } else if (safeIncludes(accountName, '受取手形')) {
        consideration = `${balanceInfo} 手形台帳との一致、不渡りリスクを確認してください`;
      } else if (safeIncludes(accountName, '棚卸資産') || safeIncludes(accountName, '商品') || safeIncludes(accountName, '製品') || safeIncludes(accountName, '仕掛品') || safeIncludes(accountName, '原材料')) {
        consideration = `${balanceInfo} 実地棚卸結果との一致、評価損の計上要否を確認してください`;
      } else if (safeIncludes(accountName, '立替金') || safeIncludes(accountName, '仮払金')) {
        if (balance !== 0) {
          consideration = `${balanceInfo}【要確認】未精算残高があります 内容を確認し、適切に精算処理を行ってください`;
        } else {
          consideration = `${balanceInfo} 問題ありません`;
        }
      } else if (safeIncludes(accountName, '貸付金')) {
        consideration = `${balanceInfo} 貸付先の回収可能性、利息計上の適切性を確認してください`;
      } else if (safeIncludes(accountName, '建物') || safeIncludes(accountName, '構築物') || safeIncludes(accountName, '機械') || safeIncludes(accountName, '車両') || safeIncludes(accountName, '器具備品') || safeIncludes(accountName, '備品')) {
        consideration = `${balanceInfo} 固定資産台帳と残高突合を確認してください 今期取得分は資料を添付してください 中古耐用年数を使用する場合の計算根拠を確認してください`;
      } else if (safeIncludes(accountName, '土地')) {
        consideration = `${balanceInfo} 登記簿との一致、減損の要否を確認してください`;
      } else if (safeIncludes(accountName, '減価償却累計額')) {
        consideration = `${balanceInfo} 償却計算の正確性を確認してください`;
      } else if (safeIncludes(accountName, '投資有価証券') || safeIncludes(accountName, '有価証券')) {
        consideration = `${balanceInfo} 時価評価、減損の要否を確認してください`;
      } else if (safeIncludes(accountName, '敷金') || safeIncludes(accountName, '保証金')) {
        consideration = `${balanceInfo} 契約書との一致、回収可能性を確認してください`;
      } else if (safeIncludes(accountName, '買掛金')) {
        consideration = `${balanceInfo} 未決済のステータス確認をしてください 滞留しているものはないか確認してください`;
      } else if (safeIncludes(accountName, '未払金') || safeIncludes(accountName, '未払費用')) {
        consideration = `${balanceInfo} 請求書に基づき期末までに発生した未払費用や未払金が漏れなく計上されているか確認してください 未決済のステータス確認をしてください 滞留しているものはないか確認してください`;
      } else if (safeIncludes(accountName, 'クレジット') || safeIncludes(accountName, 'クレジット口座')) {
        consideration = `${balanceInfo} 明細書をもとに理論値があっているかの確認をしてください`;
      } else if (safeIncludes(accountName, '預り金') || safeIncludes(accountName, '仮受金')) {
        if (balance !== 0) {
          consideration = `${balanceInfo}【要確認】源泉の納付漏れ等があった場合は記載してください 納特時に決算検討を要確認してください`;
        } else {
          consideration = `${balanceInfo} 問題ありません`;
        }
      } else if (safeIncludes(accountName, '前受金') || safeIncludes(accountName, '前受収益')) {
        consideration = `${balanceInfo} 前受収益の計上漏れはないか確認してください 期間按分は正しく行われているか確認してください`;
      } else if (safeIncludes(accountName, '借入金') || safeIncludes(accountName, '短期借入金')) {
        consideration = `${balanceInfo} 借入金残高証明書との一致、利息計上の適切性を確認してください`;
      } else if (safeIncludes(accountName, '長期借入金')) {
        consideration = `${balanceInfo} 返済予定表の添付必須です ない場合はその旨記載してください`;
      } else if (safeIncludes(accountName, '長期未払金')) {
        consideration = `${balanceInfo} 帳簿と決算書上の金額に差異がないか確認してください 金額の差異が発生している場合は、その原因を特定し修正済みか確認してください`;
      } else if (safeIncludes(accountName, '納税充当金') || safeIncludes(accountName, '納税準備金')) {
        consideration = `${balanceInfo} 納付税額一覧表に基づき、納税充当金の計上額と納付期日が正しく処理されているか確認してください`;
      } else if (safeIncludes(accountName, '引当金')) {
        consideration = `${balanceInfo} 引当金計上の妥当性、計算根拠を確認してください 戻入額の処理が正しいか確認してください`;
      } else if (safeIncludes(accountName, '資本金') || safeIncludes(accountName, '資本剰余金')) {
        consideration = `${balanceInfo} 期中異動はないか確認してください 1億円を超える場合は外形標準課税となるため減資の提案・検討をしてください`;
      } else if (safeIncludes(accountName, '利益剰余金') || safeIncludes(accountName, '繰越利益')) {
        consideration = `${balanceInfo} 前期繰越額との整合性を確認してください`;
      } else {
        // その他の科目
        if (balance < 0 && !safeIncludes(categoryName, '負債') && !safeIncludes(categoryName, '純資産')) {
          consideration = `${balanceInfo}【要確認】マイナス残高です 計上内容を確認してください`;
        } else if (balance === 0 && openingBalance !== 0) {
          consideration = `${balanceInfo} 期中に残高が解消されています 処理内容を確認してください`;
        } else {
          consideration = `${balanceInfo} 残高の妥当性を確認してください`;
        }
      }

      // 検討事項を分割（considerations配列を作成）
      const considerations = splitConsiderations(consideration);
      
      results.push({
        accountName,
        consideration,
        considerations: considerations,
      });
    });

    return results;
  }
}

