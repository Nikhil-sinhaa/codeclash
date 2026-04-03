import { Judge0Language } from '../types';

export const LANGUAGE_MAPPING: Record<string, number> = {
  'python': 71,
  'javascript': 63,
  'cpp': 54,
  'java': 62,
  'go': 60,
  'py': 71,
  'js': 63,
  'c++': 54,
  'ts': 63, // TypeScript maps to JavaScript
};

export const SUPPORTED_LANGUAGES: Judge0Language[] = [
  { id: 71, name: 'Python', extension: '.py' },
  { id: 63, name: 'JavaScript', extension: '.js' },
  { id: 54, name: 'C++', extension: '.cpp' },
  { id: 62, name: 'Java', extension: '.java' },
  { id: 60, name: 'Go', extension: '.go' },
];

export const JUDGE0_CONFIG = {
  BASE_URL: process.env.JUDGE0_URL || 'http://localhost:2358',
  API_URL: process.env.JUDGE0_API_URL || 'http://localhost:2358',
  TIMEOUT_MS: 8000, // 8 seconds timeout for all Judge0 calls
  POLL_INTERVAL_MS: 500, // 500ms polling interval
  MAX_POLL_ATTEMPTS: 20,
  HEALTH_CHECK_INTERVAL: 30000, // 30 seconds between health checks
};

export const EXECUTION_LIMITS = {
  CPU_TIME_LIMIT: 2, // 2 seconds per test case (prevents infinite loops)
  MEMORY_LIMIT: 262144, // 256MB in KB (Judge0 uses KB)
  WALL_TIME_LIMIT: 6, // 6 seconds wall time (3x CPU time)
  MAX_OUTPUT_SIZE: 65536, // 64KB (reduced for security)
};

export const DAMAGE_CONFIG = {
  BASE_DAMAGE: 20,
  MAX_DAMAGE: 70,
  PARTIAL_DAMAGE_PER_TEST: 2,
  EFFICIENCY_BONUS: 10,
  ALL_PASS_BONUS: 15,
  FIRST_SOLVE_BONUS: 25,
  STARTING_HP: 500,
  SPEED_MIN_MULTIPLIER: 0.5,
};

export const JUDGE0_STATUS_CODES = {
  QUEUED: 1,
  PROCESSING: 2,
  SUCCESS: 3,
  WRONG_ANSWER: 4,
  RUNTIME_ERROR: 5,
  TIME_LIMIT_EXCEEDED: 6,
  COMPILATION_ERROR: 7,
  MEMORY_LIMIT_EXCEEDED: 8,
  INTERNAL_ERROR: 9,
  ACCEPTED: 3, // Same as SUCCESS
};

// Status ID to standardized status string mapping (for batch execution results)
export const JUDGE0_STATUS_MAP: Record<number, string> = {
  3: 'accepted',
  4: 'wrong_answer',
  5: 'runtime_error',
  6: 'time_limit_exceeded',
  7: 'compile_error',
  8: 'memory_limit_exceeded',
  9: 'internal_error',
  10: 'memory_limit_exceeded', // MLE alternate
  11: 'runtime_error', // Runtime error (SIGSEGV, etc.)
  12: 'runtime_error', // Runtime error (SIGXFSZ)
  13: 'runtime_error', // Runtime error (SIGFPE)
  14: 'runtime_error', // Runtime error (SIGABRT)
  15: 'runtime_error', // Runtime error (NZEC)
  16: 'runtime_error', // Runtime error (other)
  17: 'runtime_error', // Runtime error (SIGSYS)
  18: 'runtime_error', // Runtime error (SIGXCPU)
  19: 'runtime_error', // Runtime error (SIGBUS)
  20: 'internal_error', // Internal Error
};

export function getLanguageId(language: string): number {
  const normalizedLang = language.toLowerCase();
  const langId = LANGUAGE_MAPPING[normalizedLang];
  
  if (!langId) {
    throw new Error(`Unsupported language: ${language}. Supported languages: ${Object.keys(LANGUAGE_MAPPING).join(', ')}`);
  }
  
  return langId;
}

export function getLanguageName(languageId: number): string {
  const lang = SUPPORTED_LANGUAGES.find(l => l.id === languageId);
  return lang?.name || 'Unknown';
}

export function isSuccessfulExecution(statusId: number): boolean {
  return statusId === JUDGE0_STATUS_CODES.SUCCESS || statusId === JUDGE0_STATUS_CODES.ACCEPTED;
}

export function getExecutionLimits(language: string) {
  // Language-specific limits can be added here
  const limits = { ...EXECUTION_LIMITS };
  
  // For compiled languages, give slightly more time but still keep limits strict
  if (['java', 'cpp', 'go'].includes(language.toLowerCase())) {
    limits.CPU_TIME_LIMIT = 3; // 3 seconds for compiled languages
    limits.WALL_TIME_LIMIT = 9; // 3x CPU time
  }
  
  return limits;
}
