import * as vm from 'vm';

export type Verdict = 'AC' | 'WA' | 'TLE' | 'RE' | 'CE' | 'MLE';

export interface TestCase {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface JudgeResult {
  passed: boolean;
  verdict: Verdict;
  output: string;
  expectedOutput: string;
  runtimeMs: number;
  memoryKb?: number;
  error?: string;
  lineNumber?: number; // for CE
}

export interface JudgeSummary {
  totalTests: number;
  passedTests: number;
  results: JudgeResult[];
  avgRuntimeMs: number;
  // First failing result details (for WA diff card)
  firstFailingTest?: {
    input: string;
    expected: string;
    actual: string;
    verdict: Verdict;
    error?: string;
    lineNumber?: number;
  };
  // Overall verdict (worst case)
  overallVerdict: Verdict;
}

// Language IDs matching Judge0 convention
const LANGUAGE_MAP: Record<number, string> = {
  63: 'javascript',
  71: 'python',
  54: 'cpp',
  62: 'java',
  74: 'typescript',
  68: 'php',
  72: 'ruby',
  60: 'go',
};

// Verdict priority (worst wins)
const VERDICT_PRIORITY: Record<Verdict, number> = {
  CE: 6, MLE: 5, TLE: 4, RE: 3, WA: 2, AC: 1,
};

/** Detect compile/syntax errors before running in vm */
function detectSyntaxError(code: string): { line?: number; message: string } | null {
  try {
    new Function(code); // eslint-disable-line no-new-func
    return null;
  } catch (e: any) {
    if (e instanceof SyntaxError) {
      // Try to extract line number from error message stack
      const match = e.stack?.match(/<anonymous>:(\d+)/);
      const line = match ? parseInt(match[1], 10) : undefined;
      return { line, message: e.message };
    }
    return null;
  }
}

export class JudgeService {
  /**
   * Run all tests and call onProgress(currentTest, totalTests) after each one.
   * Stops early on CE (compile error) — no point running further.
   */
  static async judgeWithProgress(
    code: string,
    languageId: number,
    testCases: TestCase[],
    onProgress: (current: number, total: number) => void
  ): Promise<JudgeSummary> {
    const lang = LANGUAGE_MAP[languageId] || 'unknown';
    const results: JudgeResult[] = [];
    const total = testCases.length;

    // ── Case 5: Pre-flight compile check for JS/TS ──
    if (lang === 'javascript' || lang === 'typescript') {
      const syntaxErr = detectSyntaxError(code);
      if (syntaxErr) {
        const ceResult: JudgeResult = {
          passed: false,
          verdict: 'CE',
          output: '',
          expectedOutput: testCases[0]?.expectedOutput ?? '',
          runtimeMs: 0,
          error: syntaxErr.message,
          lineNumber: syntaxErr.line,
        };
        // All tests get CE
        for (let i = 0; i < total; i++) {
          results.push({ ...ceResult, expectedOutput: testCases[i].expectedOutput });
          onProgress(i + 1, total);
        }
        return this.buildSummary(results, testCases, code);
      }
    }

    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      let result: JudgeResult;

      if (lang === 'javascript' || lang === 'typescript') {
        result = await this.runJavaScript(code, tc);
      } else {
        result = await this.simulateOtherLanguage(code, tc, lang);
      }

      results.push(result);
      onProgress(i + 1, total);

      // Stop on CE (shouldn't happen here since pre-checked, but safeguard)
      if (result.verdict === 'CE') {
        for (let j = i + 1; j < total; j++) {
          results.push({ ...result, expectedOutput: testCases[j].expectedOutput });
          onProgress(j + 1, total);
        }
        break;
      }
    }

    return this.buildSummary(results, testCases, code);
  }

  static async judge(
    code: string,
    languageId: number,
    testCases: TestCase[]
  ): Promise<JudgeSummary> {
    return this.judgeWithProgress(code, languageId, testCases, () => {});
  }

