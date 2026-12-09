/**
 * @param {unknown} error
 * @param {string} fallback
 */
export function strategyErrorMessage(error, fallback) {
  const raw = typeof error === 'string'
    ? error
    : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  const message = raw.trim().replace(/^FirebaseError:\s*/i, '');
  return !message || /^(?:functions\/)?internal(?:\s*\[\d+\])?$/i.test(message)
    ? fallback
    : message;
}
