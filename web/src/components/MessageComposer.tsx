import { useState } from 'react';
import { useSocket } from '../context/SocketContext';

interface Props {
  to: string;
}

export function MessageComposer({ to }: Props) {
  const [text, setText] = useState('');
  const { sendMessage, isConnected } = useSocket();

  const handleSend = async () => {
    if (!text.trim()) return;
    const ok = await sendMessage(to, text.trim());
    if (ok) setText('');
  };

  return (
    <div className="message-composer">
      <input
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && handleSend()}
        placeholder="Сообщение..."
        disabled={!isConnected}
      />
      <button onClick={handleSend} disabled={!isConnected || !text.trim()}>
        Отправить
      </button>
    </div>
  );
}
