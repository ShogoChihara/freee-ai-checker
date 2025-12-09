import { CheckResult } from '../types/freee';

export class MarkdownOutput {
  /**
   * B/S検討結果をマークダウン形式で出力
   */
  generateBS(results: CheckResult[]): string {
    let markdown = '## B/S検討\n\n';
    markdown += '|勘定科目|検討事項|\n';
    markdown += '|--------|--------|\n';

    if (results.length === 0) {
      markdown += '|（該当なし）|検討事項はありません|\n';
    } else {
      results.forEach(result => {
        const accountName = this.escapeMarkdown(result.accountName);
        const consideration = this.escapeMarkdown(result.consideration);
        markdown += `|${accountName}|${consideration}|\n`;
      });
    }

    return markdown;
  }

  /**
   * P/L検討結果をマークダウン形式で出力
   */
  generatePL(results: CheckResult[]): string {
    let markdown = '## P/L検討\n\n';
    markdown += '|勘定科目|検討事項|\n';
    markdown += '|--------|--------|\n';

    if (results.length === 0) {
      markdown += '|（該当なし）|検討事項はありません|\n';
    } else {
      results.forEach(result => {
        const accountName = this.escapeMarkdown(result.accountName);
        const consideration = this.escapeMarkdown(result.consideration);
        markdown += `|${accountName}|${consideration}|\n`;
      });
    }

    return markdown;
  }

  /**
   * C/R検討結果をマークダウン形式で出力
   */
  generateCR(results: CheckResult[]): string {
    let markdown = '## C/R検討\n\n';
    markdown += '|勘定科目|検討事項|\n';
    markdown += '|--------|--------|\n';

    if (results.length === 0) {
      markdown += '|（該当なし）|検討事項はありません|\n';
    } else {
      results.forEach(result => {
        const accountName = this.escapeMarkdown(result.accountName);
        const consideration = this.escapeMarkdown(result.consideration);
        markdown += `|${accountName}|${consideration}|\n`;
      });
    }

    return markdown;
  }

  /**
   * 全体のマークダウンを生成
   */
  generateAll(
    bsResults: CheckResult[],
    plResults: CheckResult[],
    crResults: CheckResult[]
  ): string {
    let markdown = '# 決算検討結果\n\n';
    markdown += this.generateBS(bsResults) + '\n\n';
    markdown += this.generatePL(plResults) + '\n\n';
    markdown += this.generateCR(crResults) + '\n';

    return markdown;
  }

  /**
   * マークダウン記号をエスケープ
   */
  private escapeMarkdown(text: string): string {
    return text
      .replace(/\|/g, '\\|')
      .replace(/\n/g, '<br>');
  }

  /**
   * ファイルに出力
   */
  async writeToFile(content: string, filePath: string): Promise<void> {
    const fs = await import('fs/promises');
    await fs.writeFile(filePath, content, 'utf-8');
  }
}

