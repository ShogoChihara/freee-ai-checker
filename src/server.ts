import express from 'express';
import * as path from 'path';
import axios from 'axios';
import { FreeeClient } from './freee/client';
import { BSChecker } from './checker/bs-checker';
import { PLChecker } from './checker/pl-checker';
import { CRChecker } from './checker/cr-checker';
import { MarkdownOutput } from './output/markdown';
import { GeminiService } from './ai/gemini';
import { config } from './config';
import { FreeeAccount, FreeeJournal, FreeeTrialBalance, FreeeTax, TaxStatusInfo, TaxStatus, CheckResult, FreeeWalletable } from './types/freee';

const app = express();

// CORS設定
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 進捗情報を保存するためのMap（セッションIDごと）
const progressMap = new Map<string, { current: number; total: number; message: string }>();

// APIルートのログ
app.use('/api', (req, res, next) => {
  console.log(`${req.method} ${req.path} - APIリクエスト`);
  next();
});

// 認証状態を管理（簡易実装）
let currentAccessToken: string | null = null;
let currentCompanyId: number | null = null;
let currentCompanyName: string | null = null;

/**
 * 認証URL取得エンドポイント
 */
app.get('/api/auth/url', (req, res) => {
  console.log('GET /api/auth/url リクエスト受信');
  console.log('FREEE_CLIENT_ID:', config.freee.clientId ? '設定済み' : '未設定');
  
  try {
    if (!config.freee.clientId) {
      console.error('FREEE_CLIENT_IDが設定されていません');
      return res.status(400).json({ 
        success: false,
        error: 'FREEE_CLIENT_IDが設定されていません。.envファイルにFREEE_CLIENT_IDを設定してください。' 
      });
    }

    const host = req.get('host') || 'localhost:8080';
    const protocol = req.protocol || 'http';
    const redirectUri = `${protocol}://${host}/api/auth/callback`;
    const state = Math.random().toString(36).substring(2, 15);
    
    console.log('リダイレクトURI:', redirectUri);
    console.log('クライアントID:', config.freee.clientId);
    
    const authUrl = new URL('https://accounts.secure.freee.co.jp/public_api/authorize');
    authUrl.searchParams.set('client_id', config.freee.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'companies.read accounting.read');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('prompt', 'select_company'); // 事業所選択を表示

    console.log('認証URL生成成功:', authUrl.toString());

    res.json({
      success: true,
      authUrl: authUrl.toString(),
      redirectUri,
    });
  } catch (error: any) {
    console.error('認証URL生成エラー:', error);
    res.status(500).json({ 
      success: false,
      error: error.message || '認証URL生成に失敗しました',
      details: error.stack 
    });
  }
});

/**
 * 認証コールバックエンドポイント
 */
