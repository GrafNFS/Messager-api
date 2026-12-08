import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getOrCreateDeviceId } from '../utils/deviceId';
import { WebCryptoManager, type DeviceKeysBundle } from '../crypto/WebCryptoManager';

export interface DecryptedMessage {
  from: string;
  to: string;
  fromDeviceId: string;
  text: string;
  messageId: string;
  timestamp: number;
  isOffline: boolean;
}

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  onlineUsers: Set<string>;
  crypto: WebCryptoManager | null;
  messages: DecryptedMessage[];
  joinRoom: () => void;
  sendMessage: (to: string, text: string) => Promise<boolean>;
}

const SocketContext = createContext<SocketContextType | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [crypto, setCrypto] = useState<WebCryptoManager | null>(null);
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);

  const userId = localStorage.getItem('user_id') || '';

  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (!token || !userId) return;

    const deviceId = getOrCreateDeviceId();
    const manager = new WebCryptoManager(userId);

    manager.initialize().then(async (bundle) => {
      console.log('✅ Crypto initialized, deviceId:', deviceId);

      // Загружаем ключи на сервер
      const resp = await fetch('/api/keys/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deviceId: bundle.deviceId,
          identityKey: bundle.identityKey,
          preKey: bundle.preKey,
          preKeyId: bundle.preKeyId,
        }),
      });

      if (!resp.ok) {
        console.error('❌ Failed to upload keys:', await resp.text());
      } else {
        console.log('✅ Keys uploaded');
      }
    }).catch(err => console.error('❌ Crypto init failed:', err));

    setCrypto(manager);

    const newSocket = io('/', {
      transports: ['websocket', 'polling'],
      auth: { token, deviceId },
    });

    newSocket.on('connect', () => {
      setIsConnected(true);
      console.log('🔌 Connected, deviceId:', deviceId);
    });
    newSocket.on('disconnect', () => setIsConnected(false));
    newSocket.on('connect_error', (err) => {
      console.error('Socket error:', err.message);
      if (err.message === 'unauthorized') {
        localStorage.removeItem('auth_token');
        window.location.reload();
      }
    });

    newSocket.on('user_status', (d: { userId: string; isOnline: boolean }) => {
      setOnlineUsers(prev => {
        const next = new Set(prev);
        d.isOnline ? next.add(d.userId) : next.delete(d.userId);
        return next;
      });
    });

    newSocket.on('private_message', async (data: any) => {
      try {
        // Получаем identity key отправителя с сервера
        if (!crypto) return;
        const token = localStorage.getItem('auth_token');
        const resp = await fetch(`/api/keys/${data.from}/identity`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const { identityKey } = await resp.json();
        
        // Вычисляем shared secret (наш preKey private + их identity public)
        const sharedSecret = crypto.computeSharedSecretForReceiving(1, identityKey);
        const text = crypto.decrypt(sharedSecret, data.payload.data);

        let displayText = text;
        try {
          const parsed = JSON.parse(text);
          displayText = parsed.text || text;
        } catch (e) {
          // Не JSON, оставляем как есть
        }
        
        setMessages(prev => [...prev, {
          from: data.from,
          fromDeviceId: crypto.deviceIdToInt(data.fromDeviceId).toString(),
          to: userId,
          text: displayText,
          messageId: data.messageId,
          timestamp: data.timestamp,
          isOffline: !!data.isOffline,
        }]);
      } catch (e) {
        console.error('❌ Decrypt failed:', e);
      }
    });

    setSocket(newSocket);
    return () => { newSocket.close(); };
  }, [userId]);

  const joinRoom = useCallback(() => {
    socket?.emit('join_room');
  }, [socket]);

  const sendMessage = useCallback(async (to: string, text: string) => {
  if (!crypto || !socket?.connected) return false;
  try {
    const token = localStorage.getItem('auth_token');
    
    const resp = await fetch(`/api/keys/${to}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const { devices } = await resp.json();

    const payloads = await Promise.all(devices.map(async (d: DeviceKeysBundle) => {
      const sharedSecret = crypto.computeSharedSecretForSending(d.preKey);
      const messageContent = { text, replyToMessageId: null, replyToSenderName: null, replyToContent: null };
      const encrypted = crypto.encrypt(sharedSecret, JSON.stringify(messageContent));
      return {
        deviceId: crypto.deviceIdToInt(d.deviceId),
        type: 1,
        data: encrypted,
      };
    }));

    const messageId = globalThis.crypto.randomUUID();
    socket.emit('private_message', { to, messageId, typeMsg: 'text', payloads });
    
    // ✅ Локально добавляем своё сообщение для мгновенного отображения
    setMessages((prev) => [
      ...prev,
      {
        from: userId,
        to,
        fromDeviceId: crypto.getDeviceId(),
        text, // ✅ Текст известен локально
        messageId,
        timestamp: Date.now(),
        isOffline: false,
      },
    ]);
    
    return true;
  } catch (e) {
    console.error('Send failed:', e);
    return false;
  }
}, [crypto, socket, userId]);

  return (
    <SocketContext.Provider value={{
      socket, isConnected, onlineUsers, crypto, messages, joinRoom, sendMessage,
    }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}