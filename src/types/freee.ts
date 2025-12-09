// freee APIの型定義

export interface FreeeAccount {
  id: number;
  name: string;
  shortcut: string;
  shortcut_num: string;
  category: string;
  category_type: string;
  tax_code: number;
  account_category: string;
  account_item_id: number;
  account_item_name: string;
  corresponding_income_name: string;
  corresponding_expense_name: string;
  corresponding_income_id: number;
  corresponding_expense_id: number;
  items: FreeeAccountItem[];
}

export interface FreeeAccountItem {
  id: number;
  name: string;
  shortcut: string;
  shortcut_num: string;
  tax_code: number;
}

export interface FreeeJournal {
  id: number;
  company_id: number;
  issue_date: string;
  due_date: string;
  account_item_id: number;
  account_item_name: string;
  debit: number;
  credit: number;
  amount: number;
  entry_side: string;
  description: string;
  walletable_id: number;
  walletable_name: string;
  walletable_type: string;
  item_id: number;
  item_name: string;
  partner_id: number;
  partner_name: string;
  partner_code: string;
  partner_long_name: string;
  section_id: number;
  section_name: string;
  tag_ids: number[];
  tag_names: string[];
  segment_1_tag_id: number;
  segment_1_tag_name: string;
  segment_2_tag_id: number;
  segment_2_tag_name: string;
  segment_3_tag_id: number;
  segment_3_tag_name: string;
  tax_code: number;
  tax_name: string;
  tax_rate: number;
  tax_id: number;
  tax_class_id: number;
}

export interface FreeeTrialBalance {
  account_item_id: number;
  account_item_name: string;
  account_category_id: number;
  account_category_name: string;
  account_group_id: number;
  account_group_name: string;
  opening_balance: number;
  debit_balance: number;
  credit_balance: number;
  closing_balance: number;
  composition_ratio: number;
}

export interface FreeeTax {
  id: number;
  name: string;
  code: number;
  name_ja: string;
  available: boolean;
}

export interface FreeeCompany {
  id: number;
  name: string;
  name_kana: string;
  display_name: string;
}

// 口座情報（walletable）
export interface FreeeWalletable {
  id: number;
  name: string;
  type: string; // 'bank_account', 'wallet', 'credit_card', etc.
  balance?: number; // 残高
  account_item_id?: number; // 関連する勘定科目ID
  account_item_name?: string; // 関連する勘定科目名
}

export interface CheckResult {
  accountName: string;
  consideration: string;
  considerations?: string[]; // 検討事項を分割した配列（チェックボックス用）
}

// 消費税区分
export type TaxStatus = '免税事業者' | '原則課税' | '簡易課税' | '不明';

export interface TaxStatusInfo {
  previousPeriod: TaxStatus; // 前期の消費税区分
  currentPeriod: TaxStatus;  // 当期の消費税区分
}

