/**
 * Sanitizes sensitive data (Authorization headers, Telegram login tokens, api_hash,
 * OTPs, passwords, emails, and phone numbers) before writing logs.
 * Ported directly from TeleDisco.Core/Config/LogSanitizer.cs.
 */
export function sanitizeLog(input: string | null | undefined): string {
  if (!input) {
    return '';
  }

  let result = input;

  // 1. Authorization headers (Basic / Bearer)
  result = result.replace(/\bAuthorization\s*:\s*(Basic|Bearer)\s+[A-Za-z0-9+/=._-]+/gi, 'Authorization: $1 [REDACTED]');
  result = result.replace(/(Basic|Bearer)\s+(?!\[REDACTED\])[A-Za-z0-9+/=._-]+/gi, '$1 [REDACTED]');

  // 2. Telegram QR login URL token
  result = result.replace(/tg:\/\/login\?token=[A-Za-z0-9_\-=+/]+/gi, 'tg://login?token=[REDACTED]');

  // 3. Key-value secrets (api_hash, password, otp, token, secret, RCLONE_WEBDAV_PASS, etc.)
  result = result.replace(
    /\b(api_hash|password|passwd|pass|otp|verification_code|phone_code|code|secret|token|rclone_webdav_pass)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,'"&;}]+)/gi,
    '$1=[REDACTED]'
  );

  // 4. Standalone 32-char hex strings (typical Telegram api_hash)
  result = result.replace(/\b[0-9a-f]{32}\b/gi, '[HASH_REDACTED]');

  // 5. Email addresses (mask local part)
  result = result.replace(/\b([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, (_match, local: string, domain: string) => {
    const prefix = local.length > 0 ? local[0] : '*';
    return `${prefix}***@${domain}`;
  });

  // 6. Phone numbers (+55 11 98765-4321, +5511987654321, etc.)
  result = result.replace(/(?<!\w)(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,3}\)?[\s-]?)?\d{4,5}[\s-]?\d{4}(?!\w)/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      return match;
    }

    const hasPlus = match.trimStart().startsWith('+');
    const last4 = digits.slice(-4);
    const country = hasPlus && digits.length >= 12 ? `+${digits.slice(0, 2)}` : hasPlus ? '+' : '';
    return `${country}******${last4}`;
  });

  return result;
}

export function sanitizeError(err: unknown): string {
  if (err instanceof Error) {
    return sanitizeLog(`${err.name}: ${err.message}`);
  }
  return sanitizeLog(String(err));
}
