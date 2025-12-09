// APIベースURL
const API_BASE = '';

// 状態管理
let currentCompanyId = null;
let currentResults = null;

// DOM要素
const authButton = document.getElementById('authButton');
const authStatus = document.getElementById('authStatus');
const authSection = document.getElementById('authSection');
const companySection = document.getElementById('companySection');
const companySelect = document.getElementById('companySelect');
const selectCompanyButton = document.getElementById('selectCompanyButton');
const checkSection = document.getElementById('checkSection');
const checkButton = document.getElementById('checkButton');
const loading = document.getElementById('loading');
const companyInfo = document.getElementById('companyInfo');
const resultsSection = document.getElementById('resultsSection');
const summary = document.getElementById('summary');
const aiAnalysis = document.getElementById('aiAnalysis');
const aiAnalysisContent = document.getElementById('aiAnalysisContent');
const explainModal = document.getElementById('explainModal');
const modalTitle = document.getElementById('modalTitle');
const modalContent = document.getElementById('modalContent');
const closeModal = document.querySelector('.close');

// 認証状態を確認
async function checkAuthStatus() {
    try {
        const response = await fetch(`${API_BASE}/api/auth/status`);
        
        // レスポンスがJSONか確認
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
            console.error('JSON以外のレスポンス:', contentType);
            const text = await response.text();
            console.error('レスポンス内容:', text.substring(0, 200));
            return;
        }
        
        const data = await response.json();
        
        if (data.authenticated) {
            authStatus.textContent = '認証済み';
            authStatus.className = 'status success';
            authSection.style.display = 'none';
            companySection.style.display = 'none'; // 認証時に既に事業所を選択済み
            checkSection.style.display = 'block'; // 検討実行ボタンを表示
            
            if (data.companyId) {
                currentCompanyId = data.companyId;
                console.log('事業所ID:', currentCompanyId);
            }
            
            // 事業所名を表示
            if (data.companyName) {
                companyInfo.innerHTML = `<div class="status success" style="display: inline-block; padding: 8px 16px; border-radius: 4px;">
                    <strong>事業所:</strong> ${escapeHtml(data.companyName)}
                </div>`;
            }
        }
    } catch (error) {
        console.error('認証状態確認エラー:', error);
    }
}

// ページ読み込み時に認証状態を確認
checkAuthStatus();

// URLパラメータを確認
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('auth') === 'success') {
    authStatus.textContent = '認証成功！';
    authStatus.className = 'status success';
    setTimeout(checkAuthStatus, 1000);
}
if (urlParams.get('error')) {
    authStatus.textContent = `エラー: ${urlParams.get('error')}`;
    authStatus.className = 'status error';
}

// 認証
authButton.addEventListener('click', async () => {
    try {
        authButton.disabled = true;
        authStatus.textContent = '認証URLを取得中...';
        authStatus.className = 'status';

        console.log('認証URL取得リクエスト送信:', `${API_BASE}/api/auth/url`);
        
        const response = await fetch(`${API_BASE}/api/auth/url`);
        
        console.log('レスポンスステータス:', response.status);
        console.log('Content-Type:', response.headers.get('content-type'));
        
        // レスポンスがJSONか確認
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
            const text = await response.text();
            console.error('JSON以外のレスポンス:', text.substring(0, 500));
            throw new Error(`サーバーからJSON以外のレスポンスが返されました (${response.status}): ${text.substring(0, 100)}`);
        }
        
        const data = await response.json();
        console.log('レスポンスデータ:', data);

        if (data.success) {
            console.log('認証URL取得成功:', data.authUrl);
            // 認証URLにリダイレクト
            window.location.href = data.authUrl;
        } else {
            const errorMsg = data.error || '認証URL取得に失敗しました';
            console.error('認証URL取得失敗:', errorMsg);
            throw new Error(errorMsg);
        }
    } catch (error) {
        console.error('認証エラー:', error);
        authStatus.textContent = `エラー: ${error.message}`;
        authStatus.className = 'status error';
        authButton.disabled = false;
    }
});

