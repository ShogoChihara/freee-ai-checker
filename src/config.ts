import * as dotenv from 'dotenv';

dotenv.config();

export const config = {
  freee: {
    clientId: process.env.FREEE_CLIENT_ID || '',
    clientSecret: process.env.FREEE_CLIENT_SECRET || '',
    accessToken: process.env.FREEE_ACCESS_TOKEN || '',
    companyId: parseInt(process.env.FREEE_COMPANY_ID || '0', 10),
    baseUrl: 'https://api.freee.co.jp',
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    enabled: process.env.ENABLE_AI === 'true' || false, // AI機能のON/OFF（デフォルト: OFF）
  },
  server: {
    port: parseInt(process.env.PORT || '8080', 10),
  },
};

