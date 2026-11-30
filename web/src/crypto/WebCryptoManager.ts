// @ts-nocheck — libsignal-protocol-typescript имеет несовместимые типы, используем any
import { getDB, toBase64, fromBase64 } from './db';
import { getOrCreateDeviceId } from '../utils/deviceId';
import * as libsignal from '@privacyresearch/libsignal-protocol-typescript';

const DB_STORE = 'signal_protocol';

export interface DeviceKeysBundle {
  deviceId: string;
  identityKey: string;
  signedPreKeyId: number;
  signedPreKeyPublic: string;
  signedPreKeySig: string;
  registrationId: number;
  oneTimeKeys: Array<{ keyId: number; publicKey: string }>;
}

// Простая реализация хранилища
class SignalProtocolStore {
  private storage: Map<string, any> = new Map();

  constructor(initialData: Record<string, any> = {}) {
    for (const [k, v] of Object.entries(initialData)) {
      this.storage.set(k, v);
    }
  }

  async get(key: string, defaultValue?: any): Promise<any> {
    return this.storage.has(key) ? this.storage.get(key) : defaultValue;
  }

  async put(key: string, value: any): Promise<void> {
    this.storage.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.storage.delete(key);
  }

  async isTrustedIdentity(identifier: string, identityKey: any, direction: any): Promise<boolean> {
    return true;
  }

  async loadIdentityKey(identifier: string): Promise<any> {
    return this.storage.get(`identityKey:${identifier}`);
  }

  async saveIdentity(identifier: string, identityKey: any): Promise<void> {
    this.storage.set(`identityKey:${identifier}`, identityKey);
  }

  async loadPreKey(keyId: number): Promise<any> {
    return this.storage.get(`preKey:${keyId}`);
  }

  async storePreKey(keyId: number, keyPair: any): Promise<void> {
    this.storage.set(`preKey:${keyId}`, keyPair);
  }

  async removePreKey(keyId: number): Promise<void> {
    this.storage.delete(`preKey:${keyId}`);
  }

  async loadSignedPreKey(keyId: number): Promise<any> {
    return this.storage.get(`signedPreKey:${keyId}`);
  }

  async storeSignedPreKey(keyId: number, keyPair: any): Promise<void> {
    this.storage.set(`signedPreKey:${keyId}`, keyPair);
  }

  async loadSession(identifier: string): Promise<any> {
    return this.storage.get(`session:${identifier}`);
  }

  async storeSession(identifier: string, record: any): Promise<void> {
    this.storage.set(`session:${identifier}`, record);
  }

  async removeSession(identifier: string): Promise<void> {
    this.storage.delete(`session:${identifier}`);
  }

  async removeAllSessions(identifier: string): Promise<void> {
    for (const key of Array.from(this.storage.keys())) {
      if (key.startsWith(`session:${identifier}`)) {
        this.storage.delete(key);
      }
    }
  }

  getStorage(): Map<string, any> {
    return this.storage;
  }
}

export class WebCryptoManager {
  private myId: string;
  private deviceId: string;
  private identityKeyPair: any = null;
  private registrationId: number = 0;
  private store: SignalProtocolStore | null = null;

  constructor(myId: string) {
    this.myId = myId;
    this.deviceId = getOrCreateDeviceId();
  }

