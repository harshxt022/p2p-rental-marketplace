import api, { getErrorMessage } from '../services/api';

// Opens Razorpay Checkout for a LIVE, unpaid booking. Resolves once the modal is
// open; outcome is reported through the callbacks.
export async function openRazorpayCheckout({ booking, user, onPaid, onError, onClose }) {
  if (!window.Razorpay) {
    throw new Error('Razorpay checkout failed to load. Check your internet connection and refresh the page.');
  }

  const { data } = await api.post('/payments/create-order', { bookingId: booking._id });

  const rzp = new window.Razorpay({
    key: data.keyId,
    amount: data.amount,
    currency: data.currency,
    name: 'RentMate',
    description: booking.item?.title || 'Rental Checkout',
    order_id: data.orderId,
    prefill: {
      name: user?.name || '',
      email: user?.email || '',
      contact: user?.phone || ''
    },
    theme: { color: '#f97316' },
    handler: async (response) => {
      try {
        await api.post('/payments/verify', {
          bookingId: booking._id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature
        });
        await onPaid?.();
      } catch (err) {
        onError?.(getErrorMessage(err, 'Payment verification failed. If money was deducted, contact support.'));
        onClose?.();
      }
    },
    modal: {
      ondismiss: () => onClose?.()
    }
  });

  rzp.on('payment.failed', (resp) => {
    onError?.(resp.error?.description || 'Payment failed. You can try again.');
  });
  rzp.open();
}
