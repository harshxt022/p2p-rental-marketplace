import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { format, isSameDay, isToday, isYesterday } from 'date-fns';
import { Send, MessageSquare, BadgeCheck, ArrowUpRight, MapPin, ArrowLeft, Search } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { getImageUrl } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { CHATS_READ_EVENT } from '../hooks/useChatUnread';
import Navbar from '../components/Navbar';
import SignInPrompt, { PageSkeleton } from '../components/SignInPrompt';

const MAX_MESSAGE_LENGTH = 2000;

const byRecent = (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt);

const dayLabel = (date) => {
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'dd MMM yyyy');
};

const listTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return isToday(date) ? format(date, 'hh:mm a') : format(date, 'dd MMM');
};

const announceRead = () => window.dispatchEvent(new Event(CHATS_READ_EVENT));

export default function ChatsPage() {
  const { user, loading: authLoading } = useAuth();
  const socket = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = searchParams.get('id') || '';

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [filter, setFilter] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef(null);
  const activeIdRef = useRef(activeId);
  const conversationsRef = useRef(conversations);
  activeIdRef.current = activeId;
  conversationsRef.current = conversations;

  const selectConversation = useCallback(
    (id, options) => setSearchParams(id ? { id } : {}, options),
    [setSearchParams]
  );

  const fetchConversations = useCallback(async () => {
    if (!user) {
      setLoadingList(false);
      return;
    }
    try {
      const { data } = await api.get('/chats');
      setConversations((data.conversations || []).sort(byRecent));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load chats.'));
    } finally {
      setLoadingList(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) fetchConversations();
  }, [fetchConversations, authLoading]);

  // On desktop, open the most recent thread automatically.
  useEffect(() => {
    if (activeId || conversations.length === 0) return;
    if (window.matchMedia('(min-width: 768px)').matches) {
      selectConversation(conversations[0]._id, { replace: true });
    }
  }, [activeId, conversations, selectConversation]);

  useEffect(() => {
    if (!activeId || !user) {
      setMessages([]);
      return undefined;
    }
    let cancelled = false;
    setMessages([]);
    setText('');
    setError('');
    setLoadingMessages(true);
    api
      .get(`/chats/${activeId}/messages`)
      .then(({ data }) => {
        if (cancelled) return;
        setMessages(data.messages || []);
        setConversations((prev) => prev.map((c) => (c._id === activeId ? { ...c, unreadCount: 0 } : c)));
        announceRead();
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Could not load messages.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, user]);

  useEffect(() => {
    if (!socket || !activeId) return undefined;
    const join = () => socket.emit('join_chat', activeId);
    join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      socket.emit('leave_chat', activeId);
    };
  }, [socket, activeId]);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const handleNewMessage = ({ conversationId, message }) => {
      const mine = (message.sender?._id || message.sender) === user._id;
      const viewing = conversationId === activeIdRef.current;

      if (!conversationsRef.current.some((c) => c._id === conversationId)) {
        // A brand-new thread someone else started: pull the list again.
        fetchConversations();
        return;
      }

      setConversations((prev) =>
        prev
          .map((c) =>
            c._id === conversationId
              ? {
                  ...c,
                  lastMessage: message.text,
                  updatedAt: message.createdAt,
                  unreadCount: !mine && !viewing ? (c.unreadCount || 0) + 1 : c.unreadCount || 0
                }
              : c
          )
          .sort(byRecent)
      );

      if (viewing) {
        setMessages((prev) => (prev.some((m) => m._id === message._id) ? prev : [...prev, message]));
        if (!mine) {
          api
            .post(`/chats/${conversationId}/read`)
            .then(announceRead)
            .catch(() => {});
        }
      }
    };
    socket.on('new_message', handleNewMessage);
    socket.on('connect', fetchConversations);
    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('connect', fetchConversations);
    };
  }, [socket, user, fetchConversations]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleSend = async (e) => {
    e.preventDefault();
    const content = text.trim();
    if (!content || !activeId || sending) return;
    setText('');
    setSending(true);
    setError('');
    try {
      const { data } = await api.post(`/chats/${activeId}/messages`, { text: content });
      const msg = data.message;
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
      setConversations((prev) =>
        prev
          .map((c) => (c._id === activeId ? { ...c, lastMessage: msg.text, updatedAt: msg.createdAt } : c))
          .sort(byRecent)
      );
    } catch (err) {
      setText(content);
      setError(getErrorMessage(err, 'Message not sent. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  const visibleConversations = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query || !user) return conversations;
    return conversations.filter((conv) => {
      const peer = conv.participants?.find((p) => p._id !== user._id);
      return (
        (peer?.name || '').toLowerCase().includes(query) ||
        (conv.item?.title || '').toLowerCase().includes(query)
      );
    });
  }, [conversations, filter, user]);

  const activeConv = conversations.find((c) => c._id === activeId);
  const otherUser = activeConv?.participants?.find((p) => p._id !== user?._id);
  const itemUnavailable = activeConv && (!activeConv.item || activeConv.item.isActive === false);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-24 pb-6 max-w-7xl w-full mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop">
        {authLoading ? (
          <PageSkeleton className="h-[calc(100vh-8rem)] mt-4" />
        ) : !user ? (
          <div className="mt-4">
            <SignInPrompt title="Messages" message="Sign in to chat with item owners and renters in real time." />
          </div>
        ) : (
          <div className="bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_1px_3px_rgba(41,37,36,0.04)] grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-8rem)] min-h-[420px] overflow-hidden">
            <aside
              className={`${
                activeId ? 'hidden md:flex' : 'flex'
              } md:col-span-4 border-r border-surface-container flex-col overflow-hidden`}
            >
              <div className="p-4 border-b border-surface-container space-y-3">
                <h1 className="text-headline-md text-on-surface">Chats</h1>
                {conversations.length > 3 && (
                  <div className="flex items-center gap-2 bg-surface-container-low rounded-full px-3 py-1.5 border border-surface-container focus-within:border-primary-container">
                    <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
                    <input
                      type="search"
                      aria-label="Search chats"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      placeholder="Search people or items"
                      className="w-full bg-transparent text-body-sm focus:outline-none"
                    />
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-surface-container">
                {loadingList ? (
                  <p className="p-4 text-body-md text-on-surface-variant">Loading chats...</p>
                ) : conversations.length === 0 ? (
                  <div className="p-6 text-center">
                    <MessageSquare className="w-10 h-10 text-outline mx-auto mb-2" />
                    <p className="text-body-md text-on-surface-variant">
                      No conversations yet. Tap "Chat with Owner" on any item to start.
                    </p>
                    <Link to="/" className="inline-block mt-3 text-label-md text-primary underline">
                      Browse rentals
                    </Link>
                  </div>
                ) : (
                  visibleConversations.map((conv) => {
                    const peer = conv.participants?.find((p) => p._id !== user._id);
                    const selected = conv._id === activeId;
                    const unread = conv.unreadCount || 0;
                    return (
                      <button
                        key={conv._id}
                        type="button"
                        onClick={() => selectConversation(conv._id)}
                        className={`w-full text-left p-4 flex items-center gap-3 transition-colors ${
                          selected ? 'bg-primary-fixed/40' : 'hover:bg-surface-container-low'
                        }`}
                      >
                        <div className="w-11 h-11 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                          {conv.item?.images?.[0] ? (
                            <img src={getImageUrl(conv.item.images[0], 120)} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <MessageSquare className="w-5 h-5 text-outline" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1 min-w-0">
                              <p className={`text-label-md truncate ${unread ? 'text-on-surface font-bold' : 'text-on-surface'}`}>
                                {peer?.name || 'Peer'}
                              </p>
                              {peer?.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-secondary shrink-0" />}
                            </div>
                            <span className="text-[11px] text-outline shrink-0">{listTime(conv.updatedAt)}</span>
                          </div>
                          <p className="text-body-sm text-primary truncate">{conv.item?.title || 'Listing removed'}</p>
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-body-sm truncate ${
                                unread ? 'text-on-surface font-semibold' : 'text-on-surface-variant'
                              }`}
                            >
                              {conv.lastMessage || 'Start chatting...'}
                            </p>
                            {unread > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-primary-container text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">
                                {unread > 99 ? '99+' : unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            <section className={`${activeId ? 'flex' : 'hidden md:flex'} md:col-span-8 flex-col overflow-hidden`}>
              {!activeId ? (
                <div className="flex-1 flex flex-col items-center justify-center text-on-surface-variant p-8">
                  <MessageSquare className="w-12 h-12 text-outline mb-3" />
                  <p className="text-headline-sm text-on-surface">Select a conversation</p>
                </div>
              ) : !activeConv && !loadingList ? (
                <div className="flex-1 flex flex-col items-center justify-center text-on-surface-variant p-8 text-center">
                  <MessageSquare className="w-12 h-12 text-outline mb-3" />
                  <p className="text-headline-sm text-on-surface">Conversation not found</p>
                  <button
                    type="button"
                    onClick={() => selectConversation('')}
                    className="mt-3 text-label-md text-primary underline"
                  >
                    Back to all chats
                  </button>
                </div>
              ) : !activeConv ? (
                <div className="flex-1 p-6">
                  <PageSkeleton className="h-full" />
                </div>
              ) : (
                <>
                  <div className="p-4 border-b border-surface-container flex items-center gap-3 bg-surface-container-low">
                    <button
                      type="button"
                      aria-label="Back to chats"
                      onClick={() => selectConversation('')}
                      className="md:hidden p-1.5 -ml-1 rounded-full text-on-surface-variant hover:bg-surface-container"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-headline-sm text-on-surface flex items-center gap-1.5">
                        <span className="truncate">{otherUser?.name || 'Peer'}</span>
                        {otherUser?.isVerified && <BadgeCheck className="w-4 h-4 text-secondary shrink-0" />}
                      </p>
                      {otherUser?.city && <p className="text-body-sm text-on-surface-variant">{otherUser.city}</p>}
                    </div>
                  </div>

                  {activeConv.item?._id ? (
                    <Link
                      to={`/item/${activeConv.item._id}`}
                      className="mx-4 mt-3 p-3 rounded-2xl bg-surface-container-low border border-surface-container flex items-center justify-between gap-3 hover:border-primary-container transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                          {activeConv.item.images?.[0] ? (
                            <img
                              src={getImageUrl(activeConv.item.images[0], 120)}
                              alt={activeConv.item.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <MessageSquare className="w-5 h-5 text-outline" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-label-md text-on-surface truncate">{activeConv.item.title}</p>
                          <p className="text-body-sm text-on-surface-variant flex items-center gap-2">
                            <span className="font-semibold text-on-surface">₹{activeConv.item.dailyRate}/day</span>
                            {activeConv.item.city && (
                              <span className="inline-flex items-center gap-0.5">
                                <MapPin className="w-3 h-3 text-primary-container" />
                                {activeConv.item.city}
                              </span>
                            )}
                            {itemUnavailable && <span className="text-error">• Paused</span>}
                          </p>
                        </div>
                      </div>
                      <span className="hidden sm:inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-label-sm text-primary shrink-0">
                        <span>View Product</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </Link>
                  ) : (
                    <p className="mx-4 mt-3 p-3 rounded-2xl bg-surface-container-low border border-surface-container text-body-sm text-on-surface-variant">
                      This listing has been removed by its owner.
                    </p>
                  )}

                  <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-background">
                    {loadingMessages ? (
                      <p className="text-center text-body-sm text-on-surface-variant">Loading messages...</p>
                    ) : messages.length === 0 ? (
                      <p className="text-center text-body-sm text-on-surface-variant mt-6">
                        Say hello 👋 Ask about availability, condition or pickup.
                      </p>
                    ) : (
                      messages.map((msg, idx) => {
                        const mine = (msg.sender?._id || msg.sender) === user._id;
                        const created = new Date(msg.createdAt);
                        const showDay = idx === 0 || !isSameDay(created, new Date(messages[idx - 1].createdAt));
                        return (
                          <Fragment key={msg._id}>
                            {showDay && (
                              <div className="flex justify-center">
                                <span className="px-3 py-0.5 rounded-full bg-surface-container text-[11px] text-on-surface-variant">
                                  {dayLabel(created)}
                                </span>
                              </div>
                            )}
                            <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[80%] sm:max-w-[75%] px-4 py-2 rounded-2xl text-body-md ${
                                  mine
                                    ? 'bg-primary-container text-on-primary rounded-br-sm'
                                    : 'bg-surface-container-lowest text-on-surface border border-surface-container rounded-bl-sm'
                                }`}
                              >
                                <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                                <p className={`text-[10px] mt-0.5 text-right ${mine ? 'text-on-primary/80' : 'text-outline'}`}>
                                  {format(created, 'hh:mm a')}
                                </p>
                              </div>
                            </div>
                          </Fragment>
                        );
                      })
                    )}
                  </div>

                  {error && (
                    <p role="alert" className="px-4 py-2 text-body-sm text-on-error-container bg-error-container">
                      {error}
                    </p>
                  )}

                  <form
                    onSubmit={handleSend}
                    className="p-3 border-t border-surface-container bg-surface-container-lowest flex items-center gap-2"
                  >
                    <input
                      type="text"
                      aria-label="Message"
                      value={text}
                      maxLength={MAX_MESSAGE_LENGTH}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Write a message..."
                      className="flex-1 min-w-0 px-4 py-2.5 rounded-full bg-surface-container-low border border-surface-container text-body-md focus:outline-none focus:border-primary-container"
                    />
                    <button
                      type="submit"
                      aria-label="Send message"
                      disabled={!text.trim() || sending}
                      className="w-11 h-11 rounded-full bg-primary-container text-on-primary flex items-center justify-center shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 disabled:opacity-50 shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
