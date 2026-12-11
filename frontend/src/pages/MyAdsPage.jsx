import { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Package,
  ExternalLink,
  Trash2,
  RotateCcw,
  Pencil,
  ArrowRight,
  PlusCircle,
  PauseCircle,
  X,
  UploadCloud
} from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { CATEGORIES, CITIES, getImageUrl } from '../constants';
import { useAuth } from '../context/AuthContext';
import useDismiss from '../hooks/useDismiss';
import useImagePicker from '../hooks/useImagePicker';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SignInPrompt, { PageSkeleton } from '../components/SignInPrompt';

const EMPTY_FORM = {
  title: '',
  description: '',
  category: CATEGORIES[0],
  city: CITIES[0],
  dailyRate: '',
  securityDeposit: ''
};

const inputClass =
  'w-full px-3.5 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-md focus:outline-none focus:border-primary-container';

export default function MyAdsPage() {
  const { user, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [myItems, setMyItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const photos = useImagePicker();
  const resetPhotos = photos.reset;

  const loadListings = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/items', { params: { owner: 'me' } });
      setMyItems(data.items || []);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Could not load your listings.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) loadListings();
  }, [loadListings, authLoading]);

  const openEditModal = useCallback(
    (item) => {
      setActionError('');
      setEditError('');
      resetPhotos();
      setEditingItem(item);
      setEditForm({
        title: item.title || '',
        description: item.description || '',
        category: item.category || CATEGORIES[0],
        city: item.city || CITIES[0],
        dailyRate: String(item.dailyRate ?? ''),
        securityDeposit: String(item.securityDeposit ?? '')
      });
    },
    [resetPhotos]
  );

  // Deep link from an item page: /my-ads?edit=<itemId>
  const editParam = searchParams.get('edit');
  useEffect(() => {
    if (!editParam || loading) return;
    const target = myItems.find((i) => i._id === editParam);
    if (target) openEditModal(target);
    setSearchParams({}, { replace: true });
  }, [editParam, loading, myItems, openEditModal, setSearchParams]);

  const closeEditModal = useCallback(() => {
    if (savingEdit) return;
    setEditingItem(null);
    resetPhotos();
  }, [savingEdit, resetPhotos]);

  useDismiss(Boolean(editingItem), closeEditModal);

  const toggleItemActive = async (item) => {
    setActionError('');
    setBusyId(item._id);
    try {
      if (item.isActive) {
        await api.delete(`/items/${item._id}`);
      } else {
        await api.put(`/items/${item._id}`, { isActive: true });
      }
      await loadListings();
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to update listing'));
    } finally {
      setBusyId('');
    }
  };

  const handlePermanentDelete = async (item) => {
    const confirmed = window.confirm(`Permanently delete "${item.title}"? This action cannot be undone.`);
    if (!confirmed) return;
    setActionError('');
    setBusyId(item._id);
    try {
      await api.delete(`/items/${item._id}`, { params: { permanent: 'true' } });
      await loadListings();
    } catch (err) {
      setActionError(getErrorMessage(err, 'Failed to permanently delete listing'));
    } finally {
      setBusyId('');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    setEditError('');
    try {
      if (photos.files.length > 0) {
        const formData = new FormData();
        Object.entries(editForm).forEach(([key, value]) => formData.append(key, value));
        photos.files.forEach((file) => formData.append('images', file));
        await api.put(`/items/${editingItem._id}`, formData);
      } else {
        await api.put(`/items/${editingItem._id}`, {
          ...editForm,
          dailyRate: Number(editForm.dailyRate),
          securityDeposit: Number(editForm.securityDeposit)
        });
      }
      setEditingItem(null);
      photos.reset();
      await loadListings();
    } catch (err) {
      setEditError(getErrorMessage(err, 'Failed to save listing changes'));
    } finally {
      setSavingEdit(false);
    }
  };

  const activeCount = myItems.filter((i) => i.isActive).length;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1 pt-28 pb-12 max-w-6xl w-full mx-auto px-margin md:px-margin-tablet">
        {authLoading ? (
          <PageSkeleton className="h-48" />
        ) : !user ? (
          <SignInPrompt title="My Ads" message="Sign in to manage your listed gear and availability." />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="text-headline-lg text-on-surface">My Ads</h1>
                <p className="text-body-md text-on-surface-variant">
                  {loading
                    ? 'Manage your listed gear and availability.'
                    : `${myItems.length} ${myItems.length === 1 ? 'listing' : 'listings'} • ${activeCount} active`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 self-start">
                <Link
                  to="/post-ad"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>New Ad</span>
                </Link>
                <Link
                  to="/incoming-orders"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40 transition-colors"
                >
                  <span>Incoming Orders</span>
                  <ArrowRight className="w-4 h-4 text-primary-container" />
                </Link>
              </div>
            </div>

            {actionError && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                {actionError}
              </div>
            )}

            {loading ? (
              <PageSkeleton className="h-48" />
            ) : myItems.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl p-10 text-center border border-surface-container">
                <Package className="w-10 h-10 text-outline mx-auto mb-3" />
                <p className="text-body-md text-on-surface-variant mb-4">You have not listed any items yet.</p>
                <Link
                  to="/post-ad"
                  className="inline-flex px-5 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md"
                >
                  Post Your First Ad
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myItems.map((item) => {
                  const busy = busyId === item._id;
                  return (
                    <div
                      key={item._id}
                      className={`bg-surface-container-lowest rounded-2xl border border-surface-container p-4 flex gap-4 items-center transition-opacity ${
                        busy ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="relative w-24 h-24 rounded-xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center">
                        {item.images?.[0] ? (
                          <img
                            src={getImageUrl(item.images[0], 240)}
                            alt={item.title}
                            className={`w-full h-full object-cover ${item.isActive ? '' : 'grayscale'}`}
                          />
                        ) : (
                          <Package className="w-8 h-8 text-outline" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-label-sm ${
                              item.isActive
                                ? 'bg-secondary-container text-on-secondary-container'
                                : 'bg-surface-container text-on-surface-variant'
                            }`}
                          >
                            {item.isActive ? 'Active' : 'Paused'}
                          </span>
                          <span className="text-body-sm text-on-surface-variant truncate">
                            {item.city} • {item.category}
                          </span>
                        </div>
                        <h3 className="text-headline-sm text-on-surface truncate mt-1">{item.title}</h3>
                        <p className="text-price-md text-on-surface">
                          ₹{item.dailyRate}/day
                          <span className="text-body-sm text-on-surface-variant font-normal">
                            {' '}
                            • Deposit ₹{item.securityDeposit}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                          <Link
                            to={`/item/${item._id}`}
                            className="text-label-md text-primary hover:underline inline-flex items-center gap-1"
                          >
                            View <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditModal(item)}
                            className="text-label-md text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5 text-primary-container" /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => toggleItemActive(item)}
                            className="text-label-md text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1"
                          >
                            {item.isActive ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5 text-primary" /> Pause
                              </>
                            ) : (
                              <>
                                <RotateCcw className="w-3.5 h-3.5 text-secondary" /> Activate
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePermanentDelete(item)}
                            className="text-label-md text-error hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-listing-title"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-2xl shadow-[0_20px_32px_-8px_rgba(41,37,36,0.16)] border border-surface-container p-6 relative"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={closeEditModal}
              className="absolute top-4 right-4 p-1.5 rounded-full text-on-surface-variant hover:bg-surface-container-low"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 id="edit-listing-title" className="text-headline-md text-on-surface mb-4">
              Edit Listing
            </h2>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              {editError && (
                <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                  {editError}
                </div>
              )}
              <div>
                <label htmlFor="edit-title" className="block text-label-md text-on-surface mb-1">
                  Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  required
                  maxLength={120}
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-category" className="block text-label-md text-on-surface mb-1">
                    Category
                  </label>
                  <select
                    id="edit-category"
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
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
                  <label htmlFor="edit-city" className="block text-label-md text-on-surface mb-1">
                    City
                  </label>
                  <select
                    id="edit-city"
                    value={editForm.city}
                    onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-rate" className="block text-label-md text-on-surface mb-1">
                    Daily Rate (₹)
                  </label>
                  <input
                    id="edit-rate"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={editForm.dailyRate}
                    onChange={(e) => setEditForm({ ...editForm, dailyRate: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="edit-deposit" className="block text-label-md text-on-surface mb-1">
                    Security Deposit (₹)
                  </label>
                  <input
                    id="edit-deposit"
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={editForm.securityDeposit}
                    onChange={(e) => setEditForm({ ...editForm, securityDeposit: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant -mt-2">
                Price changes apply to new requests only; existing bookings keep their agreed price.
              </p>

              <div>
                <label htmlFor="edit-description" className="block text-label-md text-on-surface mb-1">
                  Description
                </label>
                <textarea
                  id="edit-description"
                  rows={3}
                  required
                  maxLength={3000}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <p className="block text-label-md text-on-surface mb-1">Photos</p>
                <div className="grid grid-cols-4 gap-2">
                  {(photos.previews.length > 0 ? photos.previews : editingItem.images.map((src) => getImageUrl(src, 200))).map(
                    (src, idx) => (
                      <div
                        key={src}
                        className="relative h-16 rounded-lg overflow-hidden border border-surface-container bg-surface-container"
                      >
                        <img src={src} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                        {photos.previews.length > 0 && (
                          <button
                            type="button"
                            aria-label={`Remove photo ${idx + 1}`}
                            onClick={() => photos.remove(idx)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-on-surface/75 text-on-primary flex items-center justify-center"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
                <label className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-dashed border-outline-variant text-label-sm text-on-surface cursor-pointer hover:border-primary-container">
                  <UploadCloud className="w-4 h-4 text-primary-container" />
                  {photos.previews.length > 0 ? 'Add more photos' : 'Replace photos'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={photos.add}
                    className="hidden"
                  />
                </label>
                {photos.previews.length > 0 && (
                  <button
                    type="button"
                    onClick={photos.reset}
                    className="ml-3 text-label-sm text-on-surface-variant hover:underline"
                  >
                    Keep current photos
                  </button>
                )}
                {photos.error && <p className="mt-1 text-body-sm text-error">{photos.error}</p>}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="px-5 py-2.5 rounded-full border border-outline-variant text-label-md text-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-6 py-2.5 rounded-full bg-primary-container text-on-primary text-label-md shadow-[0_4px_14px_rgba(249,115,22,0.35)] disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