app.get('/api/auth/callback', async (req, res) => {
  console.log('GET /api/auth/callback リクエスト受信');
  console.log('クエリパラメータ:', req.query);
  
  try {
    const code = req.query.code as string;
    const state = req.query.state as string;
    const error = req.query.error as string;

    // エラーがある場合
    if (error) {
      console.error('認証エラー:', error);
      return res.redirect(`/?error=${encodeURIComponent(error)}`);
    }

    if (!code) {
      console.error('認証コードが取得できませんでした');
      return res.redirect('/?error=認証コードが取得できませんでした');
    }

    console.log('認証コード取得成功、トークン交換を開始...');

    // アクセストークンを取得
    const tokenUrl = 'https://accounts.secure.freee.co.jp/public_api/token';
    const redirectUri = `${req.protocol}://${req.get('host')}/api/auth/callback`;
    
    console.log('トークンエンドポイント:', tokenUrl);
    console.log('リダイレクトURI:', redirectUri);
    
    const tokenResponse = await axios.post(tokenUrl, {
      grant_type: 'authorization_code',
      client_id: config.freee.clientId,
      client_secret: config.freee.clientSecret,
      code: code,
      redirect_uri: redirectUri,
    });

    console.log('トークンレスポンス:', JSON.stringify(tokenResponse.data, null, 2));

    currentAccessToken = tokenResponse.data.access_token;
    
    // トークンレスポンスから認証時に選択された事業所IDを取得
    const tokenCompanyId = tokenResponse.data.company_id;
    console.log(`トークンレスポンスの事業所ID: ${tokenCompanyId}`);

    if (!currentAccessToken) {
      console.error('アクセストークンが取得できませんでした');
      return res.redirect('/?error=アクセストークンの取得に失敗しました');
    }

    console.log('アクセストークン取得成功、事業所情報を取得...');

    // トークンレスポンスにcompany_idが含まれている場合はそれを使用
    if (tokenCompanyId) {
      currentCompanyId = tokenCompanyId;
      console.log(`トークンレスポンスから事業所ID取得: ${currentCompanyId}`);
      
      // 事業所名を取得するために事業所一覧を取得
      try {
        const tempClient = new FreeeClient(currentAccessToken);
        const companies = await tempClient.getCompanies();
        const selectedCompany = companies.find(c => c.id === currentCompanyId);
        if (selectedCompany) {
          currentCompanyName = selectedCompany.display_name;
        } else {
          currentCompanyName = `事業所ID: ${currentCompanyId}`;
        }
        console.log(`事業所名: ${currentCompanyName}`);
      } catch (error: any) {
        console.error('事業所一覧取得エラー:', error);
        currentCompanyName = `事業所ID: ${currentCompanyId}`;
      }
    } else {
      // トークンレスポンスにcompany_idがない場合は従来の方法で取得
      const tempClient = new FreeeClient(currentAccessToken);
      let selectedCompanyId: number | null = null;
      
      try {
        const userInfo = await tempClient.getMe();
        console.log('ユーザー情報取得成功');
        console.log('ユーザー情報の構造:', Object.keys(userInfo));
        
        // 選択された事業所IDを取得（複数の可能性を確認）
        if (userInfo.company && userInfo.company.id) {
          selectedCompanyId = userInfo.company.id;
          console.log(`companyオブジェクトから選択された事業所ID: ${selectedCompanyId}`);
        } else if (userInfo.companies && userInfo.companies.length > 0) {
          selectedCompanyId = userInfo.companies[0].id || userInfo.companies[0].company_id;
          console.log(`companies配列から選択された事業所ID: ${selectedCompanyId}`);
        } else if (userInfo.user && userInfo.user.companies && userInfo.user.companies.length > 0) {
          selectedCompanyId = userInfo.user.companies[0].id || userInfo.user.companies[0].company_id;
          console.log(`user.companies配列から選択された事業所ID: ${selectedCompanyId}`);
        }
      } catch (error: any) {
        console.error('ユーザー情報取得エラー:', error);
      }

      // 事業所一覧を取得
      const companies = await tempClient.getCompanies();
      
      console.log(`事業所数: ${companies.length}`);
      
      if (companies.length === 0) {
        console.error('事業所が見つかりませんでした');
        return res.redirect('/?error=事業所が見つかりませんでした');
      }

      // 選択された事業所IDを使用、または最初の事業所を使用
      if (selectedCompanyId) {
        const selectedCompany = companies.find(c => c.id === selectedCompanyId);
        if (selectedCompany) {
          currentCompanyId = selectedCompanyId;
          currentCompanyName = selectedCompany.display_name;
        } else {
          currentCompanyId = companies[0].id;
          currentCompanyName = companies[0].display_name;
        }
      } else {
        currentCompanyId = companies[0].id;
        currentCompanyName = companies[0].display_name;
      }
    }
    
    // デバッグ: 使用する事業所IDを確認
    console.log(`最終的に使用する事業所ID: ${currentCompanyId}, 事業所名: ${currentCompanyName}`);

    console.log('認証成功、リダイレクト...');
    // 認証成功ページにリダイレクト
    res.redirect('/?auth=success');
  } catch (error: any) {
    console.error('認証コールバックエラー:', error);
    if (error.response) {
      console.error('エラーレスポンス:', error.response.data);
    }
    res.redirect(`/?error=${encodeURIComponent(error.message || '認証に失敗しました')}`);
  }
});