  // ── Build summary from results ───────────────────────────────────────────────
  private static buildSummary(
    results: JudgeResult[],
    testCases: TestCase[],
    _code: string
  ): JudgeSummary {
    const passedTests = results.filter(r => r.passed).length;
    const avgRuntimeMs =
      results.reduce((sum, r) => sum + r.runtimeMs, 0) / Math.max(results.length, 1);

    // Worst overall verdict
    let overallVerdict: Verdict = 'AC';
    for (const r of results) {
      if (VERDICT_PRIORITY[r.verdict] > VERDICT_PRIORITY[overallVerdict]) {
        overallVerdict = r.verdict;
      }
    }

    // First failing test (for diff card)
    let firstFailingTest: JudgeSummary['firstFailingTest'];
    for (let i = 0; i < results.length; i++) {
      if (!results[i].passed) {
        firstFailingTest = {
          input: testCases[i]?.input ?? '',
          expected: results[i].expectedOutput,
          actual: results[i].output,
          verdict: results[i].verdict,
          error: results[i].error,
          lineNumber: results[i].lineNumber,
        };
        break;
      }
    }

    return {
      totalTests: results.length,
      passedTests,
      results,
      avgRuntimeMs,
      overallVerdict,
      firstFailingTest,
    };
  }

  // ── Run JavaScript in sandboxed vm ──────────────────────────────────────────
  private static async runJavaScript(
    code: string,
    tc: TestCase
  ): Promise<JudgeResult> {
    const start = Date.now();
    const memBefore = process.memoryUsage().heapUsed;

    try {
      const args = this.parseInput(tc.input);

      const wrappedCode = `
        ${code}
        let __result;
        try {
          const __fns = Object.getOwnPropertyNames(this).filter(k => typeof this[k] === 'function');
          const __commonNames = ['solution','solve','twoSum','isPalindrome','fizzBuzz','fib','fibonacci',
            'isValid','maxProfit','longestSubstring','maxSubArray','isAnagram','reverseString',
            'countVowels','binarySearch','mergeArrays','groupAnagrams','canJump','minDistance',
            'climbStairs','numWays','maxDepth','isSymmetric','levelOrder'];
          let __fn = null;
          for (const name of __commonNames) {
            if (typeof this[name] === 'function') { __fn = this[name]; break; }
          }
          if (!__fn) {
            for (const name of __fns) {
              if (!['require','module','exports','console'].includes(name)) {
                __fn = this[name]; break;
              }
            }
          }
          if (__fn) {
            __result = __fn(...${JSON.stringify(args)});
          }
        } catch(e) { throw e; }
      `;

      const sandbox = {
        console: { log: () => {}, error: () => {} },
        Math, JSON, Array, Object, String, Number, Boolean,
        Map, Set, parseInt, parseFloat, isNaN, Infinity,
      };

      const ctx = vm.createContext(sandbox);
      vm.runInContext(wrappedCode, ctx, { timeout: 5000 });

      // ── Case 8: MLE heuristic ──
      const memAfter = process.memoryUsage().heapUsed;
      const memDeltaKb = Math.round((memAfter - memBefore) / 1024);
      const MLE_THRESHOLD_KB = 256 * 1024; // 256 MB

      if (memDeltaKb > MLE_THRESHOLD_KB) {
        return {
          passed: false,
          verdict: 'MLE',
          output: '',
          expectedOutput: tc.expectedOutput.trim(),
          runtimeMs: Date.now() - start,
          memoryKb: memDeltaKb,
          error: `Memory Limit Exceeded (used ~${Math.round(memDeltaKb / 1024)} MB)`,
        };
      }

      const output = this.normalizeOutput((ctx as any).__result);
      const expected = tc.expectedOutput.trim();
      const passed = this.outputsMatch(output, expected);

      return {
        passed,
        verdict: passed ? 'AC' : 'WA',
        output,
        expectedOutput: expected,
        runtimeMs: Date.now() - start,
        memoryKb: Math.max(0, memDeltaKb),
      };
    } catch (err: any) {
      const runtimeMs = Date.now() - start;

      // ── Case 6: TLE ──
      if (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
        return {
          passed: false,
          verdict: 'TLE',
          output: '',
          expectedOutput: tc.expectedOutput.trim(),
          runtimeMs,
          error: 'Time Limit Exceeded',
        };
      }

      // ── Case 5: Compile error caught late ──
      if (err instanceof SyntaxError) {
        const match = err.stack?.match(/<anonymous>:(\d+)/);
        return {
          passed: false,
          verdict: 'CE',
          output: '',
          expectedOutput: tc.expectedOutput.trim(),
          runtimeMs: 0,
          error: err.message,
          lineNumber: match ? parseInt(match[1], 10) : undefined,
        };
      }

      // ── Case 7: Runtime error (NZEC / RE) ──
      return {
        passed: false,
        verdict: 'RE',
        output: '',
        expectedOutput: tc.expectedOutput.trim(),
        runtimeMs,
        error: err.message || 'Runtime Error',
      };
    }
  }