// 事業所選択
selectCompanyButton.addEventListener('click', async () => {
    try {
        const companyId = companySelect.value;
        if (!companyId) {
            alert('事業所を選択してください');
            return;
        }

        const response = await fetch(`${API_BASE}/api/select-company`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ companyId: parseInt(companyId) }),
        });

        const data = await response.json();
        if (data.success) {
            currentCompanyId = data.companyId;
            alert('事業所を選択しました');
        }
    } catch (error) {
        alert(`エラー: ${error.message}`);
    }
});

// 消費税区分確認ダイアログ
function showTaxStatusDialog() {
    return new Promise((resolve) => {
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.5);
            z-index: 2000;
            display: flex;
            justify-content: center;
            align-items: center;
        `;
        
        dialog.innerHTML = `
            <div style="background: white; padding: 30px; border-radius: 12px; max-width: 500px; width: 90%; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);">
                <h3 style="margin-bottom: 20px; color: #333;">消費税区分の確認</h3>
                <p style="margin-bottom: 20px; color: #666;">精度を上げるため、前期・当期の消費税区分を確認してください。</p>
                <div style="margin-bottom: 15px;">
                    <label style="display: block; margin-bottom: 5px; color: #333; font-weight: 600;">前期の消費税区分:</label>
                    <select id="previousTaxStatus" style="width: 100%; padding: 10px; border: 2px solid #e0e0e0; border-radius: 6px; font-size: 1em;">
                        <option value="不明">不明</option>
                        <option value="免税事業者">免税事業者</option>
                        <option value="原則課税">原則課税</option>
                        <option value="簡易課税">簡易課税</option>
                    </select>
                </div>
                <div style="margin-bottom: 20px;">
                    <label style="display: block; margin-bottom: 5px; color: #333; font-weight: 600;">当期の消費税区分:</label>
                    <select id="currentTaxStatus" style="width: 100%; padding: 10px; border: 2px solid #e0e0e0; border-radius: 6px; font-size: 1em;">
                        <option value="不明">不明</option>
                        <option value="免税事業者">免税事業者</option>
                        <option value="原則課税">原則課税</option>
                        <option value="簡易課税">簡易課税</option>
                    </select>
                </div>
                <div style="display: flex; gap: 10px; justify-content: flex-end;">
                    <button id="taxStatusCancel" style="padding: 10px 20px; border: 2px solid #e0e0e0; border-radius: 6px; background: white; cursor: pointer; font-size: 1em;">スキップ</button>
                    <button id="taxStatusConfirm" style="padding: 10px 20px; border: none; border-radius: 6px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; cursor: pointer; font-size: 1em; font-weight: 600;">確認</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(dialog);
        
        const confirmBtn = dialog.querySelector('#taxStatusConfirm');
        const cancelBtn = dialog.querySelector('#taxStatusCancel');
        
        confirmBtn.addEventListener('click', () => {
            const previousStatusElement = dialog.querySelector('#previousTaxStatus');
            const currentStatusElement = dialog.querySelector('#currentTaxStatus');
            const previousStatus = previousStatusElement ? previousStatusElement.value : '不明';
            const currentStatus = currentStatusElement ? currentStatusElement.value : '不明';
            document.body.removeChild(dialog);
            resolve({ previousPeriod: previousStatus, currentPeriod: currentStatus });
        });
        
        cancelBtn.addEventListener('click', () => {
            document.body.removeChild(dialog);
            resolve({ previousPeriod: '不明', currentPeriod: '不明' });
        });
    });
}

