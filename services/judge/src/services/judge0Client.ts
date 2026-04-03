import axios, { AxiosInstance } from 'axios';
import { Judge0Submission, Judge0Result, TestCase, TestCaseResult, BatchTestResult } from '../types';
import { JUDGE0_CONFIG, getLanguageId, getExecutionLimits, isSuccessfulExecution, JUDGE0_STATUS_CODES, JUDGE0_STATUS_MAP } from '../config/constants';

// Helper to encode to base64
const toBase64 = (str: string): string => Buffer.from(str).toString('base64');

// Helper to decode from base64
const fromBase64 = (str: string | null | undefined): string => {
  if (!str) return '';
  try {
    return Buffer.from(str, 'base64').toString('utf-8');
  } catch {
    return '';
  }
};

// Helper for sleep/delay
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export class Judge0Client {
  private client: AxiosInstance;
  private baseUrl: string;
  private isHealthy: boolean = true;
  private lastHealthCheck: number = 0;
  private healthCheckInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.baseUrl = JUDGE0_CONFIG.API_URL;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: JUDGE0_CONFIG.TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Start periodic health checks
    this.startHealthChecks();
  }

  /**
   * Execute code against multiple test cases using Judge0 batch API
   * Implements retry logic, base64 encoding, and polling for results
   */
  async runJudge0Batch(
    code: string,
    language: string,
    testCases: TestCase[]
  ): Promise<{ results: BatchTestResult[]; hasCompileError: boolean; compileOutput: string }> {
    const languageId = getLanguageId(language);
    const limits = getExecutionLimits(language);

    // Build batch submissions with base64 encoding
    const submissions = testCases.map((tc) => ({
      source_code: toBase64(code),
      language_id: languageId,
      stdin: toBase64(tc.input),
      expected_output: toBase64(tc.expectedOutput),
      cpu_time_limit: limits.CPU_TIME_LIMIT,
      wall_time_limit: limits.WALL_TIME_LIMIT,
      memory_limit: limits.MEMORY_LIMIT,
    }));

    // Submit batch with retry logic
    let response;
    try {
      response = await this.client.post(
        '/submissions/batch?base64_encoded=true',
        { submissions },
        { timeout: 15000 }
      );
    } catch (error) {
      console.warn('[Judge0] Batch submission failed, retrying once...', error);
      await sleep(3000);
      try {
        response = await this.client.post(
          '/submissions/batch?base64_encoded=true',
          { submissions },
          { timeout: 15000 }
        );
      } catch {
        throw new Error('JUDGE_UNAVAILABLE');
      }
    }

    // Extract tokens from response
    const tokens: string[] = response.data.map((r: { token: string }) => r.token);

    // Poll for batch results
    const judge0Results = await this.pollBatchResults(tokens);

    // Map results to standardized format
    const results: BatchTestResult[] = judge0Results.map((r, i) => ({
      testIndex: i,
      passed: r.status.id === JUDGE0_STATUS_CODES.ACCEPTED,
      status: JUDGE0_STATUS_MAP[r.status.id] ?? 'unknown',
      runtime: parseFloat(r.time || '0') * 1000, // Convert to ms
      memory: r.memory || 0, // KB
      stdout: fromBase64(r.stdout),
      stderr: fromBase64(r.stderr),
      compileOutput: fromBase64(r.compile_output),
      isHidden: testCases[i]?.isHidden ?? false,
    }));

    // Check for compile error (usually first result has the compile error for all)
    const hasCompileError = results.some(r => r.status === 'compile_error');
    const compileOutput = results.find(r => r.compileOutput)?.compileOutput || '';

    return { results, hasCompileError, compileOutput };
  }

  /**
   * Poll for batch results using tokens
   */
  private async pollBatchResults(tokens: string[]): Promise<Judge0Result[]> {
    const maxAttempts = JUDGE0_CONFIG.MAX_POLL_ATTEMPTS;
    const pollInterval = JUDGE0_CONFIG.POLL_INTERVAL_MS;
    const startTime = Date.now();

    // Create a map to track which tokens are still pending
    const pendingTokens = new Set(tokens);
    const results = new Map<string, Judge0Result>();

    while (pendingTokens.size > 0) {
      // Check overall timeout
      if (Date.now() - startTime > JUDGE0_CONFIG.TIMEOUT_MS) {
        throw new Error('Judge0 batch submission timeout');
      }

      // Poll for pending tokens
      const tokenList = Array.from(pendingTokens).join(',');
      try {
        const response = await this.client.get(`/submissions/batch?tokens=${tokenList}&base64_encoded=true`);
        const batchResults: Judge0Result[] = response.data.submissions || [];

        for (const result of batchResults) {
          // Check if submission is finished (status.id >= 3 means finished)
          if (result.status.id >= JUDGE0_STATUS_CODES.SUCCESS) {
            pendingTokens.delete(result.token);
            results.set(result.token, result);
          }
        }

        // If still pending, wait and retry
        if (pendingTokens.size > 0) {
          await sleep(pollInterval);
        }
      } catch (error) {
        console.error('[Judge0] Error polling batch results:', error);
        await sleep(pollInterval);
      }
    }

    // Return results in original token order
    return tokens.map(token => results.get(token)!);
  }

  /**
   * Legacy single submission method (kept for backward compatibility)
   */
  async submitCode(
    sourceCode: string,
    language: string,
    stdin?: string,
    expectedOutput?: string
  ): Promise<Judge0Result> {
    // Check Judge0 health before submission
    if (!(await this.checkHealth())) {
      throw new Error('Judge0 service is currently unavailable. Please try again.');
    }

    const languageId = getLanguageId(language);
    const limits = getExecutionLimits(language);

    const submission: Judge0Submission = {
      source_code: sourceCode,
      language_id: languageId,
      stdin,
      expected_output: expectedOutput,
      cpu_time_limit: limits.CPU_TIME_LIMIT,
      memory_limit: limits.MEMORY_LIMIT,
      max_cpu_time: limits.CPU_TIME_LIMIT + 1,
      max_memory: limits.MEMORY_LIMIT + 64,
      wall_time_limit: limits.WALL_TIME_LIMIT,
    };

    try {
      console.log(`Submitting code to Judge0: language=${language}, language_id=${languageId}`);

      const response = await this.client.post('/submissions', submission);
      const token = response.data.token;

      // Poll for result with timeout wrapper
      return await this.pollForResultWithTimeout(token);
    } catch (error) {
      console.error('Error submitting code to Judge0:', error);

      // Mark as unhealthy on error
      this.isHealthy = false;

      if (axios.isAxiosError(error) && error.code === 'ECONNABORTED') {
        throw new Error('Judge0 service timed out. Please try again.');
      }

      throw new Error('Failed to submit code to Judge0. Please try again.');
    }
  }

  /**
   * Legacy batch method - now delegates to new runJudge0Batch
   * Kept for backward compatibility with existing code
   */
  async submitBatch(sourceCode: string, language: string, testCases: TestCase[]): Promise<TestCaseResult[]> {
    const { results } = await this.runJudge0Batch(sourceCode, language, testCases);

    // Map BatchTestResult to TestCaseResult for compatibility
    return results.map((r, i) => ({
      input: testCases[i]?.input || '',
      expectedOutput: testCases[i]?.expectedOutput || '',
      actualOutput: r.stdout.trim(),
      passed: r.passed,
      runtime_ms: r.runtime,
      memory_kb: r.memory,
      statusCode: r.passed ? JUDGE0_STATUS_CODES.ACCEPTED : JUDGE0_STATUS_CODES.WRONG_ANSWER,
      statusDescription: r.status,
    }));
  }

  private async pollForResultWithTimeout(token: string): Promise<Judge0Result> {
    let attempts = 0;
    const maxAttempts = JUDGE0_CONFIG.MAX_POLL_ATTEMPTS;
    const startTime = Date.now();

    while (attempts < maxAttempts) {
      // Check if we've exceeded the overall timeout
      if (Date.now() - startTime > JUDGE0_CONFIG.TIMEOUT_MS) {
        throw new Error('Judge0 submission timeout. Please try again.');
      }

      try {
        const response = await this.client.get(`/submissions/${token}`);
        const result = response.data;

        // Check if submission is finished
        if (result.status.id >= JUDGE0_STATUS_CODES.SUCCESS) {
          return result;
        }

        // Still processing, wait and poll again
        await sleep(JUDGE0_CONFIG.POLL_INTERVAL_MS);
        attempts++;
      } catch (error) {
        console.error(`Error polling for result (attempt ${attempts + 1}):`, error);
        attempts++;

        if (attempts >= maxAttempts) {
          throw new Error('Failed to get result from Judge0 after maximum attempts');
        }

        await sleep(JUDGE0_CONFIG.POLL_INTERVAL_MS);
      }
    }

    throw new Error(`Judge0 submission timeout after ${maxAttempts} attempts`);
  }

  private isTestCasePassed(result: Judge0Result): boolean {
    // Check if execution was successful and output matches expected
    if (!isSuccessfulExecution(result.status.id)) {
      return false;
    }

    const actualOutput = (result.stdout || '').trim();
    const expectedOutput = (result.expected_output || '').trim();

    return actualOutput === expectedOutput;
  }

  async getSupportedLanguages(): Promise<any[]> {
    try {
      const response = await this.client.get('/languages');
      return response.data;
    } catch (error) {
      console.error('Error fetching supported languages:', error);
      throw new Error('Failed to fetch supported languages from Judge0');
    }
  }

  async getSystemInfo(): Promise<any> {
    try {
      const response = await this.client.get('/system');
      return response.data;
    } catch (error) {
      console.error('Error fetching system info:', error);
      throw new Error('Failed to fetch system info from Judge0');
    }
  }

  async healthCheck(): Promise<boolean> {
    return await this.checkHealth();
  }

  private async checkHealth(): Promise<boolean> {
    try {
      const response = await this.client.get('/system', {
        timeout: 3000, // 3 second timeout for health check
      });

      this.isHealthy = true;
      this.lastHealthCheck = Date.now();
      return true;
    } catch (error) {
      console.error('[Judge0] Health check failed:', error);
      this.isHealthy = false;
      return false;
    }
  }

  private startHealthChecks(): void {
    // Check health immediately
    this.checkHealth();

    // Then check periodically
    this.healthCheckInterval = setInterval(() => {
      this.checkHealth();
    }, JUDGE0_CONFIG.HEALTH_CHECK_INTERVAL);
  }

  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  getHealthStatus(): { isHealthy: boolean; lastCheck: number } {
    return {
      isHealthy: this.isHealthy,
      lastCheck: this.lastHealthCheck,
    };
  }
}
