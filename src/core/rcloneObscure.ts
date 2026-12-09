import crypto from 'node:crypto';

/**
 * AES-256-CTR + base64url (no padding) obscure utility 100% compatible with
 * `rclone obscure` (fs/config/obscure/obscure.go) and TeleDisco.Core/Mount/RcloneObscure.cs.
 */
const RCLONE_CRYPT_KEY = Buffer.from([
  0x9c, 0x93, 0x5b, 0x48, 0x73, 0x0a, 0x55, 0x4d,
  0x6b, 0xfd, 0x7c, 0x63, 0xc8, 0x86, 0xa9, 0x2b,
  0xd3, 0x90, 0x19, 0x8e, 0xb8, 0x12, 0x8a, 0xfb,
  0xf4, 0xde, 0x16, 0x2b, 0x8b, 0x95, 0xf6, 0x38,
]);

const BLOCK_SIZE = 16;

function toBase64UrlNoPadding(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64UrlNoPadding(input: string): Buffer {
  let b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const mod = b64.length % 4;
  if (mod === 2) b64 += '==';
  else if (mod === 3) b64 += '=';
  else if (mod === 1) throw new Error('Comprimento Base64URL inválido.');
  return Buffer.from(b64, 'base64');
}

export function obscureRclonePassword(plainText: string): string {
  if (plainText === null || plainText === undefined) {
    throw new Error('plainText não pode ser nulo.');
  }
  const iv = crypto.randomBytes(BLOCK_SIZE);
  const cipher = crypto.createCipheriv('aes-256-ctr', RCLONE_CRYPT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plainText, 'utf8')), cipher.final()]);
  return toBase64UrlNoPadding(Buffer.concat([iv, encrypted]));
}

export function revealRclonePassword(obscuredText: string): string {
  if (!obscuredText || !obscuredText.trim()) {
    throw new Error('Texto obscurecido não pode ser vazio.');
  }
  const raw = fromBase64UrlNoPadding(obscuredText.trim());
  if (raw.length < BLOCK_SIZE) {
    throw new Error('Payload obscurecido inválido (menor que o tamanho do IV).');
  }
  const iv = raw.subarray(0, BLOCK_SIZE);
  const ciphertext = raw.subarray(BLOCK_SIZE);
  const decipher = crypto.createDecipheriv('aes-256-ctr', RCLONE_CRYPT_KEY, iv);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString('utf8');
}