// 検討実行
checkButton.addEventListener('click', async () => {
    let progressInterval = null;
    
    try {
        // 消費税区分を確認
        const taxStatus = await showTaxStatusDialog();
        console.log('消費税区分:', taxStatus);
        
        checkButton.disabled = true;
        loading.style.display = 'block';
        resultsSection.style.display = 'none';
        
        // プログレスバーを表示
        const progressContainer = document.getElementById('progressContainer');
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');
        const loadingText = document.querySelector('.loading-text');
        
        if (progressContainer && progressFill && progressText && loadingText) {
            progressContainer.style.display = 'block';
            progressFill.style.width = '0%';
            progressText.textContent = '0%';
            loadingText.textContent = 'AI検討を開始しています...';
            
            // プログレスバーのアニメーション（簡易版：時間ベース）
            let progress = 0;
            progressInterval = setInterval(() => {
                progress += 2;
                if (progress > 90) {
                    progress = 90; // 90%で止める（実際の完了を待つ）
                }
                progressFill.style.width = progress + '%';
                progressText.textContent = Math.round(progress) + '%';
            }, 200);
        }

        const response = await fetch(`${API_BASE}/api/check`, {
            method: 'POST',
        });

        const data = await response.json();

        if (data.success) {
            // プログレスバーを100%に
            if (progressContainer && progressFill && progressText && loadingText && progressInterval) {
                clearInterval(progressInterval);
                progressFill.style.width = '100%';
                progressText.textContent = '100%';
                loadingText.textContent = 'AI検討完了';
                
                // 少し待ってから結果を表示
                setTimeout(() => {
                    currentResults = data.results;
                    displayResults(data);
                }, 500);
            } else {
                currentResults = data.results;
                displayResults(data);
            }
        } else {
            throw new Error(data.error || '検討実行に失敗しました');
        }
    } catch (error) {
        if (progressInterval) {
            clearInterval(progressInterval);
        }
        alert(`エラー: ${error.message}`);
    } finally {
        checkButton.disabled = false;
        loading.style.display = 'none';
        const progressContainer = document.getElementById('progressContainer');
        if (progressContainer) {
            progressContainer.style.display = 'none';
        }
    }
});

// 結果表示
function displayResults(data) {
    // サマリー
    summary.innerHTML = `
        <div class="summary-item">
            <strong>${data.summary.accountsCount}</strong>
            <span>勘定科目</span>
        </div>
        <div class="summary-item">
            <strong>${data.summary.journalsCount}</strong>
            <span>仕訳データ</span>
        </div>
        <div class="summary-item">
            <strong>${data.summary.bsCount}</strong>
            <span>B/S検討</span>
        </div>
        <div class="summary-item">
            <strong>${data.summary.plCount}</strong>
            <span>P/L検討</span>
        </div>
        <div class="summary-item">
            <strong>${data.summary.crCount}</strong>
            <span>C/R検討</span>
        </div>
    `;

    // AI分析
    if (data.aiAnalysis) {
        aiAnalysisContent.textContent = data.aiAnalysis;
        aiAnalysis.style.display = 'block';
    }

    // テーブル表示
    displayTable('bsTable', data.results.bs);
    displayTable('plTable', data.results.pl);
    displayTable('crTable', data.results.cr);

    resultsSection.style.display = 'block';
}

// 検討事項から当期発生額を抽出
function extractCurrentPeriodAmount(consideration) {
    // 「当期発生額: XXX円」の形式から抽出
    const match = consideration.match(/当期発生額:\s*([0-9,]+)\s*円/);
    if (match) {
        return match[1] + '円';
    }
    // 「期首残高: XXX円 → 期末残高: XXX円」の形式から抽出（B/S、C/R用）
    const balanceMatch = consideration.match(/期末残高:\s*([0-9,]+)\s*円/);
    if (balanceMatch) {
        return balanceMatch[1] + '円';
    }
    return '-';
}

// 検討事項から当期発生額の情報を削除
function removeCurrentPeriodAmount(consideration) {
    // 「当期発生額: XXX円（借方: XXX円、貸方: XXX円）」の部分を削除
    return consideration.replace(/当期発生額:\s*[0-9,]+\s*円（借方:\s*[0-9,]+\s*円、貸方:\s*[0-9,]+\s*円）\s*。/g, '')
        .replace(/期首残高:\s*[0-9,]+\s*円\s*→\s*期末残高:\s*([0-9,]+)\s*円（借方:\s*[0-9,]+\s*円、貸方:\s*[0-9,]+\s*円）\s*/g, '');
}

