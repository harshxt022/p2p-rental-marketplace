import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Search,
  ArrowRight,
  ArrowUpRight,
  X,
  BadgeCheck,
  MessageSquare,
  Package,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  KeyRound,
  CreditCard,
  ShieldCheck,
  Star,
  Ban,
  Phone,
  Inbox
} from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { getImageUrl } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import useDismiss from '../hooks/useDismiss';
import { openRazorpayCheckout } from '../utils/razorpay';
import {
  CLOSED_STATUSES,
  calcRentalProgress,
  canCancelBooking,
  formatInr,
  getBookingTimeline,
  getInitials,
  getNextStep,
  getStatusMeta
} from '../utils/rentalProgress';
import Navbar from './Navbar';
import Footer from './Footer';
import OtpInput from './OtpInput';
import SignInPrompt, { PageSkeleton } from './SignInPrompt';

const STATUS_FILTERS = [
  { key: 'ALL', label: 'All', match: () => true },
  { key: 'PENDING', label: 'Pending', match: (b) => b.status === 'PENDING' },
  { key: 'APPROVED', label: 'Approved', match: (b) => b.status === 'APPROVED' },
  { key: 'LIVE', label: 'In Progress', match: (b) => b.status === 'LIVE' },
  { key: 'COMPLETED', label: 'Completed', match: (b) => b.status === 'COMPLETED' },
  { key: 'CLOSED', label: 'Declined / Cancelled', match: (b) => CLOSED_STATUSES.includes(b.status) }
];

const orderCode = (id) => `#${id.slice(-6).toUpperCase()}`;

const overlaps = (a, b) =>
  new Date(a.startDate) <= new Date(b.endDate) && new Date(a.endDate) >= new Date(b.startDate);

