import { beforeAll, describe, expect, it } from 'vitest';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '3000';
  process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/financial_planner';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.PLAID_CLIENT_ID = 'plaid-client-id';
  process.env.PLAID_SECRET = 'plaid-secret';
  process.env.PLAID_ENV = 'sandbox';
  process.env.JWT_SECRET = '12345678901234567890123456789012';
  process.env.PI_DEVICE_API_KEY = 'abcdefghijklmnopqrstuvwxyz123456';
  process.env.PI_ORIGIN = 'http://raspberrypi.local:3000';
  process.env.ANTHROPIC_API_KEY = 'anthropic-api-key';
  process.env.ENCRYPTION_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('encryption utilities', () => {
  it('round-trips plaintext through AES-256-GCM', async () => {
    const { decrypt, encrypt } = await import('../src/utils/encryption');
    const plaintext = 'access-sandbox-123';
    const encrypted = encrypt(plaintext);

    expect(encrypted.encrypted).not.toBe(plaintext);
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.tag).toBeTruthy();
    expect(decrypt(encrypted.encrypted, encrypted.iv, encrypted.tag)).toBe(plaintext);
  });
});
