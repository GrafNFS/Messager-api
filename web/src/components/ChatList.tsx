// web/src/components/ChatList.tsx
import { useState, useEffect } from 'react';
import { MessageSquare, Search, Plus } from 'lucide-react';
import { fetchChats, fetchMessages, fetchUserInfo, type User } from '../api';
import { useSocket } from '../context/SocketContext';

interface ChatListProps {
  onChatSelect: (chatId: string) => void;
  selectedChatId: string | null;
}

interface ChatPreview {
  chatId: string;
  displayName: string;
  lastMessage: string;
  lastMessageTime: number;
  unreadCount: number;
  avatarUrl?: string;
}

// Кэш имён пользователей (чтобы не дёргать API на каждый рендер)
const userInfoCache = new Map<string, User>();

export default function ChatList({ onChatSelect, selectedChatId }: ChatListProps) {
  const [chats, setChats] = useState<ChatPreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const { messages, onlineUsers } = useSocket();
  const myId = localStorage.getItem('user_id') || '';

  useEffect(() => {
    loadChats();
  }, []);

  // Обновляем при получении новых live-сообщений
  useEffect(() => {
    if (messages.length > 0) {
      loadChats();
    }
  }, [messages.length]);

  const loadChats = async () => {
    try {
      const chatIds = await fetchChats();
      const previews = await Promise.all(
        chatIds.map(async (chatId) => {
          // Имя собеседника
          let userInfo: User | undefined = userInfoCache.get(chatId);
          if (!userInfo) {
            try {
              userInfo = await fetchUserInfo(chatId);
              userInfoCache.set(chatId, userInfo);
            } catch {
              userInfo = undefined;
            }
          }

          // История для превью
          let lastMsg = '';
          let lastTime = 0;
          let unread = 0;

          try {
            const history = await fetchMessages(chatId);
            const incoming = history.filter((m) => m.senderId !== myId);
            const lastAny = history[history.length - 1];

            if (lastAny) {
              lastTime = lastAny.timestamp;
              lastMsg = lastAny.payload?.data?.text || '💬 Сообщение';
            }

            // Непрочитанные = входящие без deliveredAt (или просто все входящие для MVP)
            // TODO: добавить поле isRead в БД сервера
            unread = incoming.filter((m) => !m.delivered).length;
          } catch (e) {
            console.warn('Failed to load history for', chatId, e);
          }

          const displayName =
            userInfo?.displayName || userInfo?.username || chatId.slice(0, 8);

          return {
            chatId,
            displayName,
            lastMessage: lastMsg,
            lastMessageTime: lastTime,
            unreadCount: unread,
            avatarUrl: userInfo?.avatarUrl,
          };
        })
      );

      previews.sort((a, b) => b.lastMessageTime - a.lastMessageTime);
      setChats(previews);
    } catch (err) {
      console.error('Failed to load chats:', err);
    }
  };

  const filteredChats = chats.filter((chat) =>
    chat.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    chat.chatId.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatTime = (timestamp?: number) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    if (diff < 60000) return 'только что';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} мин`;
    if (date.toDateString() === now.toDateString())
      return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full relative">
      {/* Поиск */}
      <div className="p-3 border-b border-gray-200">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Поиск чатов..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Список чатов */}
      <div className="flex-1 overflow-y-auto">
        {filteredChats.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <MessageSquare size={48} className="mb-2 opacity-40" />
            <p className="text-sm">Нет чатов</p>
            <p className="text-xs mt-1">Начни общение с друзьями!</p>
          </div>
        ) : (
          filteredChats.map((chat) => {
            const isOnline = onlineUsers.has(chat.chatId);
            const isSelected = selectedChatId === chat.chatId;

            return (
              <div
                key={chat.chatId}
                onClick={() => onChatSelect(chat.chatId)}
                className={`flex items-center p-3 cursor-pointer transition-colors ${
                  isSelected ? 'bg-blue-50' : 'hover:bg-gray-50'
                }`}
              >
                <div className="relative flex-shrink-0">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white font-bold text-lg">
                    {chat.displayName.charAt(0).toUpperCase()}
                  </div>
                  {isOnline && (
                    <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-white"></div>
                  )}
                </div>

                <div className="flex-1 ml-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-gray-900 truncate">
                      {chat.displayName}
                    </p>
                    <span className="text-xs text-gray-500 flex-shrink-0 ml-2">
                      {formatTime(chat.lastMessageTime)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <p className="text-sm text-gray-600 truncate">
                      {chat.lastMessage || 'Нет сообщений'}
                    </p>
                    {chat.unreadCount > 0 && (
                      <span className="ml-2 px-2 py-0.5 bg-blue-500 text-white text-xs rounded-full flex-shrink-0">
                        {chat.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* FAB */}
      <button className="absolute bottom-4 right-4 w-14 h-14 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-105">
        <Plus size={24} />
      </button>
    </div>
  );
}