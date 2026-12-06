import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env';

// AES-256-GCM: encrypts AND authenticates. If anyone edits the stored value (or
// the key is wrong) decryption throws instead of returning garbage.
const KEY = Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'hex'); // 32 bytes
const VERSION = 'v1'; // lets us change the format or rotate keys later
const IV_BYTES = 12; // the recommended nonce size for GCM

// Stored format: v1:<iv>:<authTag>:<ciphertext>   (each part base64)
export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_BYTES); // a fresh random IV for every value; never reuse with one key
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(':');
}

export function decrypt(stored: string): string {
  const [version, ivB64, tagB64, dataB64] = stored.split(':');
  if (version !== VERSION || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Unsupported encrypted value format');
  }
  const decipher = createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return plaintext.toString('utf8');
}
