/**
 * Retry utility with exponential backoff
 */

const MAX_RETRY_ATTEMPTS = parseInt(process.env.MAX_RETRY_ATTEMPTS) || 3;
const RETRY_BACKOFF_MS = parseInt(process.env.RETRY_BACKOFF_MS) || 1000;
const RETRY_BACKOFF_MULTIPLIER = parseInt(process.env.RETRY_BACKOFF_MULTIPLIER) || 2;

/**
 * Sleep for specified milliseconds
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Calculate backoff delay with exponential backoff and jitter
 * @param {number} attempt - Current attempt number (0-indexed)
 * @param {number} baseDelay - Base delay in milliseconds
 * @param {number} multiplier - Exponential multiplier
 * @returns {number} - Delay in milliseconds
 */
function calculateBackoff(attempt, baseDelay = RETRY_BACKOFF_MS, multiplier = RETRY_BACKOFF_MULTIPLIER) {
  const exponentialDelay = baseDelay * Math.pow(multiplier, attempt);
  // Add jitter (±25%)
  const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);
  return Math.floor(exponentialDelay + jitter);
}

/**
 * Retry a function with exponential backoff
 * @param {Function} fn - Function to retry
 * @param {Object} options - Retry options
 * @param {number} options.maxAttempts - Maximum number of attempts
 * @param {number} options.baseDelay - Base delay in milliseconds
 * @param {number} options.multiplier - Exponential multiplier
 * @param {Function} options.onRetry - Callback on retry
 * @returns {Promise} - Result of the function
 */
async function retryWithBackoff(fn, options = {}) {
  const {
    maxAttempts = MAX_RETRY_ATTEMPTS,
    baseDelay = RETRY_BACKOFF_MS,
    multiplier = RETRY_BACKOFF_MULTIPLIER,
    onRetry = null
  } = options;

  let lastError;
  
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      if (attempt < maxAttempts - 1) {
        const delay = calculateBackoff(attempt, baseDelay, multiplier);
        
        if (onRetry) {
          onRetry(attempt + 1, maxAttempts, delay, error);
        }
        
        await sleep(delay);
      }
    }
  }
  
  throw lastError;
}

module.exports = {
  retryWithBackoff,
  calculateBackoff,
  sleep
};

