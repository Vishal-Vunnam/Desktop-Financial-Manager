import crypto from 'crypto';

import { env } from '../config/env';
import { EncryptionError } from './errors';

const ALGORITHM = 'aes-256-gcm';
const KEY = Buffer.from(env.ENCRYPTION_KEY, 'hex');

if (KEY.length !== 32) {
  throw new Error('ENCRYPTION_KEY must decode to exactly 32 bytes');
}

export interface EncryptedPayload {
  encrypted: string;
  iv: string;
  tag: string;
}

export function encrypt(plaintext: string): EncryptedPayload {
  try {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      encrypted: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
    };
  } catch (error) {
    throw new EncryptionError(
      `Failed to encrypt Plaid access token: ${(error as Error).message}`,
      'ENCRYPTION_FAILED',
      500,
    );
  }
}

export function decrypt(encrypted: string, iv: string, tag: string): string {
  try {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      KEY,
      Buffer.from(iv, 'base64'),
    );

    decipher.setAuthTag(Buffer.from(tag, 'base64'));

    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64')),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  } catch (error) {
    throw new EncryptionError(
      `Failed to decrypt Plaid access token: ${(error as Error).message}`,
      'DECRYPTION_FAILED',
      500,
    );
  }
}
