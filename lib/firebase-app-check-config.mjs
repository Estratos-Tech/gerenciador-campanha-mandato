/** Validate transport-safe public configuration, not provider registration or attestation. */
export function resolveAppCheckSiteKey(value, { required = true, label = 'VITE_APP_CHECK_SITE_KEY' } = {}) {
  if (value === undefined || value === '') {
    if (!required) return undefined;
    throw new Error(`${label} must be explicitly configured with the public reCAPTCHA v3 site key.`);
  }
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(value)) {
    throw new Error(`${label} must be a public site key without whitespace or control characters.`);
  }
  return value;
}
