import * as http from 'http';
import * as url from 'url';
import axios from 'axios';
import open from 'open';
import { config } from '../config';
import * as fs from 'fs/promises';
import * as path from 'path';

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export class FreeeAuth {
  private readonly redirectUri = 'http://localhost:3000/callback';
  private readonly authUrl = 'https://accounts.secure.freee.co.jp/public_api/authorize';
  private readonly tokenUrl = 'https://accounts.secure.freee.co.jp/public_api/token';
  private readonly scope = 'companies.read accounting.read';

  /**
   * OAuth2認証フローを実行
   */
  async authenticate(): Promise<string> {
    if (!config.freee.clientId || !config.freee.clientSecret) {
      throw new Error('FREEE_CLIENT_IDとFREEE_CLIENT_SECRETを.envファイルに設定してください。');
    }

    // 既存のアクセストークンを確認
    const existingToken = await this.loadToken();
    if (existingToken) {
      console.log('既存のアクセストークンが見つかりました。');
      const isValid = await this.validateToken(existingToken);
      if (isValid) {
        console.log('アクセストークンは有効です。');
        return existingToken;
      }
      console.log('アクセストークンが無効です。再認証を行います。');
    }

    console.log('OAuth2認証を開始します...');
    console.log('ブラウザが開きます。freeeにログインして認証を完了してください。\n');

    // 認証コードを取得
    const authCode = await this.getAuthCode();

    // アクセストークンを取得
    const tokenResponse = await this.exchangeCodeForToken(authCode);

    // トークンを保存
    await this.saveToken(tokenResponse.access_token);

    console.log('\n認証が完了しました！');
    return tokenResponse.access_token;
  }

  /**
   * 認証URLを生成してブラウザで開き、認証コードを取得
   */
  private async getAuthCode(): Promise<string> {
    return new Promise((resolve, reject) => {
      const state = Math.random().toString(36).substring(2, 15);
      const authUrlWithParams = new URL(this.authUrl);
      authUrlWithParams.searchParams.set('client_id', config.freee.clientId);
      authUrlWithParams.searchParams.set('redirect_uri', this.redirectUri);
      authUrlWithParams.searchParams.set('response_type', 'code');
      authUrlWithParams.searchParams.set('scope', this.scope);
      authUrlWithParams.searchParams.set('state', state);

      const server = http.createServer((req, res) => {
        if (!req.url) {
          res.writeHead(400);
          res.end('Bad Request');
          return;
        }

        const parsedUrl = url.parse(req.url, true);
        
        if (parsedUrl.pathname === '/callback') {
          const code = parsedUrl.query.code as string;
          const returnedState = parsedUrl.query.state as string;

          if (returnedState !== state) {
            res.writeHead(400);
            res.end('Invalid state parameter');
            server.close();
            reject(new Error('Invalid state parameter'));
            return;
          }

          if (code) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`
              <html>
                <head><title>認証完了</title></head>
                <body>
                  <h1>認証が完了しました</h1>
                  <p>このウィンドウを閉じて、ターミナルに戻ってください。</p>
                  <script>setTimeout(() => window.close(), 2000);</script>
                </body>
              </html>
            `);
            server.close();
            resolve(code);
          } else {
            const error = parsedUrl.query.error as string;
            res.writeHead(400);
            res.end(`Error: ${error || 'Unknown error'}`);
            server.close();
            reject(new Error(error || 'Authorization failed'));
          }
        } else {
          res.writeHead(404);
          res.end('Not Found');
        }
      });

      server.listen(3000, () => {
        console.log('ローカルサーバーを起動しました (http://localhost:3000)');
        console.log('\n認証URL:');
        console.log(authUrlWithParams.toString());
        console.log('\nブラウザを開いています...\n');
        open(authUrlWithParams.toString()).catch(err => {
          console.log('ブラウザを自動で開けませんでした。上記のURLをブラウザで開いてください。');
        });
      });

      server.on('error', (err) => {
        reject(err);
      });

      // タイムアウト設定（10分）
      setTimeout(() => {
        server.close();
        reject(new Error('認証タイムアウト（10分以内に認証を完了してください）'));
      }, 10 * 60 * 1000);
    });
  }

  /**
   * 認証コードをアクセストークンと交換
   */
  private async exchangeCodeForToken(code: string): Promise<TokenResponse> {
    try {
      const response = await axios.post(
        this.tokenUrl,
        {
          grant_type: 'authorization_code',
          client_id: config.freee.clientId,
          client_secret: config.freee.clientSecret,
          code: code,
          redirect_uri: this.redirectUri,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );

      return response.data;
    } catch (error: any) {
      if (axios.isAxiosError(error)) {
        throw new Error(`トークン取得エラー: ${error.response?.data?.error_description || error.message}`);
      }
      throw error;
    }
  }

  /**
   * アクセストークンを検証
   */
  private async validateToken(token: string): Promise<boolean> {
    try {
      const response = await axios.get('https://api.freee.co.jp/api/1/users/me', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  /**
   * トークンをファイルに保存
   */
  private async saveToken(token: string): Promise<void> {
    const envPath = path.join(process.cwd(), '.env');
    let envContent = '';

    try {
      envContent = await fs.readFile(envPath, 'utf-8');
    } catch {
      // .envファイルが存在しない場合は新規作成
    }

    // FREEE_ACCESS_TOKENを更新または追加
    if (envContent.includes('FREEE_ACCESS_TOKEN=')) {
      envContent = envContent.replace(
        /FREEE_ACCESS_TOKEN=.*/,
        `FREEE_ACCESS_TOKEN=${token}`
      );
    } else {
      envContent += `\nFREEE_ACCESS_TOKEN=${token}\n`;
    }

    await fs.writeFile(envPath, envContent, 'utf-8');
  }

  /**
   * 保存されたトークンを読み込み
   */
  private async loadToken(): Promise<string | null> {
    return config.freee.accessToken || null;
  }
}