/**
 * 認証状態確認エンドポイント
 */
app.get('/api/auth/status', (req, res) => {
  console.log('GET /api/auth/status リクエスト受信');
  if (!currentAccessToken || !currentCompanyId) {
    console.log('認証情報なし');
    return res.json({ authenticated: false });
  }

  // 既に認証済みの場合は、保存されている情報を返す
  console.log('認証済み - 事業所ID:', currentCompanyId, '事業所名:', currentCompanyName);
  res.json({
    authenticated: true,
    companyId: currentCompanyId,
    companyName: currentCompanyName,
  });
});

/**
 * 認証解除エンドポイント
 */
app.post('/api/auth/logout', (req, res) => {
  console.log('POST /api/auth/logout リクエスト受信');
  currentAccessToken = null;
  currentCompanyId = null;
  currentCompanyName = null;
  console.log('認証情報をクリアしました');
  res.json({ success: true });
});

/**
 * 事業所選択エンドポイント
 */
app.post('/api/select-company', async (req, res) => {
  try {
    const { companyId } = req.body;
    if (!companyId) {
      return res.status(400).json({ error: '事業所IDが必要です' });
    }
    currentCompanyId = companyId;
    res.json({ success: true, companyId });
  } catch (error: any) {
    res.status(500).json({ error: error.message || '事業所選択に失敗しました' });
  }
});

/**
 * 決算検討実行エンドポイント
 */