// 検討事項に確認すべき事項があるかチェック
function needsCheck(consideration) {
    const checkKeywords = ['確認してください', '確認', '要確認', '確認すべき', '確認が必要', '確認が必要です', '確認をお願い', '確認をお願いします'];
    return checkKeywords.some(keyword => consideration.includes(keyword));
}

// テーブル表示
function displayTable(tableId, results) {
    const table = document.getElementById(tableId);
    const tbody = table.querySelector('tbody');
    tbody.innerHTML = '';

    if (results.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3">検討事項はありません</td></tr>';
        return;
    }

    results.forEach(result => {
        const currentAmount = extractCurrentPeriodAmount(result.consideration);
        const considerationWithoutAmount = removeCurrentPeriodAmount(result.consideration).trim();
        
        // 検討事項を分割（considerations配列がある場合はそれを使用、ない場合は元の検討事項を分割）
        const considerations = result.considerations || splitConsiderations(considerationWithoutAmount);
        
        const row = document.createElement('tr');
        let considerationHtml = '';
        
        considerations.forEach((consideration, index) => {
            const trimmed = consideration.trim();
            if (!trimmed) return;
            
            const hasCheck = needsCheck(trimmed);
            const checkboxHtml = hasCheck ? '<input type="checkbox" style="margin-right: 5px;">' : '';
            considerationHtml += checkboxHtml + escapeHtml(trimmed);
            
            if (index < considerations.length - 1) {
                considerationHtml += '<br><br>';
            }
        });
        
        row.innerHTML = `
            <td>${escapeHtml(result.accountName)}</td>
            <td style="text-align: right;">${escapeHtml(currentAmount)}</td>
            <td>${considerationHtml}</td>
        `;
        tbody.appendChild(row);
    });
}

