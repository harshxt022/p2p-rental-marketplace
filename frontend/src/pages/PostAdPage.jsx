import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, X, Info } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { CATEGORIES, CITIES, MAX_IMAGES } from '../constants';
import { useAuth } from '../context/AuthContext';
import useImagePicker from '../hooks/useImagePicker';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SignInPrompt, { PageSkeleton } from '../components/SignInPrompt';

const inputClass =
  'w-full px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-md focus:outline-none focus:border-primary-container';

export default function PostAdPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const photos = useImagePicker();
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: CATEGORIES[0],
    city: user?.city || CITIES[0],
    dailyRate: '',
    securityDeposit: ''
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const cityTouched = useRef(false);

  // Default the city to the user's own once the profile has loaded.
  useEffect(() => {
    if (user?.city && CITIES.includes(user.city) && !cityTouched.current) {
      setForm((prev) => ({ ...prev, city: user.city }));
    }
  }, [user?.city]);

  const weeklyPrice = Number(form.dailyRate) > 0 ? Math.round(Number(form.dailyRate) * 7 * 0.9) : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([key, value]) => formData.append(key, value));
      photos.files.forEach((file) => formData.append('images', file));

      const { data } = await api.post('/items', formData);
      navigate(`/item/${data.item._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to publish listing'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-12 px-margin md:px-margin-tablet">
        <div className="max-w-2xl mx-auto">
          {authLoading ? (
            <PageSkeleton className="h-96" />
          ) : !user ? (
            <SignInPrompt title="Post a Rental Ad" message="Please sign in to post an item for rent." />
          ) : (
            <div className="bg-surface-container-lowest rounded-2xl border border-surface-container shadow-[0_1px_3px_rgba(41,37,36,0.04)] p-6 md:p-8">
              <span className="text-label-sm uppercase tracking-wider text-primary-container">List Your Gear</span>
              <h1 className="text-headline-lg text-on-surface mt-1">Post a Rental Ad</h1>
              <p className="text-body-md text-on-surface-variant mt-1 mb-6">
                Add clear photos, daily rate, and refundable security deposit.
              </p>

              <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
                  <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="ad-title" className="block text-label-md text-on-surface mb-1.5">
                    Item Title
                  </label>
                  <input
                    id="ad-title"
                    type="text"
                    required
                    maxLength={120}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Sony Alpha A7 III + 28-70mm Lens"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ad-category" className="block text-label-md text-on-surface mb-1.5">
                      Category
                    </label>
                    <select
                      id="ad-category"
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className={inputClass}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ad-city" className="block text-label-md text-on-surface mb-1.5">
                      City
                    </label>
                    <select
                      id="ad-city"
                      value={form.city}
                      onChange={(e) => {
                        cityTouched.current = true;
                        setForm({ ...form, city: e.target.value });
                      }}
                      className={inputClass}
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ad-rate" className="block text-label-md text-on-surface mb-1.5">
                      Daily Rate (₹)
                    </label>
                    <input
                      id="ad-rate"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={form.dailyRate}
                      onChange={(e) => setForm({ ...form, dailyRate: e.target.value })}
                      placeholder="700"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="ad-deposit" className="block text-label-md text-on-surface mb-1.5">
                      Security Deposit (₹)
                    </label>
                    <input
                      id="ad-deposit"
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={form.securityDeposit}
                      onChange={(e) => setForm({ ...form, securityDeposit: e.target.value })}
                      placeholder="2000"
                      className={inputClass}
                    />
                  </div>
                </div>

                {weeklyPrice > 0 && (
                  <p className="-mt-2 text-body-sm text-on-surface-variant flex items-start gap-1.5">
                    <Info className="w-4 h-4 text-primary-container shrink-0 mt-0.5" />
                    Renters get 10% off for 7+ days, so a week would cost ₹
                    {weeklyPrice.toLocaleString('en-IN')} plus the refundable deposit.
                  </p>
                )}

                <div>
                  <label htmlFor="ad-description" className="block text-label-md text-on-surface mb-1.5">
                    Description
                  </label>
                  <textarea
                    id="ad-description"
                    rows={4}
                    required
                    maxLength={3000}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Condition, included accessories, pickup notes..."
                    className={inputClass}
                  />
                </div>

                <div>
                  <p className="block text-label-md text-on-surface mb-1.5">
                    Photos ({photos.files.length}/{MAX_IMAGES})
                  </p>
                  {photos.files.length < MAX_IMAGES && (
                    <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-outline-variant bg-surface-container-low cursor-pointer hover:border-primary-container transition-colors">
                      <UploadCloud className="w-8 h-8 text-primary-container mb-2" />
                      <span className="text-label-md text-on-surface">
                        {photos.files.length ? 'Add more photos' : `Click to select up to ${MAX_IMAGES} images`}
                      </span>
                      <span className="text-body-sm text-on-surface-variant mt-0.5">
                        JPG, PNG, or WEBP (max 5MB each)
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={photos.add}
                        className="hidden"
                      />
                    </label>
                  )}
                  {photos.error && <p className="mt-2 text-body-sm text-error">{photos.error}</p>}

                  {photos.previews.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                      {photos.previews.map((src, idx) => (
                        <div key={src} className="relative h-24 rounded-xl overflow-hidden border border-surface-container">
                          <img src={src} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                          {idx === 0 && (
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-on-surface/70 text-on-primary text-[10px] font-semibold">
                              Cover
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove photo ${idx + 1}`}
                            onClick={() => photos.remove(idx)}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-on-surface/75 text-on-primary flex items-center justify-center"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 rounded-xl bg-primary-container text-on-primary text-headline-sm shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all disabled:opacity-60"
                >
                  {submitting
                    ? photos.files.length
                      ? 'Uploading photos...'
                      : 'Publishing...'
                    : 'Publish Rental Ad'}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
