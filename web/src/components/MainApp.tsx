import { useState } from 'react';
import { MessageSquare, Users, User, LogOut, Wifi, WifiOff } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import ChatList from './ChatList';
import ChatView from './ChatView';

interface MainAppProps {
  userId: string;
  username: string;
  onLogout: () => void;
}

export default function MainApp({ username, onLogout }: MainAppProps) {
  const [activeTab, setActiveTab] = useState<'chats' | 'contacts' | 'profile'>('chats');
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const { isConnected } = useSocket();

  const handleChatSelect = (chatId: string) => {
    setSelectedChatId(chatId);
  };

  const handleBack = () => {
    setSelectedChatId(null);
  };

  return (
    <div className="flex h-screen bg-gray-100">
      {/* === ЛЕВАЯ ПАНЕЛЬ === */}
      <div className={`
        w-full md:w-80 lg:w-96 bg-white border-r border-gray-200 flex flex-col
        ${selectedChatId ? 'hidden md:flex' : 'flex'}
      `}>
        {/* Хедер */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-blue-500">IG Messenger</h1>
            {isConnected ? (
              <Wifi size={16} className="text-green-500" />
            ) : (
              <WifiOff size={16} className="text-red-500" />
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600">{username}</span>
            <button
              onClick={onLogout}
              className="text-gray-500 hover:text-red-500 transition-colors"
              title="Выйти"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>

        {/* Контент в зависимости от вкладки */}
        <div className="flex-1 overflow-hidden relative">
          {activeTab === 'chats' && (
            <ChatList
              onChatSelect={handleChatSelect}
              selectedChatId={selectedChatId}
            />
          )}

          {activeTab === 'contacts' && (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              <Users size={48} className="mb-2 opacity-50" />
              <p className="font-medium">Контакты</p>
              <p className="text-sm mt-2">Скоро будет доступно</p>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              <User size={48} className="mb-2 opacity-50" />
              <p className="font-medium">Профиль</p>
              <p className="text-sm mt-2">Скоро будет доступно</p>
            </div>
          )}
        </div>

        {/* Нижняя навигация (мобильная) */}
        <div className="md:hidden border-t border-gray-200 flex justify-around py-2 bg-white">
          <NavIcon icon={MessageSquare} label="Чаты" active={activeTab === 'chats'} onClick={() => setActiveTab('chats')} />
          <NavIcon icon={Users} label="Контакты" active={activeTab === 'contacts'} onClick={() => setActiveTab('contacts')} />
          <NavIcon icon={User} label="Профиль" active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} />
        </div>
      </div>

      {/* === ПРАВАЯ ПАНЕЛЬ (Окно переписки) === */}
      <div className={`
        flex-1 bg-gray-50 flex flex-col
        ${!selectedChatId ? 'hidden md:flex' : 'flex'}
      `}>
        {selectedChatId ? (
          <ChatView chatId={selectedChatId} onBack={handleBack} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            <div className="text-center">
              <MessageSquare size={64} className="mx-auto mb-4 opacity-30" />
              <p className="text-lg font-medium">Выберите чат</p>
              <p className="text-sm mt-2">для начала общения</p>
              <div className="mt-4 text-xs text-gray-500">
                {isConnected ? '✅ Подключено к серверу' : '⏳ Подключение...'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NavIcon({ icon: Icon, label, active, onClick }: any) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center p-2 rounded-lg transition-colors ${
        active ? 'text-blue-500' : 'text-gray-500 hover:text-blue-500'
      }`}
    >
      <Icon size={24} />
      <span className="text-xs mt-1">{label}</span>
    </button>
  );
}