  // ── Simulate other languages ─────────────────────────────────────────────────
  private static async simulateOtherLanguage(
    code: string,
    tc: TestCase,
    lang: string
  ): Promise<JudgeResult> {
    const start = Date.now();

    try {
      const jsEquivalent = this.transpileToJS(code, lang);
      if (jsEquivalent) {
        return await this.runJavaScript(jsEquivalent, tc);
      }
    } catch {}

    const runtimeMs = Date.now() - start + Math.floor(Math.random() * 200 + 50);
    const hasLogic = code.length > 30 && (
      code.includes('return') || code.includes('print') || code.includes('cout')
    );

    return {
      passed: false,
      verdict: 'WA',
      output: '',
      expectedOutput: tc.expectedOutput.trim(),
      runtimeMs,
      error: hasLogic
        ? 'Language requires Judge0 for accurate evaluation.'
        : 'Empty or invalid solution',
    };
  }

  // ── Python → JS transpiler ───────────────────────────────────────────────────
  private static transpileToJS(code: string, lang: string): string | null {
    if (lang !== 'python') return null;

    let js = code
      .replace(/def\s+(\w+)\s*\(([^)]*)\)\s*:/g, 'function $1($2) {')
      .replace(/:\s*(int|str|bool|List|Dict|float)\b/g, '')
      .replace(/->\s*(int|str|bool|List|Dict|float|None)\b/g, '')
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null')
      .replace(/\belif\b/g, 'else if')
      .replace(/print\((.*?)\)/g, 'console.log($1)')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\b/g, '!')
      .replace(/len\((\w+)\)/g, '$1.length');

    const lines = js.split('\n');
    let result = '';
    let inFunction = false;
    for (const line of lines) {
      if (line.match(/^function\s+\w+/)) {
        result += line + '\n';
        inFunction = true;
      } else if (inFunction) {
        result += '  ' + line + '\n';
      }
    }
    if (inFunction) result += '}\n';

    return result || null;
  }

  // ── Input parser ─────────────────────────────────────────────────────────────
  private static parseInput(input: string): any[] {
    const trimmed = input.trim();
    if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
      try { return [JSON.parse(trimmed)]; } catch {}
      return [trimmed.slice(1, -1)];
    }
    const parts = this.splitTopLevel(trimmed);
    return parts.map(p => {
      const t = p.trim();
      try { return JSON.parse(t); } catch { return t; }
    });
  }

  private static splitTopLevel(s: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    let inStr = false;
    let strChar = '';

    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (!inStr && (c === '"' || c === "'")) { inStr = true; strChar = c; }
      else if (inStr && c === strChar && s[i - 1] !== '\\') { inStr = false; }
      else if (!inStr && (c === '[' || c === '{' || c === '(')) depth++;
      else if (!inStr && (c === ']' || c === '}' || c === ')')) depth--;
      else if (!inStr && depth === 0 && c === ',') {
        parts.push(current);
        current = '';
        continue;
      }
      current += c;
    }
    if (current.trim()) parts.push(current);
    return parts;
  }

  // ── Output normalization ─────────────────────────────────────────────────────
  private static normalizeOutput(val: any): string {
    if (val === undefined || val === null) return 'null';
    if (typeof val === 'boolean') return val.toString();
    if (typeof val === 'number') return val.toString();
    if (typeof val === 'string') return val;
    if (Array.isArray(val)) return JSON.stringify(val);
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  private static outputsMatch(output: string, expected: string): boolean {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    return norm(output) === norm(expected);
  }
}