// 検討事項を分割する関数
function splitConsiderations(consideration) {
    if (!consideration) return [];
    
    // 「確認してください」「確認」「要確認」などのキーワードで分割
    const keywords = ['確認してください', '確認', '要確認', '確認すべき', '確認が必要', '確認が必要です', '確認をお願い', '確認をお願いします'];
    const parts = [];
    
    // 文を分割（改行や特定のキーワードで分割）
    let currentPart = '';
    const sentences = consideration.split(/\n/).filter(s => s.trim());
    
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


// タブ切り替え
document.querySelectorAll('.tab-button').forEach(button => {
    button.addEventListener('click', () => {
        const tabName = button.dataset.tab;
        
        // すべてのタブを非アクティブに
        document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        
        // 選択されたタブをアクティブに
        button.classList.add('active');
        document.getElementById(`${tabName}Tab`).classList.add('active');
    });
});

// 認証解除
const logoutButton = document.getElementById('logoutButton');
if (logoutButton) {
    logoutButton.addEventListener('click', async () => {
        try {
            const response = await fetch(`${API_BASE}/api/auth/logout`, {
                method: 'POST',
            });

            const data = await response.json();
            if (data.success) {
                currentCompanyId = null;
                currentResults = null;
                authStatus.textContent = '未認証';
                authStatus.className = 'status';
                authSection.style.display = 'block';
                checkSection.style.display = 'none';
                resultsSection.style.display = 'none';
                companyInfo.innerHTML = '';
                alert('認証を解除しました');
            }
        } catch (error) {
            alert(`エラー: ${error.message}`);
        }
    });
}

// Googleドキュメント用のHTMLテーブル形式でコピー（当期発生額列は含めない、チェックボックスを含む）
function copyToTable(results, title) {
    // HTMLテーブル形式（当期発生額列は含めない、チェックボックスを含む）
    let html = `<h2>${title}</h2>\n<table border="1" cellpadding="5" cellspacing="0" style="border-collapse: collapse; width: 100%;">\n`;
    html += '<thead>\n<tr style="background-color: #f0f0f0;">\n<th style="padding: 8px; text-align: left;">勘定科目</th>\n<th style="padding: 8px; text-align: left;">検討事項</th>\n</tr>\n</thead>\n<tbody>\n';
    
    if (results.length === 0) {
        html += '<tr><td colspan="2" style="padding: 8px;">検討事項はありません</td></tr>\n';
    } else {
        results.forEach(result => {
            // 検討事項から当期発生額の情報を削除
            const considerationWithoutAmount = removeCurrentPeriodAmount(result.consideration).trim();
            
            // 検討事項を分割（considerations配列がある場合はそれを使用、ない場合は元の検討事項を分割）
            const considerations = result.considerations || splitConsiderations(considerationWithoutAmount);
            
            let considerationHtml = '';
            considerations.forEach((consideration, index) => {
                const trimmed = consideration.trim();
                if (!trimmed) return;
                
                const hasCheck = needsCheck(trimmed);
                // チェックボックスを表形式で表現（☐ または ☑）
                const checkboxHtml = hasCheck ? '☐ ' : '';
                considerationHtml += checkboxHtml + escapeHtmlForTable(trimmed);
                
                if (index < considerations.length - 1) {
                    considerationHtml += '<br><br>';
                }
            });
            
            html += '<tr>\n';
            html += `<td style="padding: 8px; vertical-align: top;">${escapeHtmlForTable(result.accountName || '')}</td>\n`;
            html += `<td style="padding: 8px; vertical-align: top;">${considerationHtml}</td>\n`;
            html += '</tr>\n';
        });
    }
    
    html += '</tbody>\n</table>';
    
    // プレーンテキスト形式（フォールバック用、当期発生額列は含めない、チェックボックスを含む）
    let text = `${title}\n\n`;
    text += '勘定科目\t検討事項\n';
    if (results.length === 0) {
        text += '検討事項はありません\t\n';
    } else {
        results.forEach(result => {
            const accountName = (result.accountName || '').replace(/\n/g, ' ').replace(/\t/g, ' ');
            // 検討事項から当期発生額の情報を削除
            const considerationWithoutAmount = removeCurrentPeriodAmount(result.consideration).trim();
            
            // 検討事項を分割
            const considerations = result.considerations || splitConsiderations(considerationWithoutAmount);
            
            let considerationText = '';
            considerations.forEach((consideration, index) => {
                const trimmed = consideration.trim();
                if (!trimmed) return;
                
                const hasCheck = needsCheck(trimmed);
                // チェックボックスをテキスト形式で表現（☐ または空白）
                const checkboxText = hasCheck ? '☐ ' : '';
                considerationText += checkboxText + trimmed.replace(/\n/g, ' ').replace(/\t/g, ' ');
                
                if (index < considerations.length - 1) {
                    considerationText += ' | ';
                }
            });
            
            text += `${accountName}\t${considerationText}\n`;
        });
    }
    
    return { html, text };
}

// HTMLテーブル用のエスケープ
function escapeHtmlForTable(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/\n/g, '<br>');
}

// クリップボードにHTMLとテキストの両方をコピー
async function copyTableToClipboard(html, text) {
    try {
        // ClipboardItemを使ってHTMLとテキストの両方をコピー
        const htmlBlob = new Blob([html], { type: 'text/html' });
        const textBlob = new Blob([text], { type: 'text/plain' });
        
        const clipboardItem = new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob
        });
        
        await navigator.clipboard.write([clipboardItem]);
        return true;
    } catch (err) {
        console.error('ClipboardItem API エラー:', err);
        
        // フォールバック1: HTMLをテキストエリアにコピー
        try {
            const textarea = document.createElement('textarea');
            textarea.value = html;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            textarea.style.left = '-9999px';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            return true;
        } catch (err2) {
            console.error('execCommand エラー:', err2);
            
            // フォールバック2: プレーンテキストをコピー
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch (err3) {
                console.error('writeText エラー:', err3);
                return false;
            }
        }
    }
}

