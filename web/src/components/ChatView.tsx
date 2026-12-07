// web/src/components/ChatView.tsx
import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Send, Smile, Paperclip } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { useDecryptedHistory } from '../hooks/useDecryptedHistory';
import { fetchUserInfo, type User } from '../api';

interface ChatViewProps {
  chatId: string;
  onBack: () => void;
}

export default function ChatView({ chatId, onBack }: ChatViewProps) {
  const [inputText, setInputText] = useState('');
  const [peerInfo, setPeerInfo] = useState<User | null>(null);
  const { sendMessage, isConnected, onlineUsers } = useSocket();
  const { messages, loading } = useDecryptedHistory(chatId);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isOnline = onlineUsers.has(chatId);

  // Загружаем имя собеседника
  useEffect(() => {
    fetchUserInfo(chatId)
      .then(setPeerInfo)
      .catch(() => setPeerInfo(null));
  }, [chatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!inputText.trim() || !isConnected) return;
    const text = inputText.trim();
    setInputText('');

    const ok = await sendMessage(chatId, text);
    if (ok) {
      // Оптимистично добавляем в UI (потом перезагрузим историю)
      // Здесь можно обновить локальный state, но проще перезагрузить
    }
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) return 'Сегодня';
    if (date.toDateString() === yesterday.toDateString()) return 'Вчера';
    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long' });
  };

  const displayName = peerInfo?.displayName || peerInfo?.username || chatId.slice(0, 8);

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Хедер */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center">
        <button
          onClick={onBack}
          className="md:hidden mr-3 text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={24} />
        </button>

        <div className="relative">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white font-bold">
            {displayName.charAt(0).toUpperCase()}
          </div>
          {isOnline && (
            <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white"></div>
          )}
        </div>

        <div className="ml-3 flex-1">
          <p className="font-medium text-gray-900">{displayName}</p>
          <p className="text-xs text-gray-500">
            {isOnline ? '🟢 В сети' : '⚫ Не в сети'}
          </p>
        </div>
      </div>

      {/* Сообщения */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading && (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500"></div>
          </div>
        )}

        {!loading && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <p className="text-sm">Нет сообщений</p>
            <p className="text-xs mt-1">Напишите первое сообщение!</p>
          </div>
        )}

        {!loading &&
          messages.map((msg, idx) => {
            const showDate =
              idx === 0 ||
              new Date(msg.timestamp).toDateString() !==
                new Date(messages[idx - 1].timestamp).toDateString();

            return (
              <div key={msg.id}>
                {showDate && (
                  <div className="flex justify-center my-4">
                    <span className="px-3 py-1 bg-gray-200 text-gray-600 text-xs rounded-full">
                      {formatDate(msg.timestamp)}
                    </span>
                  </div>
                )}
                <div className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[70%] px-4 py-2 rounded-2xl ${
                      msg.isMine
                        ? 'bg-blue-500 text-white rounded-br-sm'
                        : 'bg-white text-gray-900 rounded-bl-sm shadow-sm'
                    }`}
                  >
                    <p className="text-sm break-words whitespace-pre-wrap">{msg.text}</p>
                    <p
                      className={`text-xs mt-1 flex items-center gap-1 ${
                        msg.isMine ? 'text-blue-100' : 'text-gray-500'
                      }`}
                    >
                      <span>{formatTime(msg.timestamp)}</span>
                      {msg.isMine && (
                        <span className="ml-1">
                          {msg.delivered ? '✓✓' : '✓'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        <div ref={messagesEndRef} />
      </div>

      {/* Поле ввода */}
      <div className="bg-white border-t border-gray-200 p-3">
        <div className="flex items-center gap-2">
          <button className="p-2 text-gray-500 hover:text-gray-700">
            <Paperclip size={20} />
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Сообщение..."
            disabled={!isConnected}
            className="flex-1 px-4 py-2 bg-gray-100 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button className="p-2 text-gray-500 hover:text-gray-700">
            <Smile size={20} />
          </button>

          <button
            onClick={handleSend}
            disabled={!isConnected || !inputText.trim()}
            className="p-2 bg-blue-500 text-white rounded-full hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}