declare module 'libsignal-protocol' {
  export class SignalProtocolAddress {
    constructor(name: string, deviceId: number);
    toString(): string;
  }

  export class SignalProtocolStore {
    put(key: string, value: any): void;
    get(key: string, defaultValue?: any): any;
    remove(key: string): void;
  }

  export class SessionBuilder {
    constructor(store: SignalProtocolStore, remoteAddress: SignalProtocolAddress);
    processPreKey(bundle: any): Promise<void>;
  }

  export class SessionCipher {
    constructor(store: SignalProtocolStore, remoteAddress: SignalProtocolAddress);
    encrypt(plaintext: ArrayBuffer | Uint8Array): Promise<{ type: number; body: ArrayBuffer | Uint8Array }>;
    decryptPreKeyWhisperMessage(ciphertext: ArrayBuffer | Uint8Array, encoding: string): Promise<ArrayBuffer>;
    decryptWhisperMessage(ciphertext: ArrayBuffer | Uint8Array, encoding: string): Promise<ArrayBuffer>;
  }

  export const KeyHelper: {
    generateIdentityKeyPair(): Promise<{ pubKey: ArrayBuffer | Uint8Array; privKey: ArrayBuffer | Uint8Array }>;
    generateRegistrationId(): number;
    generateSignedPreKey(identityKeyPair: any, signedPreKeyId: number): Promise<{ keyPair: { pubKey: ArrayBuffer | Uint8Array; privKey: ArrayBuffer | Uint8Array }; signature: ArrayBuffer | Uint8Array }>;
    generatePreKey(keyId: number): Promise<{ keyId: number; keyPair: { pubKey: ArrayBuffer | Uint8Array; privKey: ArrayBuffer | Uint8Array } }>;
  };

  export const Direction: any;
  export const IdentityChange: any;
}
