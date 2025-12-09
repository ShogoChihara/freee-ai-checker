import axios, { AxiosInstance } from 'axios';
import { config } from '../config';
import {
  FreeeAccount,
  FreeeJournal,
  FreeeTrialBalance,
  FreeeTax,
  FreeeCompany,
  FreeeWalletable,
} from '../types/freee';

export class FreeeClient {
  private client: AxiosInstance;
  private accessToken: string;
  private companyId: number;

  constructor(accessToken?: string, companyId?: number) {
    this.accessToken = accessToken || config.freee.accessToken;
    this.companyId = companyId || config.freee.companyId;
    this.client = axios.create({
      baseURL: config.freee.baseUrl,
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * アクセストークンを更新
   */
  setAccessToken(token: string): void {
    this.accessToken = token;
    this.client.defaults.headers['Authorization'] = `Bearer ${token}`;
  }

  /**
   * 勘定科目一覧を取得
   */
  async getAccounts(): Promise<FreeeAccount[]> {
    try {
      console.log(`勘定科目取得リクエスト: company_id=${this.companyId}`);
      console.log(`リクエストURL: ${this.client.defaults.baseURL}/api/1/accounts`);
      
      // 勘定科目マスターを取得（account_itemsエンドポイントを使用）
      const response = await this.client.get('/api/1/account_items', {
        params: {
          company_id: this.companyId,
        },
      });
      
      console.log(`勘定科目取得レスポンス: ${response.data.account_items?.length || 0}件`);
      
      // account_itemsの形式をFreeeAccountに変換
      const accountItems = response.data.account_items || [];
      return accountItems.map((item: any) => ({
        id: item.id,
        name: item.name,
        shortcut: item.shortcut || '',
        shortcut_num: item.shortcut_num || '',
        category: item.category || '',
        category_type: item.category_type || '',
        tax_code: item.tax_code || 0,
        account_category: item.account_category || '',
        account_item_id: item.id,
        account_item_name: item.name,
        corresponding_income_name: item.corresponding_income_name || '',
        corresponding_expense_name: item.corresponding_expense_name || '',
        corresponding_income_id: item.corresponding_income_id || 0,
        corresponding_expense_id: item.corresponding_expense_id || 0,
        items: [],
      }));
    } catch (error: any) {
      console.error('勘定科目取得エラー:', error);
      if (error.response) {
        console.error('エラーレスポンス:', error.response.data);
        console.error('ステータスコード:', error.response.status);
        console.error('リクエストURL:', error.config?.url);
        console.error('リクエストパラメータ:', error.config?.params);
        
        // 404エラーの場合、別のエンドポイントを試す
        if (error.response.status === 404) {
          console.log('account_itemsエンドポイントが見つかりません。accountsエンドポイントを試します...');
          try {
            const response = await this.client.get('/api/1/accounts', {
              params: {
                company_id: this.companyId,
              },
            });
            return response.data.accounts || [];
          } catch (retryError: any) {
            console.error('accountsエンドポイントも失敗:', retryError);
            throw retryError;
          }
        }
      }
      throw error;
    }
  }

  /**
   * 仕訳データを取得（取引データと振替伝票から構築）
   */
  async getJournals(startDate?: string, endDate?: string): Promise<FreeeJournal[]> {
    const journals: FreeeJournal[] = [];
    
    // 取引データ（deals）を取得
    try {
      console.log('取引データ取得開始...');
      const dealsParams: any = {
        company_id: this.companyId,
        limit: 100,
      };
      if (startDate) dealsParams.start_issue_date = startDate;
      if (endDate) dealsParams.end_issue_date = endDate;

      const dealsResponse = await this.client.get('/api/1/deals', { params: dealsParams });
      const deals = dealsResponse.data.deals || [];
      console.log(`取引データ取得: ${deals.length}件`);
      
      // 取引データをジャーナル形式に変換
      for (const deal of deals) {
        for (const detail of deal.details || []) {
          journals.push({
            id: deal.id,
            company_id: this.companyId,
            issue_date: deal.issue_date || '',
            due_date: deal.due_date || '',
            account_item_id: detail.account_item_id || 0,
            account_item_name: detail.account_item_name || '',
            debit: deal.type === 'expense' ? (detail.amount || 0) : 0,
            credit: deal.type === 'income' ? (detail.amount || 0) : 0,
            amount: detail.amount || 0,
            entry_side: deal.type === 'expense' ? 'debit' : 'credit',
            description: detail.description || '',
            walletable_id: 0,
            walletable_name: '',
            walletable_type: '',
            item_id: detail.item_id || 0,
            item_name: detail.item_name || '',
            partner_id: deal.partner_id || 0,
            partner_name: deal.partner_name || '',
            partner_code: deal.partner_code || '',
            partner_long_name: '',
            section_id: detail.section_id || 0,
            section_name: detail.section_name || '',
            tag_ids: detail.tag_ids || [],
            tag_names: [],
            segment_1_tag_id: 0,
            segment_1_tag_name: '',
            segment_2_tag_id: 0,
            segment_2_tag_name: '',
            segment_3_tag_id: 0,
            segment_3_tag_name: '',
            tax_code: detail.tax_code || 0,
            tax_name: '',
            tax_rate: 0,
            tax_id: 0,
            tax_class_id: 0,
          });
        }
      }
    } catch (error: any) {
      console.error('取引データ取得エラー:', error.message);
      // エラーが発生しても続行
    }

    // 振替伝票（manual_journals）を取得
    try {
      console.log('振替伝票取得開始...');
      const mjParams: any = {
        company_id: this.companyId,
        limit: 100,
      };
      if (startDate) mjParams.start_issue_date = startDate;
      if (endDate) mjParams.end_issue_date = endDate;

      const mjResponse = await this.client.get('/api/1/manual_journals', { params: mjParams });
      const manualJournals = mjResponse.data.manual_journals || [];
      console.log(`振替伝票取得: ${manualJournals.length}件`);
      
      // 振替伝票をジャーナル形式に変換
      for (const mj of manualJournals) {
        for (const detail of mj.details || []) {
          journals.push({
            id: mj.id,
            company_id: this.companyId,
            issue_date: mj.issue_date || '',
            due_date: '',
            account_item_id: detail.account_item_id || 0,
            account_item_name: detail.account_item_name || '',
            debit: detail.entry_side === 'debit' ? (detail.amount || 0) : 0,
            credit: detail.entry_side === 'credit' ? (detail.amount || 0) : 0,
            amount: detail.amount || 0,
            entry_side: detail.entry_side || '',
            description: detail.description || '',
            walletable_id: 0,
            walletable_name: '',
            walletable_type: '',
            item_id: detail.item_id || 0,
            item_name: detail.item_name || '',
            partner_id: detail.partner_id || 0,
            partner_name: detail.partner_name || '',
            partner_code: '',
            partner_long_name: '',
            section_id: detail.section_id || 0,
            section_name: detail.section_name || '',
            tag_ids: detail.tag_ids || [],
            tag_names: [],
            segment_1_tag_id: 0,
            segment_1_tag_name: '',
            segment_2_tag_id: 0,
            segment_2_tag_name: '',
            segment_3_tag_id: 0,
            segment_3_tag_name: '',
            tax_code: detail.tax_code || 0,
            tax_name: '',
            tax_rate: 0,
            tax_id: 0,
            tax_class_id: 0,
          });
        }
      }
    } catch (error: any) {
      console.error('振替伝票取得エラー:', error.message);
      // エラーが発生しても続行
    }

    console.log(`仕訳データ合計: ${journals.length}件`);
    return journals;
  }

  /**
   * 貸借対照表（B/S）の試算表を取得
   */
  async getTrialBalanceBS(fiscalYear?: number, month?: number): Promise<FreeeTrialBalance[]> {
    try {
      // freee APIの試算表エンドポイントは異なる可能性があるため、勘定科目から試算表データを構築
      // または、reportsエンドポイントを使用
      const params: any = {
        company_id: this.companyId,
      };
      if (fiscalYear) params.fiscal_year = fiscalYear;
      if (month) params.month = month;

      // 試算表エンドポイントを試す
      try {
        const response = await this.client.get('/api/1/reports/trial_bs', { params });
        return response.data.trial_bs?.balances || response.data.balances || [];
      } catch (error: any) {
        // 試算表エンドポイントが存在しない場合は、空配列を返す
        console.warn('B/S試算表エンドポイントが見つかりません。空配列で続行します。');
        return [];
      }
    } catch (error) {
      console.error('B/S試算表取得エラー:', error);
      return [];
    }
  }

  /**
   * 損益計算書（P/L）の試算表を取得
   */
  async getTrialBalancePL(fiscalYear?: number, month?: number): Promise<FreeeTrialBalance[]> {
    try {
      const params: any = {
        company_id: this.companyId,
      };
      if (fiscalYear) params.fiscal_year = fiscalYear;
      if (month) params.month = month;

      // 試算表エンドポイントを試す
      try {
        const response = await this.client.get('/api/1/reports/trial_pl', { params });
        return response.data.trial_pl?.balances || response.data.balances || [];
      } catch (error: any) {
        // 試算表エンドポイントが存在しない場合は、空配列を返す
        console.warn('P/L試算表エンドポイントが見つかりません。空配列で続行します。');
        return [];
      }
    } catch (error) {
      console.error('P/L試算表取得エラー:', error);
      return [];
    }
  }

  /**
   * 製造原価報告書（C/R）の試算表を取得
   */
  async getTrialBalanceCR(fiscalYear?: number, month?: number): Promise<FreeeTrialBalance[]> {
    try {
      const params: any = {
        company_id: this.companyId,
      };
      if (fiscalYear) params.fiscal_year = fiscalYear;
      if (month) params.month = month;

      // 試算表エンドポイントを試す
      try {
        const response = await this.client.get('/api/1/reports/trial_cr', { params });
        return response.data.trial_cr?.balances || response.data.balances || [];
      } catch (error: any) {
        // C/R試算表エンドポイントが存在しない場合（C/Rが存在しない場合）は、空配列を返す
        if (error.response?.status === 404) {
          console.log('C/R（製造原価報告書）は存在しません。空配列で続行します。');
        } else {
          console.warn('C/R試算表エンドポイントが見つかりません。空配列で続行します。');
        }
        return [];
      }
    } catch (error) {
      console.error('C/R試算表取得エラー:', error);
      return [];
    }
  }

  /**
   * 消費税区分情報を取得
   */
  async getTaxes(): Promise<FreeeTax[]> {
    try {
      const response = await this.client.get('/api/1/taxes', {
        params: {
          company_id: this.companyId,
        },
      });
      return response.data.taxes || [];
    } catch (error) {
      console.error('消費税区分取得エラー:', error);
      // エラーが発生しても続行可能
      return [];
    }
  }

  /**
   * ユーザー情報を取得（選択された事業所IDを含む）
   */
  async getMe(): Promise<any> {
    try {
      const response = await this.client.get('/api/1/users/me');
      return response.data;
    } catch (error) {
      console.error('ユーザー情報取得エラー:', error);
      throw error;
    }
  }

  /**
   * 事業所一覧を取得
   */
  async getCompanies(): Promise<FreeeCompany[]> {
    try {
      const response = await this.client.get('/api/1/companies');
      return response.data.companies || [];
    } catch (error) {
      console.error('事業所一覧取得エラー:', error);
      throw error;
    }
  }

  /**
   * 事業所情報を取得
   */
  async getCompany(): Promise<FreeeCompany | null> {
    try {
      const response = await this.client.get('/api/1/companies', {
        params: {
          ids: this.companyId,
        },
      });
      return response.data.companies?.[0] || null;
    } catch (error) {
      console.error('事業所情報取得エラー:', error);
      return null;
    }
  }

  /**
   * 口座情報（walletables）を取得
   */
  async getWalletables(): Promise<FreeeWalletable[]> {
    try {
      const response = await this.client.get('/api/1/walletables', {
        params: {
          company_id: this.companyId,
        },
      });
      
      console.log('walletables APIレスポンス:', JSON.stringify(response.data, null, 2));
      
      const walletables = response.data.walletables || [];
      console.log(`口座情報取得: ${walletables.length}件`);
      
      // 口座情報をFreeeWalletable形式に変換
      const mappedWalletables = walletables.map((w: any) => {
        // freee APIのレスポンス構造に応じてフィールドを取得
        // 実際のAPIレスポンスを確認して、正しいフィールド名を使用
        const walletable: FreeeWalletable = {
          id: w.id,
          name: w.name || w.display_name || '',
          type: w.type || w.walletable_type || '',
          balance: w.balance || w.current_balance || w.last_balance || 0,
          account_item_id: w.account_item_id || w.account_id || 0,
          account_item_name: w.account_item_name || w.account_name || '',
        };
        
        console.log(`  口座マッピング: ${JSON.stringify(walletable)}`);
        return walletable;
      });
      
      return mappedWalletables;
    } catch (error: any) {
      console.error('口座情報取得エラー:', error);
      if (error.response) {
        console.error('APIエラーレスポンス:', JSON.stringify(error.response.data, null, 2));
        console.error('ステータスコード:', error.response.status);
      }
      // エラーが発生しても続行可能
      return [];
    }
  }
}

