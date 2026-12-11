export const STATUS_META = {
  PENDING: {
    label: 'Pending',
    badgeClass: 'bg-primary-fixed text-on-primary-fixed'
  },
  APPROVED: {
    label: 'Approved',
    badgeClass: 'bg-secondary-fixed text-on-secondary-fixed'
  },
  LIVE: {
    label: 'In Progress',
    badgeClass: 'bg-primary-container text-on-primary'
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'bg-secondary-container text-on-secondary-container'
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-error-container text-on-error-container'
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'bg-surface-container-high text-on-surface-variant'
  }
};

export const getStatusMeta = (status) =>
  STATUS_META[status] || { label: status || '', badgeClass: 'bg-surface-container text-on-surface' };

export const CLOSED_STATUSES = ['REJECTED', 'CANCELLED'];

export const calcRentalProgress = (booking) => {
  if (!booking) return 0;
  if (booking.status === 'COMPLETED') return 100;
  if (booking.status !== 'LIVE') return 0;
  const startMs = new Date(booking.startDate).getTime();
  const totalMs = Math.max(1, (booking.days || 1) * 24 * 3600000);
  const effectiveNow = Date.now() + (booking.demoOffsetHours || 0) * 3600000;
  const pct = ((effectiveNow - startMs) / totalMs) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
};

// Uses the price snapshot stored on the booking; falls back for bookings created
// before the snapshot existed.
export const getPriceBreakdown = (booking) => {
  if (!booking) return null;
  const days = booking.days || 1;
  const dailyRate = booking.dailyRate || booking.item?.dailyRate || 0;
  const baseRent = booking.baseRent || dailyRate * days;
  const discount = Math.max(0, baseRent - (booking.rentAmount || 0));
  return {
    days,
    dailyRate,
    baseRent,
    discount,
    rentAmount: booking.rentAmount || 0,
    securityDeposit: booking.securityDeposit || 0,
    totalAmount: booking.totalAmount || 0
  };
};

export const canCancelBooking = (booking, role) => {
  if (!booking) return false;
  if (role === 'renter') return ['PENDING', 'APPROVED'].includes(booking.status);
  if (role === 'owner') return booking.status === 'APPROVED';
  return false;
};

// Short "what happens next" hint for a booking from one participant's view.
// `actionable` marks steps that are waiting on this user.
export const getNextStep = (booking, role) => {
  if (!booking) return { text: '', actionable: false };
  const owner = role === 'owner';
  switch (booking.status) {
    case 'PENDING':
      return owner
        ? { text: 'Approve or reject', actionable: true }
        : { text: 'Waiting for owner', actionable: false };
    case 'APPROVED':
      return owner
        ? { text: 'Enter handover OTP', actionable: true }
        : { text: 'Share handover OTP at pickup', actionable: true };
    case 'LIVE':
      if (!booking.isPaid) {
        return owner
          ? { text: 'Waiting for payment', actionable: false }
          : { text: `Pay ${formatInr(booking.totalAmount)}`, actionable: true };
      }
      return owner
        ? { text: 'Share return OTP on return', actionable: true }
        : { text: 'Enter return OTP', actionable: true };
    case 'COMPLETED':
      return { text: 'Rental completed', actionable: false };
    case 'REJECTED':
      return { text: 'Request declined', actionable: false };
    case 'CANCELLED':
      return { text: 'Booking cancelled', actionable: false };
    default:
      return { text: '', actionable: false };
  }
};

export const getBookingTimeline = (booking) => {
  if (!booking) return [];
  if (Array.isArray(booking.timeline) && booking.timeline.length > 0) {
    return booking.timeline;
  }
  return [
    {
      title: 'Rental Requested',
      description: `Order created for ${booking.days} ${booking.days === 1 ? 'day' : 'days'}.`,
      timestamp: booking.createdAt
    }
  ];
};

export const getInitials = (name) => {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const formatInr = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;
