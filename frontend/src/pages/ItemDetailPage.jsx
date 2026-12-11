import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { addDays, differenceInCalendarDays, format } from 'date-fns';
import {
  MapPin,
  Star,
  BadgeCheck,
  MessageSquare,
  Calendar,
  ShieldCheck,
  Package,
  PauseCircle,
  Pencil,
  Tag
} from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { getImageUrl, formatRating } from '../constants';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const MAX_RENTAL_DAYS = 90;
const MAX_ADVANCE_DAYS = 365;

const toLocalDayFromUtc = (isoValue) => {
  const d = new Date(isoValue);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

export default function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, openAuthModal } = useAuth();

  const [item, setItem] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [itemRating, setItemRating] = useState(null);
  const [bookedRanges, setBookedRanges] = useState([]);
  const [activeImage, setActiveImage] = useState(0);
  const [range, setRange] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [itemRes, bookedRes] = await Promise.all([
          api.get(`/items/${id}`),
          api.get(`/bookings/item/${id}/booked-dates`)
        ]);
        setItem(itemRes.data.item);
        setReviews(itemRes.data.reviews || []);
        setItemRating(itemRes.data.itemRating || null);
        setBookedRanges(bookedRes.data.bookedRanges || []);
      } catch {
        setItem(null);
      } finally {
        setLoading(false);
      }
    };
    setRange(undefined);
    setActiveImage(0);
    setError('');
    loadData();
  }, [id]);

  const disabledDays = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const ranges = bookedRanges.map((r) => ({
      from: toLocalDayFromUtc(r.startDate),
      to: toLocalDayFromUtc(r.endDate)
    }));
    return [{ before: today }, { after: addDays(today, MAX_ADVANCE_DAYS) }, ...ranges];
  }, [bookedRanges]);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const pricing = useMemo(() => {
    if (!item || !range?.from) return null;
    const end = range.to || range.from;
    const days = differenceInCalendarDays(end, range.from) + 1;
    if (days < 1 || days > MAX_RENTAL_DAYS) return null;
    const baseRent = days * item.dailyRate;
    const discount = days >= 7 ? Math.round(baseRent * 0.1) : 0;
    const rentAmount = baseRent - discount;
    const totalAmount = rentAmount + item.securityDeposit;
    return { days, baseRent, discount, rentAmount, totalAmount, start: range.from, end };
  }, [item, range]);

  const handleChatWithOwner = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    try {
      const { data } = await api.post('/chats', {
        participantId: item.owner._id,
        itemId: item._id
      });
      navigate(`/chats?id=${data.conversation._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to start chat'));
    }
  };

  const handleRequestRent = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (!pricing) {
      setError('Please select rental dates on the calendar');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/bookings', {
        itemId: item._id,
        startDate: format(pricing.start, 'yyyy-MM-dd'),
        endDate: format(pricing.end, 'yyyy-MM-dd')
      });
      navigate(`/booking/${data.booking._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create booking request'));
      if (err.response?.status === 409) {
        api
          .get(`/bookings/item/${item._id}/booked-dates`)
          .then(({ data }) => setBookedRanges(data.bookedRanges || []))
          .catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isOwner = Boolean(user && item?.owner?._id === user._id);
  const isPaused = item && item.isActive === false;
  const selectedDays =
    range?.from ? differenceInCalendarDays(range.to || range.from, range.from) + 1 : 0;
  const tooLong = selectedDays > MAX_RENTAL_DAYS;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-16 max-w-7xl w-full mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop">
        {loading ? (
          <div className="h-96 rounded-2xl bg-surface-container-lowest animate-pulse border border-surface-container" />
        ) : !item ? (
          <div className="bg-surface-container-lowest rounded-2xl p-12 text-center border border-surface-container">
            <h1 className="text-headline-md text-on-surface">Listing not found</h1>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-surface-container-lowest rounded-2xl overflow-hidden border border-surface-container">
                <div className="h-80 sm:h-96 bg-surface-container flex items-center justify-center">
                  {item.images && item.images.length > 0 ? (
                    <img
                      src={getImageUrl(item.images[activeImage] || item.images[0], 1200)}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-16 h-16 text-outline" />
                  )}
                </div>
                {item.images && item.images.length > 1 && (
                  <div className="flex gap-3 p-4 overflow-x-auto">
                    {item.images.map((img, idx) => (
                      <button
                        key={img}
                        type="button"
                        onClick={() => setActiveImage(idx)}
                        className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                          activeImage === idx ? 'border-primary-container' : 'border-transparent'
                        }`}
                      >
                        <img src={getImageUrl(img, 200)} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed text-label-sm">
                    {item.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-body-sm text-on-surface-variant">
                    <MapPin className="w-4 h-4 text-primary-container" />
                    {item.city}
                  </span>
                  {itemRating?.count > 0 && (
                    <span className="inline-flex items-center gap-1 text-body-sm text-on-surface">
                      <Star className="w-4 h-4 text-primary fill-primary" />
                      {itemRating.average} ({itemRating.count} {itemRating.count === 1 ? 'review' : 'reviews'})
                    </span>
                  )}
                  {isPaused && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-label-sm">
                      <PauseCircle className="w-3.5 h-3.5" />
                      Paused
                    </span>
                  )}
                </div>
                <h1 className="text-headline-lg text-on-surface">{item.title}</h1>
                <p className="text-body-lg text-on-surface-variant mt-3 whitespace-pre-line">
                  {item.description}
                </p>

                <div className="mt-6 pt-6 border-t border-surface-container flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center text-headline-sm font-bold">
                      {item.owner?.name?.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-headline-sm text-on-surface">{item.owner?.name}</p>
                        {item.owner?.isVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-label-sm">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-on-surface-variant flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-primary fill-primary" />
                        {formatRating(item.owner)} • {item.owner?.city}
                      </p>
                    </div>
                  </div>

                  {!isOwner && (
                    <button
                      type="button"
                      onClick={handleChatWithOwner}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4 text-primary-container" />
                      <span>Chat with Owner</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-headline-md text-on-surface">Renter Reviews ({reviews.length})</h2>
                  {itemRating?.average && (
                    <span className="inline-flex items-center gap-1 text-label-md text-primary">
                      <Star className="w-4 h-4 fill-primary" />
                      {itemRating.average} / 5 average
                    </span>
                  )}
                </div>
                {reviews.length === 0 ? (
                  <p className="text-body-md text-on-surface-variant">No reviews yet for this item.</p>
                ) : (
                  <div className="space-y-4">
                    {reviews.map((rev) => (
                      <div key={rev._id} className="p-4 rounded-xl bg-surface-container-low">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-label-md text-on-surface">
                            {rev.reviewer?.name || 'User'}
                          </span>
                          <span className="flex items-center gap-1 text-label-md text-primary">
                            <Star className="w-3.5 h-3.5 fill-primary" />
                            {rev.itemRating}/5
                          </span>
                        </div>
                        {rev.comment && (
                          <p className="text-body-md text-on-surface-variant">{rev.comment}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="sticky top-28 bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_12px_24px_-4px_rgba(41,37,36,0.08)] p-6">
                <div className="flex items-baseline justify-between pb-4 border-b border-surface-container">
                  <div>
                    <span className="text-display-mobile text-on-surface">₹{item.dailyRate}</span>
                    <span className="text-body-md text-on-surface-variant"> / day</span>
                  </div>
                  <span className="text-body-sm text-secondary font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4" />
                    Deposit ₹{item.securityDeposit}
                  </span>
                </div>

                <div className="mt-4">
                  <p className="text-label-md text-on-surface flex items-center gap-2 mb-2">
                    <Calendar className="w-4 h-4 text-primary-container" />
                    Select Rental Dates (10% off 7+ days)
                  </p>
                  <div className="flex justify-center p-2 rounded-xl bg-surface-container-low border border-surface-container overflow-x-auto">
                    <DayPicker
                      mode="range"
                      selected={range}
                      onSelect={(next) => {
                        setError('');
                        setRange(next);
                      }}
                      disabled={disabledDays}
                      excludeDisabled
                      startMonth={today}
                      endMonth={addDays(today, MAX_ADVANCE_DAYS)}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2 text-body-sm text-on-surface-variant">
                    <span>
                      {range?.from
                        ? `${format(range.from, 'dd MMM')} → ${format(range.to || range.from, 'dd MMM yyyy')}`
                        : 'Tap a start date, then an end date.'}
                    </span>
                    {range?.from && (
                      <button
                        type="button"
                        onClick={() => setRange(undefined)}
                        className="text-label-sm text-primary hover:underline"
                      >
                        Clear dates
                      </button>
                    )}
                  </div>
                  {pricing && pricing.days < 7 && pricing.days >= 4 && (
                    <p className="mt-2 text-body-sm text-secondary inline-flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5" />
                      Add {7 - pricing.days} more {7 - pricing.days === 1 ? 'day' : 'days'} to unlock 10% off.
                    </p>
                  )}
                  {tooLong && (
                    <p className="mt-2 text-body-sm text-error">
                      A single rental can be at most {MAX_RENTAL_DAYS} days.
                    </p>
                  )}
                </div>

                {pricing && (
                  <div className="mt-5 p-4 rounded-xl bg-surface-container-low space-y-2 text-body-md">
                    <div className="flex justify-between text-on-surface-variant">
                      <span>
                        ₹{item.dailyRate} × {pricing.days} {pricing.days === 1 ? 'day' : 'days'}
                      </span>
                      <span>₹{pricing.baseRent}</span>
                    </div>
                    {pricing.discount > 0 && (
                      <div className="flex justify-between text-secondary font-semibold">
                        <span>7+ Days Weekly Discount (10%)</span>
                        <span>-₹{pricing.discount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Refundable Security Deposit</span>
                      <span>₹{item.securityDeposit}</span>
                    </div>
                    <div className="pt-2 border-t border-surface-container flex justify-between text-headline-sm text-on-surface font-bold">
                      <span>Total Payable</span>
                      <span>₹{pricing.totalAmount}</span>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="mt-4 p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                    {error}
                  </div>
                )}

                {isOwner ? (
                  <div className="mt-5 p-4 rounded-xl bg-surface-container-low text-center space-y-3">
                    <p className="text-body-md text-on-surface-variant">
                      This is your own listing{isPaused ? ' (currently paused)' : ''}.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link
                        to={`/my-ads?edit=${item._id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary text-label-md"
                      >
                        <Pencil className="w-4 h-4" />
                        Edit Listing
                      </Link>
                      <Link
                        to="/incoming-orders"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface"
                      >
                        Incoming Orders
                      </Link>
                    </div>
                  </div>
                ) : isPaused ? (
                  <p className="mt-5 text-center text-body-md text-on-surface-variant p-3 rounded-xl bg-surface-container-low">
                    The owner has paused this listing. It can't be booked right now.
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={submitting || !pricing}
                    onClick={handleRequestRent}
                    className="mt-5 w-full h-12 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all disabled:opacity-50"
                  >
                    {submitting ? 'Sending Request...' : 'Request to Rent'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