  async initialize(): Promise<DeviceKeysBundle> {
    const db = await getDB();
    const existing = await db.get(DB_STORE, `${this.myId}:${this.deviceId}`);

    if (existing) {
      this.identityKeyPair = existing.identityKeyPair;
      this.registrationId = existing.registrationId;
      this.store = new SignalProtocolStore(existing.storage || {});
      console.log('✅ Loaded Signal keys from IndexedDB');
      return existing.bundle;
    }

    // Генерация ключей
    this.identityKeyPair = await libsignal.KeyHelper.generateIdentityKeyPair();
    this.registrationId = libsignal.KeyHelper.generateRegistrationId();

    // Signed PreKey
    const signedPreKeyId = 1;
    const signedPreKey = await libsignal.KeyHelper.generateSignedPreKey(this.identityKeyPair, signedPreKeyId);

    // One-Time PreKeys
    const oneTimeKeys: Array<{ keyId: number; publicKey: string }> = [];
    const preKeys: Record<number, any> = {};
    for (let i = 1; i <= 30; i++) {
      const preKey = await libsignal.KeyHelper.generatePreKey(i);
      preKeys[i] = preKey;
      oneTimeKeys.push({
        keyId: i,
        publicKey: toBase64(new Uint8Array(preKey.keyPair.pubKey)),
      });
    }

    const bundle: DeviceKeysBundle = {
      deviceId: this.deviceId,
      identityKey: toBase64(new Uint8Array(this.identityKeyPair.pubKey)),
      signedPreKeyId,
      signedPreKeyPublic: toBase64(new Uint8Array(signedPreKey.keyPair.pubKey)),
      signedPreKeySig: toBase64(new Uint8Array(signedPreKey.signature)),
      registrationId: this.registrationId,
      oneTimeKeys,
    };

    await db.put(DB_STORE, {
      key: `${this.myId}:${this.deviceId}`,
      identityKeyPair: this.identityKeyPair,
      registrationId: this.registrationId,
      storage: {},
      preKeys,
      signedPreKeys: { [signedPreKeyId]: signedPreKey },
      bundle,
    });

    this.store = new SignalProtocolStore({});
    console.log('✅ Generated Signal keys');
    return bundle;
  }

  async encrypt(
    recipientUserId: string,
    recipientDeviceId: number,
    recipientBundle: DeviceKeysBundle,
    plaintext: string
  ): Promise<{ type: number; data: string }> {
    if (!this.store || !this.identityKeyPair) throw new Error('Not initialized');

    const address = new libsignal.SignalProtocolAddress(recipientUserId, recipientDeviceId);

    const sessionExists = await this.store.loadSession(address.toString());
    if (!sessionExists) {
      const builder = new libsignal.SessionBuilder(this.store, address);

      const preKeyBundle = {
        registrationId: recipientBundle.registrationId,
        deviceId: recipientDeviceId,
        preKey: recipientBundle.oneTimeKeys[0] ? {
          keyId: recipientBundle.oneTimeKeys[0].keyId,
          publicKey: fromBase64(recipientBundle.oneTimeKeys[0].publicKey),
        } : null,
        signedPreKey: {
          keyId: recipientBundle.signedPreKeyId,
          publicKey: fromBase64(recipientBundle.signedPreKeyPublic),
          signature: fromBase64(recipientBundle.signedPreKeySig),
        },
        identityKey: fromBase64(recipientBundle.identityKey),
      };

      await builder.processPreKey(preKeyBundle);
    }

    const cipher = new libsignal.SessionCipher(this.store, address);
    const ciphertext = await cipher.encrypt(new TextEncoder().encode(plaintext));

    await this.saveStore();

    return {
      type: ciphertext.type,
      data: toBase64(new Uint8Array(ciphertext.body)),
    };
  }

  async decrypt(
    senderUserId: string,
    senderDeviceId: number,
    type: number,
    data: string
  ): Promise<string> {
    if (!this.store) throw new Error('Not initialized');

    const address = new libsignal.SignalProtocolAddress(senderUserId, senderDeviceId);
    const cipher = new libsignal.SessionCipher(this.store, address);

    let plaintext: ArrayBuffer;
    if (type === 3) {
      plaintext = await cipher.decryptPreKeyWhisperMessage(fromBase64(data), 'binary');
    } else {
      plaintext = await cipher.decryptWhisperMessage(fromBase64(data), 'binary');
    }

    await this.saveStore();

    return new TextDecoder().decode(plaintext);
  }

  private async saveStore(): Promise<void> {
    if (!this.store) return;
    const db = await getDB();
    const existing = await db.get(DB_STORE, `${this.myId}:${this.deviceId}`);
    const storage: Record<string, any> = {};
    for (const [k, v] of this.store.getStorage()) {
      storage[k] = v;
    }
    await db.put(DB_STORE, { ...existing, storage });
  }

  deviceIdToInt(deviceId: string): number {
    const n = parseInt(deviceId, 10);
    if (!isNaN(n)) return n;
    let hash = 0;
    for (let i = 0; i < deviceId.length; i++) {
      hash = ((hash << 5) - hash + deviceId.charCodeAt(i)) | 0;
    }
    return (Math.abs(hash) % 16383) + 1;
  }

  getDeviceId(): string {
    return this.deviceId;
  }
}
