// web/src/hooks/useDecryptedHistory.ts
import { useState, useEffect, useCallback } from 'react';
import { fetchMessages, fetchKeysBundle } from '../api';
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

// В ChatView.tsx замени useDecryptedHistory на этот хук:

export function useDecryptedHistory(chatId: string | null) {
    const [messages, setMessages] = useState<DecryptedHistoryMessage[]>([]);
    const [loading, setLoading] = useState(false);
    const { crypto, socket } = useSocket();

    const load = useCallback(async () => {
        if (!chatId || !crypto) return;
        setLoading(true);

        try {
            const raw = await fetchMessages(chatId);
            const myId = localStorage.getItem('user_id') || '';
            const senderKeysCache = new Map<string, Uint8Array>();

            const decrypted = await Promise.all(
                raw.map(async (m) => {
                    const isMine = m.senderId === myId;
                    const entry = extractPayloadForDevice(m.payload, crypto.getDeviceId());

                    if (!entry) {
                        return {
                            id: m.id,
                            senderId: m.senderId,
                            text: '[нет данных]',
                            timestamp: m.timestamp,
                            delivered: m.delivered,
                            isMine,
                        };
                    }

                    // Свои сообщения — показываем plaintext
                    if (isMine) {
                        return {
                            id: m.id,
                            senderId: m.senderId,
                            text: m.payload?.plaintext || entry.plaintext || '[своё сообщение]',
                            timestamp: m.timestamp,
                            delivered: m.delivered,
                            isMine,
                        };
                    }

                    // Входящие — проверяем plaintext
                    if (entry.plaintext) {
                        return {
                            id: m.id,
                            senderId: m.senderId,
                            text: entry.plaintext,
                            timestamp: m.timestamp,
                            delivered: m.delivered,
                            isMine,
                        };
                    }

                    // Проверяем формат {"text":"..."}
                    if (m.payload?.data?.text) {
                        return {
                            id: m.id,
                            senderId: m.senderId,
                            text: m.payload.data.text,
                            timestamp: m.timestamp,
                            delivered: m.delivered,
                            isMine,
                        };
                    }

                    // Расшифровка
                    try {
                        let senderPubKey = senderKeysCache.get(m.senderId);
                        if (!senderPubKey) {
                            const bundle = await fetchKeysBundle(m.senderId);
                            const theirDevice = bundle.devices.find(
                                (d) => d.deviceId === entry.fromDeviceId
                            ) || bundle.devices[0];
                            senderPubKey = fromBase64(theirDevice.identityKey);
                            senderKeysCache.set(m.senderId, senderPubKey);
                        }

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
        } catch (err) {
            console.error('Failed to load messages:', err);
        } finally {
            setLoading(false);
        }
    }, [chatId, crypto]);

    useEffect(() => {
        load();
    }, [load]);

    // Подписка на новые сообщения — добавляем в конец, а не перезагружаем всё
    useEffect(() => {
        if (!socket || !chatId) return;

        const handleNewMessage = async (data: any) => {
            // Проверяем, что сообщение для текущего чата
            const isForThisChat = data.from === chatId || data.to === chatId;
            if (!isForThisChat) return;

            // Проверяем, нет ли уже этого сообщения в списке
            const exists = messages.some((m) => m.id === data.messageId);
            if (exists) return;

            // Пытаемся расшифровать и добавить в конец
            const myId = localStorage.getItem('user_id') || '';
            const isMine = data.from === myId;

            let text = '[новое сообщение]';

            // Проверяем plaintext
            if (data.plaintext) {
                text = data.plaintext;
            } else if (data.payload?.data?.text) {
                text = data.payload.data.text;
            } else if (data.payload?.text) {
                text = data.payload.text;
            }

            const newMsg: DecryptedHistoryMessage = {
                id: data.messageId,
                senderId: data.from,
                text,
                timestamp: data.timestamp || Date.now(),
                delivered: true,
                isMine,
            };

            setMessages((prev) => [...prev, newMsg]);
        };

        socket.on('private_message', handleNewMessage);
        return () => {
            socket.off('private_message', handleNewMessage);
        };
    }, [socket, chatId, messages]);

    return { messages, loading };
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