// すべての結果を一括でコピー
function copyAllToTable(results) {
    let html = '';
    let text = '';
    
    // B/S検討結果
    if (results.bs && results.bs.length > 0) {
        const bsTable = copyToTable(results.bs, 'B/S検討');
        html += bsTable.html + '\n\n';
        text += bsTable.text + '\n\n';
    }
    
    // P/L検討結果
    if (results.pl && results.pl.length > 0) {
        const plTable = copyToTable(results.pl, 'P/L検討');
        html += plTable.html + '\n\n';
        text += plTable.text + '\n\n';
    }
    
    // C/R検討結果
    if (results.cr && results.cr.length > 0) {
        const crTable = copyToTable(results.cr, 'C/R検討');
        html += crTable.html + '\n\n';
        text += crTable.text + '\n\n';
    }
    
    // すべてが空の場合
    if (!html) {
        html = '<p>検討事項はありません</p>';
        text = '検討事項はありません';
    }
    
    return { html, text };
}

// 表形式コピーボタンのイベントリスナーを設定
function setupTableCopyButtons() {
    // 一括コピーボタン
    const copyAllBtn = document.getElementById('copyAllTable');
    if (copyAllBtn) {
        copyAllBtn.addEventListener('click', async () => {
            if (!currentResults) {
                alert('検討結果がありません');
                return;
            }
            
            const { html, text } = copyAllToTable(currentResults);
            const success = await copyTableToClipboard(html, text);
            
            if (success) {
                alert('すべての検討結果を表形式でコピーしました。Googleドキュメントに貼り付けると表として認識されます。');
            } else {
                alert('コピーに失敗しました');
            }
        });
    }
    
    const copyBsBtn = document.getElementById('copyBsTable');
    const copyPlBtn = document.getElementById('copyPlTable');
    const copyCrBtn = document.getElementById('copyCrTable');
    
    if (copyBsBtn) {
        copyBsBtn.addEventListener('click', async () => {
            if (!currentResults || !currentResults.bs) {
                alert('検討結果がありません');
                return;
            }
            
            const { html, text } = copyToTable(currentResults.bs, 'B/S検討');
            const success = await copyTableToClipboard(html, text);
            
            if (success) {
                alert('表形式でコピーしました。Googleドキュメントに貼り付けると表として認識されます。');
            } else {
                alert('コピーに失敗しました');
            }
        });
    }
    
    if (copyPlBtn) {
        copyPlBtn.addEventListener('click', async () => {
            if (!currentResults || !currentResults.pl) {
                alert('検討結果がありません');
                return;
            }
            
            const { html, text } = copyToTable(currentResults.pl, 'P/L検討');
            const success = await copyTableToClipboard(html, text);
            
            if (success) {
                alert('表形式でコピーしました。Googleドキュメントに貼り付けると表として認識されます。');
            } else {
                alert('コピーに失敗しました');
            }
        });
    }
    
    if (copyCrBtn) {
        copyCrBtn.addEventListener('click', async () => {
            if (!currentResults || !currentResults.cr) {
                alert('検討結果がありません');
                return;
            }
            
            const { html, text } = copyToTable(currentResults.cr, 'C/R検討');
            const success = await copyTableToClipboard(html, text);
            
            if (success) {
                alert('表形式でコピーしました。Googleドキュメントに貼り付けると表として認識されます。');
            } else {
                alert('コピーに失敗しました');
            }
        });
    }
}

// ページ読み込み時に設定
setupTableCopyButtons();

// モーダル閉じる
closeModal.addEventListener('click', () => {
    explainModal.style.display = 'none';
});

window.addEventListener('click', (e) => {
    if (e.target === explainModal) {
        explainModal.style.display = 'none';
    }
});

// HTMLエスケープ
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
