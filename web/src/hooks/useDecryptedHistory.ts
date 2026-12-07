// web/src/hooks/useDecryptedHistory.ts
import { useState, useEffect, useCallback } from 'react';
import { fetchMessages, fetchKeysBundle} from '../api';
import { useSocket } from '../context/SocketContext';
import { fromBase64 } from '../crypto/db';

export interface DecryptedHistoryMessage {
  id: string;
  senderId: string;
  text: string;
  timestamp: number;
  delivered: boolean;
  isMine: boolean;
}

export function useDecryptedHistory(chatId: string | null) {
  const [messages, setMessages] = useState<DecryptedHistoryMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { crypto } = useSocket();

  const load = useCallback(async () => {
    if (!chatId || !crypto) return;
    setLoading(true);
    setError(null);

    try {
      const raw = await fetchMessages(chatId);
      const myId = localStorage.getItem('user_id') || '';

      // Кэшируем identity keys отправителей, чтобы не дёргать API на каждое сообщение
      const senderKeysCache = new Map<string, Uint8Array>();

      const decrypted = await Promise.all(
        raw.map(async (m) => {
          const isMine = m.senderId === myId;

          // Достаём entry для НАШЕГО устройства из payloads
          const entry = extractPayloadForDevice(m.payload, crypto.getDeviceId());
          if (!entry) {
            return {
              id: m.id,
              senderId: m.senderId,
              text: '[нет данных для этого устройства]',
              timestamp: m.timestamp,
              delivered: m.delivered,
              isMine,
            };
          }

          // Для своих сообщений не расшифровываем (мы их уже знаем)
          if (isMine) {
            return {
              id: m.id,
              senderId: m.senderId,
              text: entry.plaintext || '[своё сообщение]',
              timestamp: m.timestamp,
              delivered: m.delivered,
              isMine,
            };
          }

          // Получаем identity key отправителя (кэшируем)
          let senderPubKey = senderKeysCache.get(m.senderId);
          if (!senderPubKey) {
            try {
              const bundle = await fetchKeysBundle(m.senderId);
              const theirDevice = bundle.devices.find(
                (d) => d.deviceId === entry.fromDeviceId
              ) || bundle.devices[0];
              senderPubKey = fromBase64(theirDevice.identityKey);
              senderKeysCache.set(m.senderId, senderPubKey);
            } catch (e) {
              return {
                id: m.id,
                senderId: m.senderId,
                text: '[ключ отправителя недоступен]',
                timestamp: m.timestamp,
                delivered: m.delivered,
                isMine,
              };
            }
          }

          try {
            const sharedSecret = crypto.computeSharedSecretForReceiving(1, senderPubKey!);
            const text = crypto.decrypt(sharedSecret, entry.data);
            return {
              id: m.id,
              senderId: m.senderId,
              text,
              timestamp: m.timestamp,
              delivered: m.delivered,
              isMine,
            };
          } catch (e) {
            return {
              id: m.id,
              senderId: m.senderId,
              text: '[ошибка расшифровки]',
              timestamp: m.timestamp,
              delivered: m.delivered,
              isMine,
            };
          }
        })
      );

      setMessages(decrypted);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [chatId, crypto]);

  useEffect(() => {
    load();
  }, [load]);

  return { messages, loading, error, reload: load };
}

// Извлекает payload для нашего устройства из структуры сервера
function extractPayloadForDevice(
  payload: any,
  myDeviceId: string
): { data: string; fromDeviceId: string; plaintext?: string } | null {
  console.log('🔍 extractPayloadForDevice:', {
    myDeviceId,
    payloadKeys: Object.keys(payload || {}),
    payload: JSON.stringify(payload, null, 2),
  });

  // Формат 1: { fromDeviceId, payloads: [{deviceId, type, data}] }
  if (payload?.payloads && Array.isArray(payload.payloads)) {
    console.log('📦 Found payloads array:', payload.payloads.length, 'items');

    const myDeviceHash = hashDeviceId(myDeviceId);

    const entry = payload.payloads.find((p: any) => {
      const pDevId = String(p.deviceId);
      console.log('🔎 Comparing:', {
        pDevId,
        myDeviceId,
        myDeviceHash,
        match: pDevId === myDeviceId || pDevId === myDeviceHash || p.deviceId === myDeviceId,
      });
      return (
        pDevId === myDeviceId ||
        pDevId === myDeviceHash ||
        p.deviceId === myDeviceId
      );
    });

    if (entry) {
      console.log('✅ Found matching payload for device:', entry);
      return {
        data: entry.data,
        fromDeviceId: String(payload.fromDeviceId || '1'),
      };
    }

    // Fallback: берём первый payload
    if (payload.payloads.length > 0) {
      console.log('⚠️ No matching device, using first payload');
      return {
        data: payload.payloads[0].data,
        fromDeviceId: String(payload.fromDeviceId || '1'),
      };
    }
    return null;
  }

  // Формат 2: { type, data } — легаси
  if (payload?.data && typeof payload.data === 'string') {
    console.log('📦 Legacy format detected');
    return { data: payload.data, fromDeviceId: '1' };
  }

  // Формат 3: plaintext
  if (payload?.data?.text) {
    console.log('📦 Plaintext detected');
    return { data: '', fromDeviceId: '1', plaintext: payload.data.text };
  }

  console.log('❌ Unknown payload format');
  return null;
}

// Хеш deviceId в число (для сравнения с серверным форматом)
function hashDeviceId(deviceId: string): string {
  let hash = 0;
  for (let i = 0; i < deviceId.length; i++) {
    hash = (hash * 31 + deviceId.charCodeAt(i)) & 0x7fffffff;
  }
  return String((hash % 16383) + 1);
}