import crypto from 'node:crypto';

export interface EncryptedEnvelope {
  format: 'vela-encrypted';
  version: 1;
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

export class BackupError extends Error {
  code: 'INVALID_PASSWORD' | 'INVALID_FILE';
  constructor(code: 'INVALID_PASSWORD' | 'INVALID_FILE', message: string) {
    super(message);
    this.name = 'BackupError';
    this.code = code;
  }
}

const SCRYPT_OPTIONS: crypto.ScryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function encryptBackup(payload: unknown, password: string): EncryptedEnvelope {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32, SCRYPT_OPTIONS);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'vela-encrypted', version: 1, algorithm: 'aes-256-gcm', kdf: 'scrypt',
    salt: salt.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64'), data: data.toString('base64')
  };
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<EncryptedEnvelope>;
  return item.format === 'vela-encrypted' && typeof item.salt === 'string' && typeof item.iv === 'string' && typeof item.tag === 'string' && typeof item.data === 'string';
}

export function decryptBackup(envelope: EncryptedEnvelope, password: string): unknown {
  try {
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const data = Buffer.from(envelope.data, 'base64');
    const key = crypto.scryptSync(password, salt, 32, SCRYPT_OPTIONS);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext) as unknown;
  } catch {
    throw new BackupError('INVALID_PASSWORD', '备份密码不正确，或文件已损坏');
  }
}
