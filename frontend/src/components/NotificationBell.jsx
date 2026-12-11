import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import useDismiss from '../hooks/useDismiss';

const WORKSPACE_LINKS = ['/incoming-orders', '/my-rentals'];

export default function NotificationBell() {
  const { user } = useAuth();
  const socket = useSocket();
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, containerRef);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // keep whatever we had; the bell is non-critical
    }
  }, [user]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNewNotification = (notif) => {
      setNotifications((prev) => [notif, ...prev.filter((n) => n._id !== notif._id)].slice(0, 30));
      setUnreadCount((prev) => prev + 1);
    };
    socket.on('new_notification', handleNewNotification);
    // Catch up on anything missed while the socket was disconnected.
    socket.on('connect', loadNotifications);
    return () => {
      socket.off('new_notification', handleNewNotification);
      socket.off('connect', loadNotifications);
    };
  }, [socket, loadNotifications]);

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleClearRead = async () => {
    try {
      await api.delete('/notifications/read');
      setNotifications((prev) => prev.filter((n) => !n.isRead));
    } catch {
      // ignore
    }
  };

  const handleOpenNotification = async (notif) => {
    setOpen(false);
    if (!notif.isRead) {
      setNotifications((prev) => prev.map((n) => (n._id === notif._id ? { ...n, isRead: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      api.patch(`/notifications/${notif._id}/read`).catch(() => {});
    }

    if (notif.bookingId && WORKSPACE_LINKS.includes(notif.link)) {
      navigate(`${notif.link}?bookingId=${notif.bookingId}`);
    } else {
      navigate(notif.link || '/dashboard');
    }
  };

  if (!user) return null;

  const hasRead = notifications.some((n) => n.isRead);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary-container text-on-primary text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-20 sm:top-auto sm:mt-2 sm:w-96 bg-surface-container-lowest rounded-2xl shadow-[0_12px_24px_-4px_rgba(41,37,36,0.14)] border border-surface-container overflow-hidden z-50">
          <div className="px-4 py-3 border-b border-surface-container bg-surface-container-low flex items-center justify-between gap-3">
            <span className="text-label-md text-on-surface">Notifications</span>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-label-sm text-primary hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
              {hasRead && (
                <button
                  type="button"
                  onClick={handleClearRead}
                  className="inline-flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-error"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear read
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-surface-container">
            {notifications.length === 0 ? (
              <p className="p-6 text-center text-body-sm text-on-surface-variant">
                You're all caught up.
              </p>
            ) : (
              notifications.map((notif) => (
                <button
                  key={notif._id}
                  type="button"
                  onClick={() => handleOpenNotification(notif)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                    notif.isRead ? 'bg-surface-container-lowest' : 'bg-primary-fixed/25'
                  } hover:bg-surface-container-low`}
                >
                  <span
                    className={`w-2 h-2 rounded-full mt-2 shrink-0 ${
                      notif.isRead ? 'bg-transparent' : 'bg-primary-container'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-label-md text-on-surface truncate">{notif.title}</p>
                    {notif.message && (
                      <p className="text-body-sm text-on-surface-variant line-clamp-2 mt-0.5">
                        {notif.message}
                      </p>
                    )}
                    <p className="text-[11px] text-outline mt-1">
                      {formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
