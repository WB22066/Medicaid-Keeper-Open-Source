import * as fs from 'fs';
import * as path from 'path';

const COLORS = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
  bgBlue: '\x1b[44m',
};

export class TestLogger {
  private logFile: string;
  private startTime: number;
  private testCounts = {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
  };
  private currentSection = '';
  private logs: string[] = [];

  constructor() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    this.logFile = path.join(process.cwd(), 'tests', 'integration', `test-results-${timestamp}.log`);
    this.startTime = Date.now();
    this.writeToFile(`\n${'='.repeat(80)}\n`);
    this.writeToFile(`API Integration Test Suite - ${new Date().toISOString()}\n`);
    this.writeToFile(`${'='.repeat(80)}\n\n`);
  }

  private writeToFile(message: string) {
    const cleanMessage = message.replace(/\x1b\[[0-9;]*m/g, '');
    this.logs.push(cleanMessage);
    fs.appendFileSync(this.logFile, cleanMessage);
  }

  private log(message: string) {
    console.log(message);
    this.writeToFile(message + '\n');
  }

  section(title: string) {
    this.currentSection = title;
    const border = '─'.repeat(70);
    const header = `\n${COLORS.bright}${COLORS.cyan}┌${border}┐${COLORS.reset}`;
    const content = `${COLORS.bright}${COLORS.cyan}│${COLORS.reset} ${COLORS.bright}${title.padEnd(68)}${COLORS.cyan}│${COLORS.reset}`;
    const footer = `${COLORS.bright}${COLORS.cyan}└${border}┘${COLORS.reset}`;
    this.log(header);
    this.log(content);
    this.log(footer);
  }

  subsection(title: string) {
    this.log(`\n${COLORS.yellow}▸ ${title}${COLORS.reset}`);
  }

  info(message: string) {
    this.log(`  ${COLORS.dim}ℹ ${message}${COLORS.reset}`);
  }

  request(method: string, url: string, body?: any) {
    this.log(`  ${COLORS.blue}→ ${method} ${url}${COLORS.reset}`);
    if (body && Object.keys(body).length > 0) {
      const bodyStr = JSON.stringify(body, null, 2).split('\n').map(l => `    ${l}`).join('\n');
      this.log(`${COLORS.dim}${bodyStr}${COLORS.reset}`);
    }
  }

  response(status: number, data?: any, duration?: number) {
    const statusColor = status >= 200 && status < 300 ? COLORS.green : status >= 400 ? COLORS.red : COLORS.yellow;
    const durationStr = duration ? ` (${duration}ms)` : '';
    this.log(`  ${statusColor}← ${status}${durationStr}${COLORS.reset}`);
    if (data && typeof data === 'object') {
      const dataStr = JSON.stringify(data, null, 2);
      if (dataStr.length < 500) {
        const formatted = dataStr.split('\n').map(l => `    ${COLORS.dim}${l}${COLORS.reset}`).join('\n');
        this.log(formatted);
      } else {
        this.log(`    ${COLORS.dim}[Response data truncated - ${dataStr.length} chars]${COLORS.reset}`);
      }
    }
  }

  pass(testName: string, details?: string) {
    this.testCounts.total++;
    this.testCounts.passed++;
    this.log(`  ${COLORS.green}✓ PASS${COLORS.reset} ${testName}${details ? ` ${COLORS.dim}(${details})${COLORS.reset}` : ''}`);
  }

  fail(testName: string, error: string) {
    this.testCounts.total++;
    this.testCounts.failed++;
    this.log(`  ${COLORS.red}✗ FAIL${COLORS.reset} ${testName}`);
    this.log(`    ${COLORS.red}Error: ${error}${COLORS.reset}`);
  }

  skip(testName: string, reason?: string) {
    this.testCounts.total++;
    this.testCounts.skipped++;
    this.log(`  ${COLORS.yellow}○ SKIP${COLORS.reset} ${testName}${reason ? ` - ${reason}` : ''}`);
  }

  warn(message: string) {
    this.log(`  ${COLORS.yellow}⚠ ${message}${COLORS.reset}`);
  }

  error(message: string) {
    this.log(`  ${COLORS.red}✗ ${message}${COLORS.reset}`);
  }

  data(label: string, value: any) {
    const valueStr = typeof value === 'object' ? JSON.stringify(value) : String(value);
    this.log(`  ${COLORS.magenta}◆ ${label}:${COLORS.reset} ${valueStr}`);
  }

  comparison(label: string, expected: any, actual: any) {
    const match = JSON.stringify(expected) === JSON.stringify(actual);
    const icon = match ? `${COLORS.green}✓` : `${COLORS.red}✗`;
    this.log(`  ${icon} ${label}${COLORS.reset}`);
    if (!match) {
      this.log(`    ${COLORS.dim}Expected: ${JSON.stringify(expected)}${COLORS.reset}`);
      this.log(`    ${COLORS.dim}Actual:   ${JSON.stringify(actual)}${COLORS.reset}`);
    }
    return match;
  }

  separator() {
    this.log(`${COLORS.dim}${'─'.repeat(72)}${COLORS.reset}`);
  }

  summary() {
    const duration = ((Date.now() - this.startTime) / 1000).toFixed(2);
    const passRate = this.testCounts.total > 0 
      ? ((this.testCounts.passed / this.testCounts.total) * 100).toFixed(1) 
      : '0';

    this.log(`\n${'═'.repeat(72)}`);
    this.log(`${COLORS.bright}                        TEST SUMMARY${COLORS.reset}`);
    this.log(`${'═'.repeat(72)}`);
    this.log(`  Duration: ${duration}s`);
    this.log(`  Total:    ${this.testCounts.total}`);
    this.log(`  ${COLORS.green}Passed:   ${this.testCounts.passed}${COLORS.reset}`);
    this.log(`  ${COLORS.red}Failed:   ${this.testCounts.failed}${COLORS.reset}`);
    this.log(`  ${COLORS.yellow}Skipped:  ${this.testCounts.skipped}${COLORS.reset}`);
    this.log(`  Pass Rate: ${passRate}%`);
    this.log(`${'═'.repeat(72)}`);
    
    if (this.testCounts.failed > 0) {
      this.log(`\n${COLORS.bgRed}${COLORS.white} TESTS FAILED ${COLORS.reset}`);
    } else {
      this.log(`\n${COLORS.bgGreen}${COLORS.white} ALL TESTS PASSED ${COLORS.reset}`);
    }
    
    this.log(`\n${COLORS.dim}Full log saved to: ${this.logFile}${COLORS.reset}\n`);
    
    return {
      passed: this.testCounts.passed,
      failed: this.testCounts.failed,
      skipped: this.testCounts.skipped,
      total: this.testCounts.total,
      duration: parseFloat(duration),
      logFile: this.logFile,
    };
  }
}

export const logger = new TestLogger();