function StatusBadge({ status }) {
  const meta = getStatusMeta(status);
  return (
    <span className={`inline-flex px-2.5 py-1 rounded-full text-label-sm whitespace-nowrap ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

function NextStep({ booking, role }) {
  const step = getNextStep(booking, role);
  if (!step.text) return null;
  return (
    <p
      className={`text-[11px] mt-1 font-semibold ${
        step.actionable ? 'text-primary' : 'text-on-surface-variant'
      }`}
    >
      {step.actionable && <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary-container mr-1 align-middle" />}
      {step.text}
    </p>
  );
}

export default function OrdersWorkspace({ mode }) {
  const isOwnerMode = mode === 'owner';
  const role = isOwnerMode ? 'owner' : 'renter';
  const { user, loading: authLoading } = useAuth();
  const socket = useSocket();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryBookingId = searchParams.get('bookingId') || '';

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(queryBookingId);
  const [drawerOtp, setDrawerOtp] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [paying, setPaying] = useState(false);
  const submitting = Boolean(busyAction) || paying;

  useEffect(() => {
    if (queryBookingId) {
      setSelectedId(queryBookingId);
      setDrawerOtp('');
      setActionError('');
    }
  }, [queryBookingId]);

  const loadBookings = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/bookings/my', { params: { role } });
      setBookings(isOwnerMode ? data.asOwner || [] : data.asRenter || []);
      setLoadError('');
    } catch (err) {
      setLoadError(getErrorMessage(err, 'Could not load orders.'));
    } finally {
      setLoading(false);
    }
  }, [user, isOwnerMode, role]);

  useEffect(() => {
    if (!authLoading) loadBookings();
  }, [loadBookings, authLoading]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on('booking_updated', loadBookings);
    socket.on('connect', loadBookings);
    return () => {
      socket.off('booking_updated', loadBookings);
      socket.off('connect', loadBookings);
    };
  }, [socket, loadBookings]);

  const counts = useMemo(() => {
    const result = {};
    STATUS_FILTERS.forEach((f) => {
      result[f.key] = bookings.filter(f.match).length;
    });
    return result;
  }, [bookings]);

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase().replace(/^#/, '');
    const filter = STATUS_FILTERS.find((f) => f.key === statusFilter) || STATUS_FILTERS[0];
    return bookings.filter((booking) => {
      if (!filter.match(booking)) return false;
      if (!query) return true;
      const peer = isOwnerMode ? booking.renter : booking.owner;
      return (
        booking._id.slice(-6).toLowerCase().includes(query) ||
        (booking.item?.title || '').toLowerCase().includes(query) ||
        (booking.item?.city || '').toLowerCase().includes(query) ||
        (peer?.name || '').toLowerCase().includes(query)
      );
    });
  }, [bookings, statusFilter, searchQuery, isOwnerMode]);

  const selectedBooking = useMemo(() => {
    if (!selectedId) return null;
    return bookings.find((b) => b._id === selectedId) || null;
  }, [selectedId, bookings]);

  const missingDeepLink = !loading && !loadError && Boolean(selectedId) && !selectedBooking;

  const selectedPeer = useMemo(() => {
    if (!selectedBooking) return null;
    return isOwnerMode ? selectedBooking.renter : selectedBooking.owner;
  }, [selectedBooking, isOwnerMode]);

  const closeDrawer = useCallback(() => {
    setSelectedId('');
    setDrawerOtp('');
    setActionError('');
    if (searchParams.get('bookingId')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useDismiss(Boolean(selectedBooking), closeDrawer);

  useEffect(() => {
    if (!selectedBooking) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [selectedBooking]);

  const openDrawer = (bookingId) => {
    setActionError('');
    setDrawerOtp('');
    setSelectedId(bookingId);
  };

  const runAction = async (key, request, fallbackMessage) => {
    setActionError('');
    setBusyAction(key);
    try {
      await request();
      await loadBookings();
      return true;
    } catch (err) {
      setActionError(getErrorMessage(err, fallbackMessage));
      return false;
    } finally {
      setBusyAction('');
    }
  };

  const handleDecision = (booking, action) => {
    if (action === 'approve') {
      const clashes = bookings.filter(
        (b) => b._id !== booking._id && b.status === 'PENDING' && b.item?._id === booking.item?._id && overlaps(b, booking)
      ).length;
      if (
        clashes > 0 &&
        !window.confirm(
          `Approving this request will automatically decline ${clashes} other overlapping request${
            clashes === 1 ? '' : 's'
          } for the same item. Continue?`
        )
      ) {
        return;
      }
    } else if (!window.confirm(`Reject ${orderCode(booking._id)} from ${booking.renter?.name || 'this renter'}?`)) {
      return;
    }
    runAction(
      `${booking._id}:${action}`,
      () => api.patch(`/bookings/${booking._id}/${action}`),
      `Failed to ${action} booking`
    );
  };

  const handleCancel = (booking) => {
    const message =
      booking.status === 'PENDING'
        ? 'Withdraw this rental request?'
        : 'Cancel this approved booking? The other party will be notified and the dates will be released.';
    if (!window.confirm(message)) return;
    runAction(
      `${booking._id}:cancel`,
      () => api.patch(`/bookings/${booking._id}/cancel`),
      'Failed to cancel booking'
    );
  };

  const handleVerifyHandover = async (e) => {
    e.preventDefault();
    if (!selectedBooking) return;
    const ok = await runAction(
      `${selectedBooking._id}:handover`,
      () => api.post(`/bookings/${selectedBooking._id}/verify-handover`, { otp: drawerOtp }),
      'Invalid handover OTP'
    );
    if (ok) setDrawerOtp('');
  };

  const handleVerifyReturn = async (e) => {
    e.preventDefault();
    if (!selectedBooking) return;
    const ok = await runAction(
      `${selectedBooking._id}:return`,
      () => api.post(`/bookings/${selectedBooking._id}/verify-return`, { otp: drawerOtp }),
      'Invalid return OTP'
    );
    if (ok) setDrawerOtp('');
  };

  const handleRazorpayCheckout = async () => {
    if (!selectedBooking) return;
    setActionError('');
    setPaying(true);
    try {
      await openRazorpayCheckout({
        booking: selectedBooking,
        user,
        onPaid: async () => {
          await loadBookings();
          setPaying(false);
        },
        onError: (message) => setActionError(message),
        onClose: () => setPaying(false)
      });
    } catch (err) {
      setActionError(getErrorMessage(err, 'Could not initiate Razorpay order'));
      setPaying(false);
    }
  };

  const handleOpenChat = async () => {
    if (!selectedBooking || !selectedPeer) return;
    setActionError('');
    try {
      const { data } = await api.post('/chats', {
        participantId: selectedPeer._id,
        itemId: selectedBooking.item?._id
      });
      navigate(`/chats?id=${data.conversation._id}`);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Unable to start chat'));
    }
  };

  const pageTitle = isOwnerMode ? 'Incoming Orders' : 'My Rentals';
  const pageSubtitle = isOwnerMode
    ? 'Approve requests, verify handover OTPs, and share return OTPs for your gear.'
    : 'Track your rental requests, view handover OTPs, pay via Razorpay, and verify returns.';
  const otherWorkspace = isOwnerMode
    ? { to: '/my-rentals', label: 'My Rentals' }
    : { to: '/incoming-orders', label: 'Incoming Orders' };

  const isBusy = (bookingId, action) => busyAction === `${bookingId}:${action}`;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-14 max-w-7xl w-full mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop">
        {authLoading ? (
          <PageSkeleton />
        ) : !user ? (
          <SignInPrompt title={pageTitle} message={pageSubtitle} />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="text-headline-lg text-on-surface">{pageTitle}</h1>
                <p className="text-body-md text-on-surface-variant">{pageSubtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start">
                <Link
                  to={otherWorkspace.to}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 transition-colors"
                >
                  <span>{otherWorkspace.label}</span>
                  <ArrowRight className="w-4 h-4 text-primary-container" />
                </Link>
                <Link
                  to={isOwnerMode ? '/my-ads' : '/'}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 transition-colors"
                >
                  <span>{isOwnerMode ? 'My Ads' : 'Browse Rentals'}</span>
                </Link>
              </div>
            </div>

            {loadError && (
              <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-body-sm flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <button type="button" onClick={loadBookings} className="text-label-sm underline shrink-0">
                  Retry
                </button>
              </div>
            )}

            {actionError && !selectedBooking && (
              <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                {actionError}
              </div>
            )}

            {missingDeepLink && (
              <div className="mb-4 p-3 rounded-lg bg-primary-fixed/40 border border-primary-container/40 text-body-sm text-on-surface flex flex-wrap items-center justify-between gap-3">
                <span>
                  Order {orderCode(selectedId)} isn't in your {pageTitle}. It may be in{' '}
                  {otherWorkspace.label}.
                </span>
                <div className="flex items-center gap-3">
                  <Link
                    to={`${otherWorkspace.to}?bookingId=${selectedId}`}
                    className="text-label-sm text-primary underline"
                  >
                    Open in {otherWorkspace.label}
                  </Link>
                  <button type="button" onClick={closeDrawer} className="text-label-sm text-on-surface-variant">
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-4 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {STATUS_FILTERS.map((f) => {
                  const active = statusFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(f.key)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-label-md border whitespace-nowrap transition-all ${
                        active
                          ? 'bg-primary-fixed text-primary border-primary-container'
                          : 'bg-surface-container-lowest text-on-surface-variant border-surface-container hover:text-on-surface'
                      }`}
                    >
                      {f.label}
                      <span
                        className={`min-w-[20px] px-1.5 rounded-full text-[11px] ${
                          active ? 'bg-primary-container text-on-primary' : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {counts[f.key] || 0}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 bg-surface-container-low rounded-full px-4 py-2 border border-surface-container lg:w-80 shrink-0 focus-within:border-primary-container">
                <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
                <input
                  type="search"
                  aria-label="Search orders"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search #ID, item, city, peer..."
                  className="w-full bg-transparent text-body-md text-on-surface placeholder:text-outline focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <PageSkeleton />
            ) : filteredOrders.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-12 text-center text-on-surface-variant">
                <Inbox className="w-10 h-10 text-outline mx-auto mb-3" />
                {bookings.length === 0 ? (
                  <>
                    <p className="text-headline-sm text-on-surface">
                      {isOwnerMode ? 'No rental requests yet' : 'You have not rented anything yet'}
                    </p>
                    <p className="text-body-md mt-1">
                      {isOwnerMode
                        ? 'List more gear to start receiving requests.'
                        : 'Find something nearby and send your first request.'}
                    </p>
                    <Link
                      to={isOwnerMode ? '/post-ad' : '/'}
                      className="inline-flex mt-4 px-5 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md"
                    >
                      {isOwnerMode ? 'Post an Ad' : 'Browse Rentals'}
                    </Link>
                  </>
                ) : (
                  <p>No {isOwnerMode ? 'incoming orders' : 'rentals'} match your filters.</p>
                )}
              </div>
            ) : (
              <>
                {/* Mobile cards */}
                <div className="md:hidden space-y-3">
                  {filteredOrders.map((booking) => {
                    const peer = isOwnerMode ? booking.renter : booking.owner;
                    return (
                      <button
                        key={booking._id}
                        type="button"
                        onClick={() => openDrawer(booking._id)}
                        className="w-full text-left bg-surface-container-lowest rounded-2xl border border-surface-container p-4 flex gap-3"
                      >
                        <div className="w-14 h-14 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                          {booking.item?.images?.[0] ? (
                            <img src={getImageUrl(booking.item.images[0], 160)} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Package className="w-6 h-6 text-outline" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-label-md text-on-surface line-clamp-1">
                              {booking.item?.title || 'Item removed'}
                            </p>
                            <StatusBadge status={booking.status} />
                          </div>
                          <p className="text-body-sm text-on-surface-variant">
                            {orderCode(booking._id)} • {peer?.name || 'Peer'} •{' '}
                            {format(new Date(booking.startDate), 'dd MMM')} →{' '}
                            {format(new Date(booking.endDate), 'dd MMM')}
                          </p>
                          <div className="flex items-center justify-between">
                            <NextStep booking={booking} role={role} />
                            <span className="text-label-md text-on-surface">{formatInr(booking.totalAmount)}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_1px_3px_rgba(41,37,36,0.04)] overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="border-b border-surface-container bg-surface-container-low text-label-sm uppercase tracking-wider text-on-surface-variant">
                        <th className="py-3.5 px-5">Order ID</th>
                        <th className="py-3.5 px-5">Item & City</th>
                        <th className="py-3.5 px-5">{isOwnerMode ? 'Renter' : 'Owner'}</th>
                        <th className="py-3.5 px-5">Status</th>
                        <th className="py-3.5 px-5">Rental Period</th>
                        <th className="py-3.5 px-5 text-right">Total</th>
                        <th className="py-3.5 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {filteredOrders.map((booking) => {
                        const peer = isOwnerMode ? booking.renter : booking.owner;
                        const isSelected = selectedId === booking._id;
                        return (
                          <tr
                            key={booking._id}
                            onClick={() => openDrawer(booking._id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-primary-fixed/25' : 'hover:bg-surface-container-low'
                            }`}
                          >
                            <td className="py-4 px-5 font-mono text-label-md text-on-surface">
                              {orderCode(booking._id)}
                            </td>
                            <td className="py-4 px-5">
                              <p className="text-label-md text-on-surface line-clamp-1">
                                {booking.item?.title || 'Item removed'}
                              </p>
                              <p className="text-body-sm text-on-surface-variant">{booking.item?.city || ''}</p>
                            </td>
                            <td className="py-4 px-5">
                              <div className="flex items-center gap-1.5 text-body-md text-on-surface">
                                <span>{peer?.name || 'Peer'}</span>
                                {peer?.isVerified && <BadgeCheck className="w-4 h-4 text-secondary shrink-0" />}
                              </div>
                            </td>
                            <td className="py-4 px-5">
                              <StatusBadge status={booking.status} />
                              <NextStep booking={booking} role={role} />
                            </td>
                            <td className="py-4 px-5 text-body-sm text-on-surface-variant">
                              {format(new Date(booking.startDate), 'dd MMM')} →{' '}
                              {format(new Date(booking.endDate), 'dd MMM yyyy')}
                              <span className="block text-[11px]">
                                {booking.days} {booking.days === 1 ? 'day' : 'days'}
                              </span>
                            </td>
                            <td className="py-4 px-5 text-right text-price-md text-on-surface">
                              {formatInr(booking.totalAmount)}
                            </td>
                            <td className="py-4 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                              {isOwnerMode && booking.status === 'PENDING' ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleDecision(booking, 'approve')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary text-on-secondary text-label-sm hover:opacity-95 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {isBusy(booking._id, 'approve') ? 'Approving...' : 'Approve'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleDecision(booking, 'reject')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-error-container text-on-error-container text-label-sm disabled:opacity-50"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openDrawer(booking._id)}
                                  className="text-label-sm text-primary hover:underline"
                                >
                                  View
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </main>

      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Order details">
          <div className="fixed inset-0 bg-on-surface/40 backdrop-blur-sm" onClick={closeDrawer} />
          <aside className="relative z-10 w-full max-w-md bg-surface-container-lowest h-full shadow-[0_20px_32px_-8px_rgba(41,37,36,0.22)] border-l border-surface-container flex flex-col">
            <div className="p-5 border-b border-surface-container flex items-center justify-between bg-surface-container-low">
              <div>
                <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                  {isOwnerMode ? 'Owner Order Drawer' : 'Renter Order Drawer'}
                </p>
                <div className="flex items-center gap-2">
                  <h2 className="text-headline-md text-on-surface font-mono">
                    Order {orderCode(selectedBooking._id)}
                  </h2>
                  <StatusBadge status={selectedBooking.status} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`/booking/${selectedBooking._id}`}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-sm hover:brightness-95"
                >
                  <span>Full View</span>
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={closeDrawer}
                  className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {actionError && (
                <div className="p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                  {actionError}
                </div>
              )}

              <div className="p-4 rounded-2xl border border-primary-container/40 bg-primary-fixed/20 space-y-3">
                {selectedBooking.status === 'PENDING' && (
                  <>
                    <p className="text-label-md text-on-surface">
                      {isOwnerMode
                        ? 'Action Required: Approve or reject this request'
                        : 'Awaiting Owner Approval'}
                    </p>
                    {isOwnerMode && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(selectedBooking, 'approve')}
                          className="flex-1 py-2.5 rounded-full bg-secondary text-on-secondary text-label-md disabled:opacity-50"
                        >
                          {isBusy(selectedBooking._id, 'approve') ? 'Approving...' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDecision(selectedBooking, 'reject')}
                          className="flex-1 py-2.5 rounded-full bg-error-container text-on-error-container text-label-md disabled:opacity-50"
                        >
                          {isBusy(selectedBooking._id, 'reject') ? 'Rejecting...' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </>
                )}

                {selectedBooking.status === 'REJECTED' && (
                  <p className="text-label-md text-error">Booking Request Declined</p>
                )}

                {selectedBooking.status === 'CANCELLED' && (
                  <p className="text-label-md text-on-surface-variant inline-flex items-center gap-1.5">
                    <Ban className="w-4 h-4" />
                    Booking Cancelled
                  </p>
                )}

                {selectedBooking.status === 'APPROVED' && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-primary">
                      <KeyRound className="w-4 h-4" />
                      <span className="text-label-md">Handover OTP Verification</span>
                    </div>
                    {isOwnerMode ? (
                      <form onSubmit={handleVerifyHandover} className="flex gap-2">
                        <OtpInput
                          value={drawerOtp}
                          onChange={setDrawerOtp}
                          placeholder="Renter's 4-digit OTP"
                          className="flex-1 px-3.5 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-headline-sm focus:outline-none focus:border-primary-container"
                        />
                        <button
                          type="submit"
                          disabled={submitting || drawerOtp.length !== 4}
                          className="px-4 py-2 rounded-xl bg-primary-container text-on-primary text-label-md disabled:opacity-50"
                        >
                          {isBusy(selectedBooking._id, 'handover') ? '...' : 'Verify'}
                        </button>
                      </form>
                    ) : (
                      <div className="p-3 rounded-xl bg-surface-container-lowest border border-primary-container text-center">
                        <p className="text-body-sm text-on-surface-variant">
                          Share this Handover OTP with owner at pickup:
                        </p>
                        <p className="text-headline-lg font-mono tracking-[0.35em] text-primary mt-1">
                          {selectedBooking.handoverOtp}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {selectedBooking.status === 'LIVE' && !selectedBooking.isPaid && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-primary">
                      <CreditCard className="w-4 h-4" />
                      <span className="text-label-md">Payment Required (Razorpay)</span>
                    </div>
                    {isOwnerMode ? (
                      <p className="text-body-sm text-on-surface-variant">
                        Item is LIVE. Waiting for renter to pay {formatInr(selectedBooking.totalAmount)}.
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleRazorpayCheckout}
                        className="w-full py-2.5 rounded-xl bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] disabled:opacity-60"
                      >
                        {paying ? 'Opening Razorpay...' : `Pay ${formatInr(selectedBooking.totalAmount)} Now`}
                      </button>
                    )}
                  </div>
                )}

                {selectedBooking.status === 'LIVE' && selectedBooking.isPaid && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-secondary">
                      <ShieldCheck className="w-4 h-4" />
                      <span className="text-label-md">Return OTP Verification</span>
                    </div>
                    {isOwnerMode ? (
                      <div className="p-3 rounded-xl bg-surface-container-lowest border border-secondary text-center">
                        <p className="text-body-sm text-on-surface-variant">
                          Share this Return OTP with renter on safe return:
                        </p>
                        <p className="text-headline-lg font-mono tracking-[0.35em] text-secondary mt-1">
                          {selectedBooking.returnOtp}
                        </p>
                      </div>
                    ) : (
                      <form onSubmit={handleVerifyReturn} className="flex gap-2">
                        <OtpInput
                          value={drawerOtp}
                          onChange={setDrawerOtp}
                          placeholder="Owner's Return OTP"
                          className="flex-1 px-3.5 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-headline-sm focus:outline-none focus:border-primary-container"
                        />
                        <button
                          type="submit"
                          disabled={submitting || drawerOtp.length !== 4}
                          className="px-4 py-2 rounded-xl bg-secondary text-on-secondary text-label-md disabled:opacity-50"
                        >
                          {isBusy(selectedBooking._id, 'return') ? '...' : 'Complete'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {selectedBooking.status === 'COMPLETED' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-label-md text-secondary">
                      <CheckCircle2 className="w-4 h-4" />
                      Completed
                    </span>
                    <Link
                      to={`/booking/${selectedBooking._id}`}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-label-sm text-on-surface hover:bg-primary-fixed/40"
                    >
                      <Star className="w-3.5 h-3.5 text-primary-container" />
                      Leave Review
                    </Link>
                  </div>
                )}

                {canCancelBooking(selectedBooking, role) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleCancel(selectedBooking)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-error hover:bg-error-container/40 disabled:opacity-50"
                  >
                    <Ban className="w-4 h-4" />
                    {isBusy(selectedBooking._id, 'cancel')
                      ? 'Cancelling...'
                      : selectedBooking.status === 'PENDING'
                        ? 'Withdraw Request'
                        : 'Cancel Booking'}
                  </button>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-container flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center text-label-md font-bold shrink-0">
                    {getInitials(selectedPeer?.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-headline-sm text-on-surface truncate">{selectedPeer?.name || 'Peer'}</p>
                      {selectedPeer?.isVerified && <BadgeCheck className="w-4 h-4 text-secondary shrink-0" />}
                    </div>
                    <p className="text-body-sm text-on-surface-variant flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-primary-container" />
                      {selectedPeer?.city || selectedBooking.item?.city}
                    </p>
                    {selectedPeer?.phone && (
                      <a
                        href={`tel:${selectedPeer.phone}`}
                        className="text-body-sm text-primary flex items-center gap-1 hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {selectedPeer.phone}
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenChat}
                  disabled={!selectedBooking.item?._id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 shrink-0 disabled:opacity-50"
                >
                  <MessageSquare className="w-4 h-4 text-primary-container" />
                  <span>Chat</span>
                </button>
              </div>

              <div className="p-4 rounded-2xl border border-surface-container bg-surface-container-lowest space-y-3">
                {['LIVE', 'COMPLETED'].includes(selectedBooking.status) && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-label-md text-on-surface">Rental Period Progress</span>
                      <span className="text-headline-sm text-primary font-bold">
                        {calcRentalProgress(selectedBooking)}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary-container transition-all duration-300"
                        style={{ width: `${calcRentalProgress(selectedBooking)}%` }}
                      />
                    </div>
                  </>
                )}
                <div className="grid grid-cols-2 gap-3 pt-1 text-body-sm">
                  <div className="p-2.5 rounded-xl bg-surface-container-low">
                    <p className="text-on-surface-variant">Pickup</p>
                    <p className="text-label-md text-on-surface">
                      {format(new Date(selectedBooking.startDate), 'dd MMM yyyy')}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface-container-low">
                    <p className="text-on-surface-variant">Return</p>
                    <p className="text-label-md text-on-surface">
                      {format(new Date(selectedBooking.endDate), 'dd MMM yyyy')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-surface-container bg-surface-container-lowest flex items-center gap-3">
                <div className="w-16 h-16 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                  {selectedBooking.item?.images?.[0] ? (
                    <img src={getImageUrl(selectedBooking.item.images[0], 160)} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-6 h-6 text-outline" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {selectedBooking.item?._id ? (
                    <Link
                      to={`/item/${selectedBooking.item._id}`}
                      className="text-headline-sm text-on-surface truncate block hover:text-primary"
                    >
                      {selectedBooking.item.title}
                    </Link>
                  ) : (
                    <h3 className="text-headline-sm text-on-surface-variant truncate">Item removed</h3>
                  )}
                  <p className="text-body-sm text-on-surface-variant">
                    {formatInr(selectedBooking.dailyRate || selectedBooking.item?.dailyRate)}/day • Deposit{' '}
                    {formatInr(selectedBooking.securityDeposit)}
                  </p>
                  <p className="text-price-md text-on-surface mt-0.5">
                    Total {formatInr(selectedBooking.totalAmount)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-label-md uppercase tracking-wider text-on-surface-variant mb-3 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary-container" />
                  Recent Activity
                </h3>
                <div className="space-y-3 border-l-2 border-surface-container-highest pl-4 ml-1.5">
                  {getBookingTimeline(selectedBooking)
                    .slice()
                    .reverse()
                    .slice(0, 4)
                    .map((event, idx) => (
                      <div key={`${event.title}-${idx}`} className="relative">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary-container absolute -left-[21px] top-1.5" />
                        <p className="text-label-md text-on-surface">{event.title}</p>
                        {event.description && (
                          <p className="text-body-sm text-on-surface-variant">{event.description}</p>
                        )}
                        <p className="text-[11px] text-outline mt-0.5">
                          {format(new Date(event.timestamp), 'dd MMM, hh:mm a')}
                        </p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      <Footer />
    </div>
  );
}