app.post('/api/check', async (req, res) => {
  console.log('POST /api/check リクエスト受信');
  console.log('認証トークン:', currentAccessToken ? '設定済み' : '未設定');
  console.log('事業所ID:', currentCompanyId || '未設定');
  
  // リクエストボディから消費税区分を取得
  const requestTaxStatus = req.body?.taxStatus;
  console.log('リクエストの消費税区分:', requestTaxStatus);
  
  try {
    if (!currentAccessToken || !currentCompanyId) {
      console.error('認証情報が不足しています');
      return res.status(401).json({ 
        success: false,
        error: '認証が必要です。再度認証してください。' 
      });
    }

    console.log('FreeeClient初期化...');
    const client = new FreeeClient(currentAccessToken, currentCompanyId);
    const bsChecker = new BSChecker();
    const plChecker = new PLChecker();
    const crChecker = new CRChecker();

    console.log('freee APIからデータ取得開始...');
    
    // データ取得（エラーハンドリングを個別に）
    let accounts: FreeeAccount[];
    let journals: FreeeJournal[];
    let trialBalanceBS: FreeeTrialBalance[] = [];
    let trialBalancePL: FreeeTrialBalance[] = [];
    let trialBalanceCR: FreeeTrialBalance[] = [];
    let taxes: FreeeTax[] = [];
    let walletables: FreeeWalletable[] = [];
    
    try {
      accounts = await client.getAccounts();
      console.log(`勘定科目取得: ${accounts.length}件`);
    } catch (error: any) {
      console.error('勘定科目取得エラー:', error);
      if (error.response) {
        console.error('APIエラーレスポンス:', JSON.stringify(error.response.data, null, 2));
        console.error('ステータスコード:', error.response.status);
        const errorMessage = error.response.data?.errors?.[0]?.message || error.response.data?.error || error.message;
        throw new Error(`勘定科目取得エラー: ${errorMessage}`);
      }
      throw new Error(`勘定科目取得エラー: ${error.message}`);
    }

    try {
      journals = await client.getJournals();
      console.log(`仕訳データ取得: ${journals.length}件`);
    } catch (error: any) {
      console.error('仕訳データ取得エラー:', error);
      throw new Error(`仕訳データ取得エラー: ${error.message}`);
    }

    try {
      trialBalanceBS = await client.getTrialBalanceBS();
      console.log(`B/S試算表取得: ${trialBalanceBS.length}件`);
    } catch (error: any) {
      console.error('B/S試算表取得エラー:', error);
      // B/S試算表が取得できない場合は空配列で続行
      trialBalanceBS = [];
      console.log('B/S試算表が取得できませんでした。空配列で続行します。');
    }

    try {
      trialBalancePL = await client.getTrialBalancePL();
      console.log(`P/L試算表取得: ${trialBalancePL.length}件`);
    } catch (error: any) {
      console.error('P/L試算表取得エラー:', error);
      // P/L試算表が取得できない場合は空配列で続行
      trialBalancePL = [];
      console.log('P/L試算表が取得できませんでした。空配列で続行します。');
    }

    try {
      trialBalanceCR = await client.getTrialBalanceCR();
      console.log(`C/R試算表取得: ${trialBalanceCR.length}件`);
    } catch (error: any) {
      console.error('C/R試算表取得エラー:', error);
      // C/R試算表が取得できない場合（C/Rが存在しない場合）は空配列で続行
      trialBalanceCR = [];
      console.log('C/R（製造原価報告書）が取得できませんでした。空配列で続行します。');
    }

    try {
      taxes = await client.getTaxes();
      console.log(`消費税区分取得: ${taxes.length}件`);
    } catch (error: any) {
      console.error('消費税区分取得エラー:', error);
      // 消費税区分が取得できない場合は空配列で続行
      taxes = [];
      console.log('消費税区分が取得できませんでした。空配列で続行します。');
    }

    try {
      walletables = await client.getWalletables();
      console.log(`口座情報取得: ${walletables.length}件`);
      // 口座情報の詳細をログ出力
      walletables.forEach(w => {
        console.log(`  口座: ${w.name} (ID: ${w.id}), 残高: ${w.balance?.toLocaleString() || 0}円, 勘定科目ID: ${w.account_item_id || 'なし'}`);
      });
    } catch (error: any) {
      console.error('口座情報取得エラー:', error);
      // 口座情報が取得できない場合は空配列で続行
      walletables = [];
      console.log('口座情報が取得できませんでした。空配列で続行します。');
    }

    // 前期・当期の消費税区分を取得
    let taxStatusInfo: TaxStatusInfo = {
      previousPeriod: (requestTaxStatus?.previousPeriod as TaxStatus) || '不明',
      currentPeriod: (requestTaxStatus?.currentPeriod as TaxStatus) || '不明',
    };
    
    try {
      console.log('========================================');
      console.log('消費税区分を確認中...');
      const company = await client.getCompany();
      if (company) {
        console.log(`事業所情報取得: ${company.display_name}`);
      }
      
      // リクエストから取得した消費税区分を使用
      if (requestTaxStatus) {
        console.log('【消費税区分】フロントエンドから取得:');
        console.log(`  前期の消費税区分: ${taxStatusInfo.previousPeriod}`);
        console.log(`  当期の消費税区分: ${taxStatusInfo.currentPeriod}`);
      } else {
        console.log('【重要】消費税区分の確認が必要です:');
        console.log(`  前期の消費税区分: ${taxStatusInfo.previousPeriod}`);
        console.log(`  当期の消費税区分: ${taxStatusInfo.currentPeriod}`);
        console.log('  精度を上げるため、前期・当期の消費税区分（免税事業者/原則課税/簡易課税）を確認してください。');
      }
      console.log('========================================');
    } catch (error: any) {
      console.error('消費税区分確認エラー:', error);
      console.log('消費税区分は不明として処理します。');
    }

    console.log('決算検討実行...');
    console.log(`口座情報: ${walletables.length}件`);
    console.log(`試算表B/S: ${trialBalanceBS.length}件`);
    
    // 検討実行（消費税区分情報と口座情報を渡す）
    let bsResults = bsChecker.check(trialBalanceBS, accounts, taxStatusInfo, walletables, journals);
    let plResults = plChecker.check(trialBalancePL, journals, accounts, taxStatusInfo);
    let crResults = crChecker.check(trialBalanceCR, accounts, taxStatusInfo, journals);

    console.log(`検討結果: B/S ${bsResults.length}件, P/L ${plResults.length}件, C/R ${crResults.length}件`);

    // 検討事項を分割するヘルパー関数（AI分析の前後で使用）
    function splitConsiderations(consideration: string): string[] {
      // 「確認してください」「確認」「要確認」などのキーワードで分割
      const keywords = ['確認してください', '確認', '要確認', '確認すべき', '確認が必要', '確認が必要です', '確認をお願い', '確認をお願いします'];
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
    }

    // 検討事項を分割（すべての結果に対して）
    bsResults = bsResults.map(result => ({
      ...result,
      considerations: splitConsiderations(result.consideration),
    }));

    // AI分析で検討事項を補強（AI機能が有効な場合のみ）
    try {
      if (config.gemini.enabled && config.gemini.apiKey) {
        console.log('AI分析で検討事項を補強開始...');
        try {
          const geminiService = new GeminiService();
          
          // B/Sは従来通り補強し、検討事項を分割
          const enhancedBs = await Promise.allSettled([
            geminiService.enhanceResults(bsResults),
          ]);
          
          if (enhancedBs[0].status === 'fulfilled') {
            bsResults = enhancedBs[0].value.map(result => ({
              ...result,
              considerations: splitConsiderations(result.consideration),
            }));
          } else {
            // AI分析が失敗した場合も検討事項を分割
            bsResults = bsResults.map(result => ({
              ...result,
              considerations: splitConsiderations(result.consideration),
            }));
          }
          
          // P/LとC/Rは総勘定元帳を元にAIで検討
          console.log('========================================');
          console.log('P/L総勘定元帳を元にAI検討開始...');
          console.log(`対象科目数: ${plResults.length}件`);
          console.log(`総勘定元帳データ（仕訳件数）: ${journals.length}件`);
          const plResultsWithAI = await Promise.allSettled(
            plResults.map(async (result, index) => {
              const account = accounts.find(a => a.account_item_name === result.accountName);
              if (!account) {
                console.log(`  [${index + 1}/${plResults.length}] ${result.accountName}: 勘定科目が見つかりません`);
                return result;
              }
              
              try {
                console.log(`  [${index + 1}/${plResults.length}] ${result.accountName} (ID: ${account.account_item_id}): 総勘定元帳を分析中...`);
                await new Promise(resolve => setTimeout(resolve, 200)); // レート制限対策
                const aiConsideration = await geminiService.analyzeGeneralLedger(
                  result.accountName,
                  account.account_item_id,
                  journals,
                  account.account_category || ''
                );
                
                console.log(`  [${index + 1}/${plResults.length}] ${result.accountName}: AI分析完了`);
                
                // 検討事項を分割（「確認してください」などのキーワードで分割）
                const considerations = splitConsiderations(aiConsideration);
                
                return {
                  ...result,
                  consideration: aiConsideration,
                  considerations: considerations,
                };
              } catch (error: any) {
                console.error(`  [${index + 1}/${plResults.length}] ${result.accountName}: AI分析エラー`, error);
                if (error.message) {
                  console.error(`  エラーメッセージ: ${error.message}`);
                }
                // AI分析が失敗した場合でも、元の検討事項を返す
                return {
                  ...result,
                  consideration: result.consideration || 'AI分析に失敗しました',
                  considerations: result.consideration ? splitConsiderations(result.consideration) : ['AI分析に失敗しました'],
                };
              }
            })
          );
          
          const plSuccessCount = plResultsWithAI.filter(r => r.status === 'fulfilled').length;
          const plFailCount = plResultsWithAI.filter(r => r.status === 'rejected').length;
          console.log(`P/L AI検討完了: 成功${plSuccessCount}件、失敗${plFailCount}件`);
          
          plResults = plResultsWithAI
            .filter(r => r.status === 'fulfilled')
            .map(r => (r as PromiseFulfilledResult<CheckResult>).value);
          
          console.log('========================================');
          console.log('C/R総勘定元帳を元にAI検討開始...');
          console.log(`対象科目数: ${crResults.length}件`);
          console.log(`総勘定元帳データ（仕訳件数）: ${journals.length}件`);
          const crResultsWithAI = await Promise.allSettled(
            crResults.map(async (result, index) => {
              const account = accounts.find(a => a.account_item_name === result.accountName);
              if (!account) {
                console.log(`  [${index + 1}/${crResults.length}] ${result.accountName}: 勘定科目が見つかりません`);
                return result;
              }
              
              try {
                console.log(`  [${index + 1}/${crResults.length}] ${result.accountName} (ID: ${account.account_item_id}): 総勘定元帳を分析中...`);
                await new Promise(resolve => setTimeout(resolve, 200)); // レート制限対策
                const aiConsideration = await geminiService.analyzeGeneralLedger(
                  result.accountName,
                  account.account_item_id,
                  journals,
                  account.account_category || ''
                );
                
                console.log(`  [${index + 1}/${crResults.length}] ${result.accountName}: AI分析完了`);
                
                // 検討事項を分割（「確認してください」などのキーワードで分割）
                const considerations = splitConsiderations(aiConsideration);
                
                return {
                  ...result,
                  consideration: aiConsideration,
                  considerations: considerations,
                };
              } catch (error: any) {
                console.error(`  [${index + 1}/${crResults.length}] ${result.accountName}: AI分析エラー`, error);
                if (error.message) {
                  console.error(`  エラーメッセージ: ${error.message}`);
                }
                // AI分析が失敗した場合でも、元の検討事項を返す
                return {
                  ...result,
                  consideration: result.consideration || 'AI分析に失敗しました',
                  considerations: result.consideration ? splitConsiderations(result.consideration) : ['AI分析に失敗しました'],
                };
              }
            })
          );
          
          const crSuccessCount = crResultsWithAI.filter(r => r.status === 'fulfilled').length;
          const crFailCount = crResultsWithAI.filter(r => r.status === 'rejected').length;
          console.log(`C/R AI検討完了: 成功${crSuccessCount}件、失敗${crFailCount}件`);
          console.log('========================================');
          
          crResults = crResultsWithAI
            .filter(r => r.status === 'fulfilled')
            .map(r => (r as PromiseFulfilledResult<CheckResult>).value);
          
          console.log('AI分析で検討事項を補強完了');
        } catch (error: any) {
          console.error('AI分析初期化エラー:', error);
          // AI分析が失敗しても元の検討結果を返す
        }
      } else {
        if (!config.gemini.enabled) {
          console.log('AI機能は無効化されています（ENABLE_AI=false）。ロジックチェックのみを実行します。');
        } else {
          console.log('GEMINI_API_KEYが設定されていないため、AI分析をスキップします');
        }
        
        // AI機能がOFFの場合、P/LとC/Rの検討事項を分割
        plResults = plResults.map(result => ({
          ...result,
          considerations: splitConsiderations(result.consideration),
        }));
        crResults = crResults.map(result => ({
          ...result,
          considerations: splitConsiderations(result.consideration),
        }));
      }
    } catch (error: any) {
      console.error('AI分析エラー:', error);
      // AI分析が失敗しても元の検討結果を返す
    }

    console.log('検討完了、レスポンス送信');
    res.json({
      success: true,
      results: {
        bs: bsResults,
        pl: plResults,
        cr: crResults,
      },
      summary: {
        accountsCount: accounts.length,
        journalsCount: journals.length,
        bsCount: bsResults.length,
        plCount: plResults.length,
        crCount: crResults.length,
      },
    });
  } catch (error: any) {
    console.error('検討実行エラー:', error);
    if (error.response) {
      console.error('APIエラーレスポンス:', error.response.data);
      console.error('ステータスコード:', error.response.status);
    }
    res.status(500).json({ 
      success: false,
      error: error.message || '検討実行に失敗しました',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});


// 静的ファイルの配信は最後に配置（APIルートより後）
app.use(express.static(path.join(__dirname, '../public')));

// すべてのルートでindex.htmlを返す（SPA用）
app.get('*', (req, res) => {
  // APIルートの場合は404を返す
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

const PORT = config.server.port;
app.listen(PORT, () => {
  console.log(`Webサーバーが起動しました: http://localhost:${PORT}`);
});

