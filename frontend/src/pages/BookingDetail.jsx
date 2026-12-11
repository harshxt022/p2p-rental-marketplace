import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  CreditCard,
  FastForward,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  ShieldCheck,
  Star
} from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { formatRating, getImageUrl } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { openRazorpayCheckout } from '../utils/razorpay';
import {
  calcRentalProgress,
  canCancelBooking,
  formatInr,
  getBookingTimeline,
  getInitials,
  getPriceBreakdown,
  getStatusMeta
} from '../utils/rentalProgress';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import OtpInput from '../components/OtpInput';
import SignInPrompt, { PageSkeleton } from '../components/SignInPrompt';

function Stars({ value, size = 'w-4 h-4' }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${size} ${n <= value ? 'text-primary-container fill-primary-container' : 'text-outline-variant'}`}
        />
      ))}
    </span>
  );
}

function StarPicker({ label, value, onChange }) {
  return (
    <div>
      <p className="block text-label-md text-on-surface mb-1">{label}</p>
      <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            onClick={() => onChange(n)}
            className="p-1"
          >
            <Star
              className={`w-6 h-6 ${
                n <= value ? 'text-primary-container fill-primary-container' : 'text-outline-variant'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

function ReviewCard({ title, review }) {
  return (
    <div className="p-4 rounded-xl bg-surface-container-low border border-surface-container space-y-2">
      <p className="text-label-md text-on-surface">{title}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-body-sm text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          Item <Stars value={review.itemRating} size="w-3.5 h-3.5" />
        </span>
        <span className="inline-flex items-center gap-1.5">
          Peer <Stars value={review.userRating} size="w-3.5 h-3.5" />
        </span>
      </div>
      {review.comment && <p className="text-body-md text-on-surface">"{review.comment}"</p>}
    </div>
  );
}

export default function BookingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const socket = useSocket();

  const [booking, setBooking] = useState(null);
  const [hasReviewed, setHasReviewed] = useState(false);
  const [myReview, setMyReview] = useState(null);
  const [peerReview, setPeerReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [paying, setPaying] = useState(false);
  const [reviewForm, setReviewForm] = useState({ itemRating: 5, userRating: 5, comment: '' });
  const submitting = Boolean(busy) || paying;

  const fetchBooking = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get(`/bookings/${id}`);
      setBooking(data.booking);
      setHasReviewed(Boolean(data.hasReviewed));
      setMyReview(data.myReview || null);
      setPeerReview(data.peerReview || null);
      setLoadError('');
    } catch (err) {
      setBooking(null);
      setLoadError(
        [403, 404, 400].includes(err.response?.status)
          ? 'Booking not found, or you are not part of this order.'
          : getErrorMessage(err, 'Could not load this booking.')
      );
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    if (authLoading) return;
    setLoading(true);
    fetchBooking();
  }, [fetchBooking, authLoading]);

  useEffect(() => {
    if (!socket || !id) return undefined;
    const join = () => socket.emit('join_booking', id);
    join();
    const handleUpdate = (payload) => {
      if (payload?.bookingId === id) {
        fetchBooking();
      }
    };
    socket.on('booking_updated', handleUpdate);
    socket.on('connect', join);
    socket.on('connect', fetchBooking);
    return () => {
      socket.emit('leave_booking', id);
      socket.off('booking_updated', handleUpdate);
      socket.off('connect', join);
      socket.off('connect', fetchBooking);
    };
  }, [socket, id, fetchBooking]);

  const runAction = async (key, request, fallbackMessage) => {
    setError('');
    setBusy(key);
    try {
      const result = await request();
      await fetchBooking();
      return result || true;
    } catch (err) {
      setError(getErrorMessage(err, fallbackMessage));
      return false;
    } finally {
      setBusy('');
    }
  };

  const handleDecision = (action) => {
    if (action === 'reject' && !window.confirm('Reject this rental request?')) return;
    runAction(action, () => api.patch(`/bookings/${id}/${action}`), `Failed to ${action}`);
  };

  const handleCancel = () => {
    const message =
      booking.status === 'PENDING'
        ? 'Withdraw this rental request?'
        : 'Cancel this approved booking? The other party will be notified and the dates will be released.';
    if (!window.confirm(message)) return;
    runAction('cancel', () => api.patch(`/bookings/${id}/cancel`), 'Failed to cancel booking');
  };

  const handleFastForward = (mode) =>
    runAction(
      `ff-${mode}`,
      () => api.post(`/bookings/${id}/fast-forward`, { mode }),
      'Failed to fast-forward booking'
    );

  const handleVerifyHandover = async (e) => {
    e.preventDefault();
    const ok = await runAction(
      'handover',
      () => api.post(`/bookings/${id}/verify-handover`, { otp: otpInput }),
      'Invalid handover OTP'
    );
    if (ok) setOtpInput('');
  };

  const handleVerifyReturn = async (e) => {
    e.preventDefault();
    const ok = await runAction(
      'return',
      () => api.post(`/bookings/${id}/verify-return`, { otp: otpInput }),
      'Invalid return OTP'
    );
    if (ok) setOtpInput('');
  };

  const handleRazorpayCheckout = async () => {
    setError('');
    setPaying(true);
    try {
      await openRazorpayCheckout({
        booking,
        user,
        onPaid: async () => {
          await fetchBooking();
          setPaying(false);
        },
        onError: (message) => setError(message),
        onClose: () => setPaying(false)
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not initiate Razorpay order'));
      setPaying(false);
    }
  };

  const handleSubmitReview = (e) => {
    e.preventDefault();
    runAction('review', () => api.post('/reviews', { bookingId: id, ...reviewForm }), 'Failed to submit review');
  };

  const isOwner = Boolean(user && booking?.owner?._id === user._id);
  const isRenter = Boolean(user && booking?.renter?._id === user._id);
  const role = isOwner ? 'owner' : 'renter';
  const peer = isOwner ? booking?.renter : booking?.owner;
  const contactShared = ['APPROVED', 'LIVE', 'COMPLETED'].includes(booking?.status);

  const handleOpenChat = async () => {
    if (!booking || !peer) return;
    try {
      const { data } = await api.post('/chats', {
        participantId: peer._id,
        itemId: booking.item?._id
      });
      navigate(`/chats?id=${data.conversation._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not open chat'));
    }
  };

  const progressPct = useMemo(() => calcRentalProgress(booking), [booking]);
  const timeline = useMemo(() => getBookingTimeline(booking), [booking]);
  const price = useMemo(() => getPriceBreakdown(booking), [booking]);
  const statusMeta = getStatusMeta(booking?.status);
  const isClosed = ['REJECTED', 'CANCELLED'].includes(booking?.status);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-16 max-w-7xl w-full mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop">
        {authLoading ? (
          <PageSkeleton className="h-80" />
        ) : !user ? (
          <SignInPrompt title="Order Dashboard" message="Please sign in to access this booking." />
        ) : loading ? (
          <PageSkeleton className="h-80" />
        ) : !booking ? (
          <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-12 text-center">
            <h1 className="text-headline-md text-on-surface">{loadError || 'Booking not found'}</h1>
            <div className="flex justify-center gap-4 mt-4">
              <Link to="/my-rentals" className="text-label-md text-primary underline">
                My Rentals
              </Link>
              <Link to="/incoming-orders" className="text-label-md text-primary underline">
                Incoming Orders
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  to={isOwner ? '/incoming-orders' : '/my-rentals'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-low text-label-md text-on-surface hover:bg-surface-container"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isOwner ? 'Incoming Orders' : 'My Rentals'}</span>
                </Link>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-headline-md text-on-surface font-mono">
                      Order #{booking._id.slice(-6).toUpperCase()}
                    </h1>
                    <span className={`px-3 py-0.5 rounded-full text-label-sm ${statusMeta.badgeClass}`}>
                      {statusMeta.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-label-sm bg-surface-container text-on-surface-variant">
                      You are the {role}
                    </span>
                  </div>
                  <p className="text-body-sm text-on-surface-variant mt-0.5 flex flex-wrap items-center gap-3">
                    <span>Created {format(new Date(booking.createdAt), 'dd MMM yyyy, hh:mm a')}</span>
                    {booking.item?.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-primary-container" />
                        Pickup City: {booking.item.city}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {booking.status === 'LIVE' && (
                <div className="flex flex-wrap items-center gap-2 bg-surface-container-low p-2 rounded-2xl border border-surface-container">
                  <span className="inline-flex items-center gap-1.5 px-2.5 text-label-sm uppercase tracking-wider text-primary">
                    <FastForward className="w-4 h-4" />
                    Demo Time-Travel
                  </span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFastForward('day')}
                    className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-label-md text-on-surface hover:bg-primary-fixed/40 disabled:opacity-50"
                  >
                    +24h
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFastForward('half')}
                    className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant text-label-md text-on-surface hover:bg-primary-fixed/40 disabled:opacity-50"
                  >
                    50% Progress
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFastForward('end')}
                    className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-sm hover:brightness-95 disabled:opacity-50"
                  >
                    Jump to Return 100%
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-error-container text-on-error-container text-body-md">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-5 flex flex-col justify-between">
                <div>
                  <p className="text-label-sm uppercase tracking-wider text-on-surface-variant mb-4">
                    {isOwner ? 'Renter Info' : 'Owner Info'}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center text-headline-sm font-bold shrink-0">
                      {getInitials(peer?.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-headline-sm text-on-surface truncate">{peer?.name}</h2>
                        {peer?.isVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            Verified Peer
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-on-surface-variant flex items-center gap-1 mt-0.5">
                        <Star className="w-3.5 h-3.5 text-primary fill-primary" />
                        {formatRating(peer)} • {peer?.city}
                      </p>
                    </div>
                  </div>
                  {contactShared ? (
                    <p className="mt-4 text-body-sm text-on-surface-variant flex items-center gap-2">
                      <Phone className="w-4 h-4 text-outline" />
                      {peer?.phone ? (
                        <a href={`tel:${peer.phone}`} className="text-primary hover:underline">
                          {peer.phone}
                        </a>
                      ) : (
                        <span>Phone not provided</span>
                      )}
                    </p>
                  ) : (
                    <p className="mt-4 text-body-sm text-on-surface-variant flex items-center gap-2">
                      <Lock className="w-4 h-4 text-outline" />
                      <span>Contact details are shared once the booking is approved.</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleOpenChat}
                  disabled={!booking.item?._id}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 transition-colors disabled:opacity-50"
                >
                  <MessageSquare className="w-4 h-4 text-primary-container" />
                  <span>Message {isOwner ? 'Renter' : 'Owner'}</span>
                </button>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-label-sm uppercase tracking-wider text-on-surface-variant">Rental Period</p>
                    <span className="text-body-sm text-on-surface-variant">
                      {booking.days} {booking.days === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-display font-extrabold text-on-surface">{progressPct}%</span>
                    <span className="text-body-sm text-on-surface-variant">
                      {booking.status === 'LIVE'
                        ? 'in progress'
                        : booking.status === 'COMPLETED'
                          ? 'returned'
                          : isClosed
                            ? 'not started'
                            : 'starts at handover'}
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary-container transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-5">
                  <div className="p-3 rounded-xl bg-surface-container-low">
                    <p className="text-body-sm text-on-surface-variant">Pickup</p>
                    <p className="text-label-md text-on-surface">{format(new Date(booking.startDate), 'dd MMM yyyy')}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low">
                    <p className="text-body-sm text-on-surface-variant">Return</p>
                    <p className="text-label-md text-on-surface">{format(new Date(booking.endDate), 'dd MMM yyyy')}</p>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-5 flex flex-col justify-between">
                <div>
                  <p className="text-label-sm uppercase tracking-wider text-on-surface-variant mb-4">
                    Payments & Deposit Ledger
                  </p>
                  <div className="space-y-3 text-body-md">
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Rent Paid (Razorpay)</span>
                      <span className="text-label-md text-on-surface">
                        {booking.isPaid ? formatInr(booking.rentAmount) : isClosed ? '—' : 'Pending'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Security Deposit Held</span>
                      <span className="text-label-md text-on-surface">
                        {formatInr(booking.isPaid && booking.status !== 'COMPLETED' ? booking.securityDeposit : 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Deposit Refunded</span>
                      <span
                        className={`text-label-md ${
                          booking.status === 'COMPLETED' ? 'text-secondary' : 'text-on-surface-variant'
                        }`}
                      >
                        {booking.status === 'COMPLETED'
                          ? `Refunded (${formatInr(booking.securityDeposit)})`
                          : isClosed
                            ? 'Not applicable'
                            : 'Held until return'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-surface-container flex items-center justify-between">
                  <span className="text-label-md text-on-surface">Balance Due</span>
                  <span className="text-price-lg text-on-surface">
                    {formatInr(booking.isPaid || isClosed ? 0 : booking.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
                  <div className="flex items-center gap-4 pb-5 border-b border-surface-container">
                    <div className="w-20 h-20 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                      {booking.item?.images?.[0] ? (
                        <img
                          src={getImageUrl(booking.item.images[0], 240)}
                          alt={booking.item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-8 h-8 text-outline" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-label-sm uppercase tracking-wider text-primary-container">
                        {booking.item?.category}
                      </span>
                      {booking.item?._id ? (
                        <Link
                          to={`/item/${booking.item._id}`}
                          className="block text-headline-md text-on-surface truncate hover:text-primary"
                        >
                          {booking.item.title}
                        </Link>
                      ) : (
                        <h2 className="text-headline-md text-on-surface-variant">Listing removed</h2>
                      )}
                      <p className="text-body-sm text-on-surface-variant">{booking.item?.city}</p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 text-body-md">
                    <div className="flex justify-between text-on-surface-variant">
                      <span>
                        Daily Rate × Days ({formatInr(price.dailyRate)} × {price.days})
                      </span>
                      <span>{formatInr(price.baseRent)}</span>
                    </div>
                    {price.discount > 0 && (
                      <div className="flex justify-between text-secondary font-semibold">
                        <span>10% Multi-day Discount (7+ days)</span>
                        <span>-{formatInr(price.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Security Deposit (Refundable)</span>
                      <span>{formatInr(price.securityDeposit)}</span>
                    </div>
                    <div className="pt-3 border-t border-surface-container flex justify-between text-headline-sm text-on-surface font-bold">
                      <span>Grand Total</span>
                      <span>{formatInr(price.totalAmount)}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-6 space-y-5">
                  {booking.status === 'PENDING' && (
                    <div className="text-center py-2">
                      <h3 className="text-headline-md text-on-surface">
                        {isOwner ? 'Review Rental Request' : 'Awaiting Owner Approval'}
                      </h3>
                      <p className="text-body-md text-on-surface-variant mt-1">
                        {isOwner
                          ? `${booking.renter?.name} requested this item for ${formatInr(booking.totalAmount)}.`
                          : 'Once the owner approves, your handover OTP will appear here.'}
                      </p>
                      {isOwner && (
                        <div className="flex justify-center gap-3 mt-5">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDecision('approve')}
                            className="px-6 py-2.5 rounded-full bg-secondary text-on-secondary text-label-md disabled:opacity-50"
                          >
                            {busy === 'approve' ? 'Approving...' : 'Approve Request'}
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDecision('reject')}
                            className="px-6 py-2.5 rounded-full bg-error-container text-on-error-container text-label-md disabled:opacity-50"
                          >
                            {busy === 'reject' ? 'Rejecting...' : 'Reject'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {booking.status === 'REJECTED' && (
                    <div className="text-center py-2 text-error">
                      <h3 className="text-headline-md">Booking Request Rejected</h3>
                      {isRenter && booking.item?._id && (
                        <Link
                          to={`/item/${booking.item._id}`}
                          className="inline-block mt-2 text-label-md text-primary underline"
                        >
                          Pick different dates
                        </Link>
                      )}
                    </div>
                  )}

                  {booking.status === 'CANCELLED' && (
                    <div className="text-center py-2">
                      <h3 className="text-headline-md text-on-surface inline-flex items-center gap-2">
                        <Ban className="w-5 h-5 text-on-surface-variant" />
                        Booking Cancelled
                      </h3>
                      <p className="text-body-md text-on-surface-variant mt-1">
                        No payment was taken. The dates are available again.
                      </p>
                    </div>
                  )}

                  {booking.status === 'APPROVED' && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-primary-container">
                        <KeyRound className="w-5 h-5" />
                        <h3 className="text-headline-md text-on-surface">Step 1: Handover Verification</h3>
                      </div>

                      {isRenter ? (
                        <div className="p-6 rounded-xl bg-primary-fixed/40 border border-primary-container text-center">
                          <p className="text-body-md text-on-surface">
                            Share this 4-digit Handover OTP with <strong>{booking.owner?.name}</strong> at pickup:
                          </p>
                          <p className="text-display font-mono tracking-[0.35em] text-primary mt-2">
                            {booking.handoverOtp}
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleVerifyHandover} className="flex flex-col sm:flex-row gap-3">
                          <OtpInput
                            value={otpInput}
                            onChange={setOtpInput}
                            placeholder="Enter renter's 4-digit Handover OTP"
                            className="flex-1 px-4 py-3 rounded-xl border border-outline-variant text-headline-sm focus:outline-none focus:border-primary-container"
                          />
                          <button
                            type="submit"
                            disabled={submitting || otpInput.length !== 4}
                            className="px-6 py-3 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] disabled:opacity-50"
                          >
                            {busy === 'handover' ? 'Verifying...' : 'Verify & Start Rental'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {booking.status === 'LIVE' && !booking.isPaid && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-primary-container">
                        <CreditCard className="w-5 h-5" />
                        <h3 className="text-headline-md text-on-surface">Step 2: Razorpay Checkout</h3>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-container-low flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-body-sm text-on-surface-variant">
                            Rent {formatInr(booking.rentAmount)} + Deposit {formatInr(booking.securityDeposit)}
                          </p>
                          <p className="text-price-lg text-on-surface">Total {formatInr(booking.totalAmount)}</p>
                        </div>
                        {isRenter ? (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={handleRazorpayCheckout}
                            className="px-6 py-3 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 disabled:opacity-60"
                          >
                            {paying ? 'Opening Razorpay...' : `Pay ${formatInr(booking.totalAmount)} Now`}
                          </button>
                        ) : (
                          <span className="px-4 py-2 rounded-full bg-surface-container text-label-md text-on-surface-variant">
                            Awaiting Renter Payment
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {booking.status === 'LIVE' && booking.isPaid && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-secondary">
                        <ShieldCheck className="w-5 h-5" />
                        <h3 className="text-headline-md text-on-surface">Step 3: Return OTP Verification</h3>
                      </div>

                      {isOwner ? (
                        <div className="p-6 rounded-xl bg-secondary-container/40 border border-secondary text-center">
                          <p className="text-body-md text-on-surface">
                            Payment verified! Share this 4-digit Return OTP with{' '}
                            <strong>{booking.renter?.name}</strong> on safe return:
                          </p>
                          <p className="text-display font-mono tracking-[0.35em] text-secondary mt-2">
                            {booking.returnOtp}
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleVerifyReturn} className="flex flex-col sm:flex-row gap-3">
                          <OtpInput
                            value={otpInput}
                            onChange={setOtpInput}
                            placeholder="Enter owner's 4-digit Return OTP"
                            className="flex-1 px-4 py-3 rounded-xl border border-outline-variant text-headline-sm focus:outline-none focus:border-primary-container"
                          />
                          <button
                            type="submit"
                            disabled={submitting || otpInput.length !== 4}
                            className="px-6 py-3 rounded-xl bg-secondary text-on-secondary text-headline-sm disabled:opacity-50"
                          >
                            {busy === 'return' ? 'Completing...' : 'Verify Return & Complete'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {booking.status === 'COMPLETED' && (
                    <div className="space-y-5">
                      <div className="p-4 rounded-xl bg-secondary-container/40 border border-secondary flex items-center gap-3">
                        <CheckCircle2 className="w-6 h-6 text-secondary" />
                        <div>
                          <h3 className="text-headline-sm text-on-surface">Rental Completed</h3>
                          <p className="text-body-sm text-on-surface-variant">
                            Handover, Razorpay payment, and return OTP verified.
                          </p>
                        </div>
                      </div>

                      {hasReviewed ? (
                        myReview ? (
                          <ReviewCard title="Your review" review={myReview} />
                        ) : (
                          <p className="text-body-md text-secondary font-semibold">
                            Thank you! Your review has been recorded.
                          </p>
                        )
                      ) : (
                        <form
                          onSubmit={handleSubmitReview}
                          className="p-5 rounded-xl bg-surface-container-low border border-surface-container space-y-4"
                        >
                          <h4 className="text-headline-sm text-on-surface">Rate Your Experience (1–5 Stars)</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <StarPicker
                              label="Item Condition"
                              value={reviewForm.itemRating}
                              onChange={(n) => setReviewForm({ ...reviewForm, itemRating: n })}
                            />
                            <StarPicker
                              label={isRenter ? 'Owner Behaviour' : 'Renter Behaviour'}
                              value={reviewForm.userRating}
                              onChange={(n) => setReviewForm({ ...reviewForm, userRating: n })}
                            />
                          </div>
                          <textarea
                            rows={3}
                            maxLength={1000}
                            value={reviewForm.comment}
                            onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                            placeholder="Share feedback on item condition and handover..."
                            className="w-full px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-md focus:outline-none focus:border-primary-container"
                          />
                          <button
                            type="submit"
                            disabled={submitting}
                            className="px-6 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] disabled:opacity-60"
                          >
                            {busy === 'review' ? 'Submitting...' : 'Submit Review'}
                          </button>
                        </form>
                      )}

                      {peerReview ? (
                        <ReviewCard title={`${peer?.name || 'Your peer'} reviewed you`} review={peerReview} />
                      ) : (
                        <p className="text-body-sm text-on-surface-variant">
                          {peer?.name || 'Your peer'} hasn't left a review yet.
                        </p>
                      )}
                    </div>
                  )}

                  {canCancelBooking(booking, role) && (
                    <div className="pt-4 border-t border-surface-container flex flex-wrap items-center justify-between gap-3">
                      <p className="text-body-sm text-on-surface-variant">
                        {booking.status === 'PENDING'
                          ? 'Changed your mind? You can withdraw this request.'
                          : 'Plans changed? Bookings can be cancelled before the handover.'}
                      </p>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleCancel}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-outline-variant text-label-md text-error hover:bg-error-container/40 disabled:opacity-50"
                      >
                        <Ban className="w-4 h-4" />
                        {busy === 'cancel'
                          ? 'Cancelling...'
                          : booking.status === 'PENDING'
                            ? 'Withdraw Request'
                            : 'Cancel Booking'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
                  <h2 className="text-headline-md text-on-surface mb-5 flex items-center gap-2">
                    <Clock className="w-5 h-5 text-primary-container" />
                    Activity Timeline
                  </h2>
                  <div className="space-y-5 border-l-2 border-surface-container-highest pl-5 ml-2">
                    {timeline
                      .slice()
                      .reverse()
                      .map((event, idx) => (
                        <div key={`${event.title}-${idx}`} className="relative">
                          <span
                            className={`w-3 h-3 rounded-full absolute -left-[27px] top-1.5 border-2 border-surface-container-lowest ${
                              idx === 0 ? 'bg-primary-container' : 'bg-secondary'
                            }`}
                          />
                          <p className="text-label-md text-on-surface">{event.title}</p>
                          {event.description && (
                            <p className="text-body-sm text-on-surface-variant mt-0.5">{event.description}</p>
                          )}
                          <p className="text-[11px] text-outline mt-1">
                            {format(new Date(event.timestamp), 'dd MMM yyyy, hh:mm a')}
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
