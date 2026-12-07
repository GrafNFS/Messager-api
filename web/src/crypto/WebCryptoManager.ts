import sodium from 'libsodium-wrappers';
import { getDB, toBase64, fromBase64 } from './db';
import { getOrCreateDeviceId } from '../utils/deviceId';

const DB_STORE = 'crypto_keys';

export interface DeviceKeysBundle {
  deviceId: string;
  identityKey: string;
  preKey: string;
  preKeyId: number;
}

export class WebCryptoManager {
  private myId: string;
  private deviceId: string;
  private identityKeyPair: any = null;
  private preKeys: Map<number, any> = new Map();

  constructor(myId: string) {
    this.myId = myId;
    this.deviceId = getOrCreateDeviceId();
  }

  async initialize(): Promise<DeviceKeysBundle> {
    await sodium.ready;
    const db = await getDB();
    const existing = await db.get(DB_STORE, `${this.myId}:${this.deviceId}`);

    if (existing) {
      this.identityKeyPair = existing.identityKeyPair;
      this.preKeys = new Map(existing.preKeys);
      console.log('✅ Loaded libsodium keys from IndexedDB');
      return existing.bundle;
    }

    // Генерация X25519 ключей
    this.identityKeyPair = sodium.crypto_box_keypair();
    const preKeyId = 1;
    const preKey = sodium.crypto_box_keypair();
    this.preKeys.set(preKeyId, preKey);

    const bundle: DeviceKeysBundle = {
      deviceId: this.deviceId,
      identityKey: toBase64(this.identityKeyPair.publicKey),
      preKey: toBase64(preKey.publicKey),
      preKeyId,
    };

    await db.put(DB_STORE, {
      key: `${this.myId}:${this.deviceId}`,
      identityKeyPair: this.identityKeyPair,
      preKeys: Array.from(this.preKeys.entries()),
      bundle,
    });

    console.log('✅ Generated libsodium keys');
    return bundle;
  }

  // Вычисление shared secret для отправки (мы: identity private, они: preKey public)
  computeSharedSecretForSending(theirPreKeyB64: string): Uint8Array {
    if (!this.identityKeyPair) throw new Error('Not initialized');
    const theirPreKey = fromBase64(theirPreKeyB64);
    return sodium.crypto_scalarmult(this.identityKeyPair.privateKey, theirPreKey);
  }

  // Вычисление shared secret для получения (мы: preKey private, они: identity public)
  computeSharedSecretForReceiving(myPreKeyId: number, theirIdentityKey: Uint8Array | string): Uint8Array {
  const myPreKey = this.preKeys.get(myPreKeyId);
  if (!myPreKey) throw new Error(`PreKey ${myPreKeyId} not found`);
  
  const theirKeyBytes = typeof theirIdentityKey === 'string' 
    ? fromBase64(theirIdentityKey) 
    : theirIdentityKey;
    
  return sodium.crypto_scalarmult(myPreKey.privateKey, theirKeyBytes);
}

  encrypt(sharedSecret: Uint8Array, plaintext: string): string {
    const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
    const ciphertext = sodium.crypto_secretbox_easy(plaintext, nonce, sharedSecret);
    // Формат: nonce || ciphertext (как в Android)
    return toBase64(new Uint8Array([...nonce, ...ciphertext]));
  }

  decrypt(sharedSecret: Uint8Array, encrypted: string): string {
    const combined = fromBase64(encrypted);
    const nonce = combined.slice(0, sodium.crypto_secretbox_NONCEBYTES);
    const ciphertext = combined.slice(sodium.crypto_secretbox_NONCEBYTES);
    const bytes = sodium.crypto_secretbox_open_easy(ciphertext, nonce, sharedSecret);
    return new TextDecoder().decode(bytes);
  }

  deviceIdToInt(deviceId: string): number {
    const n = parseInt(deviceId, 10);
    if (!isNaN(n)) return n;
    let hash = 0;
    for (let i = 0; i < deviceId.length; i++) {
      hash = (hash * 31 + deviceId.charCodeAt(i)) & 0x7FFFFFFF;
    }
    return (hash % 16383) + 1;
  }

  getDeviceId(): string { return this.deviceId; }
}