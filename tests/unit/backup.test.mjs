import test from 'node:test';
import assert from 'node:assert/strict';
import { BackupError, decryptBackup, encryptBackup, isEncryptedEnvelope } from '../.build/backup.mjs';

test('encrypts and decrypts backups with AES-256-GCM', () => {
  const payload = { format: 'vela-backup', version: 1, profiles: [{ id: 'a', name: '测试环境' }], proxies: [{ host: 'proxy.example.com', password: 'secret' }] };
  const envelope = encryptBackup(payload, 'correct horse battery staple');
  assert.equal(isEncryptedEnvelope(envelope), true);
  assert.equal(envelope.algorithm, 'aes-256-gcm');
  assert.equal(envelope.kdf, 'scrypt');
  assert.equal(JSON.stringify(envelope).includes('proxy.example.com'), false, 'plaintext must not appear in envelope');
  const decoded = decryptBackup(envelope, 'correct horse battery staple');
  assert.deepEqual(decoded, payload);
  const again = encryptBackup(payload, 'correct horse battery staple');
  assert.notEqual(again.iv, envelope.iv);
  assert.notEqual(again.data, envelope.data);
});

test('rejects wrong password and tampered ciphertext', () => {
  const envelope = encryptBackup({ hello: 'world' }, 'swordfish');
  assert.throws(() => decryptBackup(envelope, 'wrong'), (error) => error instanceof BackupError && error.code === 'INVALID_PASSWORD');
  const bytes = Buffer.from(envelope.data, 'base64');
  bytes[0] ^= 0xff;
  const tampered = { ...envelope, data: bytes.toString('base64') };
  assert.throws(() => decryptBackup(tampered, 'swordfish'), (error) => error instanceof BackupError && error.code === 'INVALID_PASSWORD');
});
