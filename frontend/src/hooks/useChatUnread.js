import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

export const CHATS_READ_EVENT = 'rentmate:chats-read';

// Total unread chat messages for the navbar badge, kept fresh via sockets.
export default function useChatUnread() {
  const { user } = useAuth();
  const socket = useSocket();
  const [count, setCount] = useState(0);
  const timerRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setCount(0);
      return;
    }
    try {
      const { data } = await api.get('/chats/unread-count');
      setCount(data.unreadCount || 0);
    } catch {
      // badge is best-effort
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    window.addEventListener(CHATS_READ_EVENT, refresh);
    return () => window.removeEventListener(CHATS_READ_EVENT, refresh);
  }, [refresh]);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const handleMessage = ({ message }) => {
      if ((message?.sender?._id || message?.sender) === user._id) return;
      // Small delay lets an open chat window mark the thread read first.
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(refresh, 600);
    };
    socket.on('new_message', handleMessage);
    socket.on('connect', refresh);
    return () => {
      clearTimeout(timerRef.current);
      socket.off('new_message', handleMessage);
      socket.off('connect', refresh);
    };
  }, [socket, user, refresh]);

  return count;
}
