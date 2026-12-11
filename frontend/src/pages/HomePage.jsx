import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  MapPin,
  Camera,
  Gamepad2,
  Laptop,
  Tent,
  Wrench,
  Speaker,
  Bike,
  LayoutGrid,
  ArrowUpDown,
  X
} from 'lucide-react';
import api, { getErrorMessage, isCancelError } from '../services/api';
import { CATEGORIES, CITIES, SORT_OPTIONS } from '../constants';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import ItemCard from '../components/ItemCard';
import Footer from '../components/Footer';

const CATEGORY_ICONS = {
  'Cameras & Optics': Camera,
  'Gaming & Consoles': Gamepad2,
  'Laptops & Tech': Laptop,
  'Camping & Outdoors': Tent,
  'Power Tools & DIY': Wrench,
  'Sound & AV': Speaker,
  'Fitness & Cycles': Bike,
  Other: LayoutGrid
};

const DEFAULTS = { q: '', category: 'All', city: 'All Cities', sort: 'newest' };

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // The URL is the single source of truth for filters (shareable, back-button friendly).
  const q = searchParams.get('q') || DEFAULTS.q;
  const category = searchParams.get('category') || DEFAULTS.category;
  const city = searchParams.get('city') || DEFAULTS.city;
  const sort = searchParams.get('sort') || DEFAULTS.sort;

  const [qInput, setQInput] = useState(q);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setQInput(q);
  }, [q]);

  const updateFilters = (patch) => {
    const next = { q, category, city, sort, ...patch };
    const params = new URLSearchParams();
    if (next.q.trim()) params.set('q', next.q.trim());
    if (next.category !== DEFAULTS.category) params.set('category', next.category);
    if (next.city !== DEFAULTS.city) params.set('city', next.city);
    if (next.sort !== DEFAULTS.sort) params.set('sort', next.sort);
    setSearchParams(params);
  };

  useEffect(() => {
    // Wait for the session so the feed is fetched once, with the right viewer.
    if (authLoading) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');

    const params = {};
    if (q.trim()) params.q = q.trim();
    if (category !== 'All') params.category = category;
    if (city !== 'All Cities') params.city = city;
    if (sort !== 'newest') params.sort = sort;

    api
      .get('/items', { params, signal: controller.signal })
      .then(({ data }) => setItems(data.items || []))
      .catch((err) => {
        if (isCancelError(err)) return;
        setItems([]);
        setError(getErrorMessage(err, 'Could not load listings.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [q, category, city, sort, user?._id, authLoading, reloadKey]);

  const hasFilters = q || category !== 'All' || city !== 'All Cities';

  const handleHeroSubmit = (e) => {
    e.preventDefault();
    updateFilters({ q: qInput });
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar
        selectedCity={city}
        onCityChange={(nextCity) => updateFilters({ city: nextCity })}
        searchQuery={q}
        onSearchSubmit={(nextQ) => updateFilters({ q: nextQ })}
      />

      <main className="flex-1 pt-20">
        <section className="relative overflow-hidden bg-gradient-to-b from-surface-container-low via-background to-background py-12">
          <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[640px] h-[300px] bg-primary-fixed/30 rounded-full blur-[110px]" />
          <div className="max-w-7xl mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop relative z-10 text-center">
            <h1 className="text-display-mobile md:text-display text-on-surface tracking-tight max-w-3xl mx-auto">
              Why Buy When You Can <span className="text-primary-container">Rent?</span>
            </h1>
            <p className="text-body-lg text-on-surface-variant mt-3 max-w-2xl mx-auto">
              Discover cameras, consoles, camping gear, and tools from verified neighbors near you.
            </p>

            <form
              onSubmit={handleHeroSubmit}
              role="search"
              className="mt-8 max-w-4xl mx-auto bg-surface-container-lowest rounded-2xl md:rounded-full shadow-[0_12px_36px_rgba(41,37,36,0.08)] border border-surface-container p-2 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
            >
              <div className="md:col-span-6 flex items-center gap-2 px-4 py-2">
                <Search className="w-5 h-5 text-primary-container shrink-0" />
                <input
                  type="text"
                  aria-label="Search rentals"
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder="Try 'PS5', 'DSLR', 'Camping Tent'..."
                  className="w-full bg-transparent text-headline-sm text-on-surface placeholder:text-outline focus:outline-none"
                />
                {qInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQInput('');
                      if (q) updateFilters({ q: '' });
                    }}
                    className="p-1 rounded-full text-on-surface-variant hover:bg-surface-container-low"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="hidden md:block w-px h-8 bg-surface-container-highest mx-auto" />

              <div className="md:col-span-3 flex items-center gap-2 px-4 py-2">
                <MapPin className="w-5 h-5 text-secondary shrink-0" />
                <select
                  aria-label="City"
                  value={city}
                  onChange={(e) => updateFilters({ city: e.target.value, q: qInput })}
                  className="w-full bg-transparent text-headline-sm text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="All Cities">All Cities</option>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full h-12 rounded-full bg-primary-container text-on-primary text-headline-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(249,115,22,0.35)] hover:brightness-95 transition-all"
                >
                  <Search className="w-4 h-4" />
                  <span>Search</span>
                </button>
              </div>
            </form>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-6">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => updateFilters({ category: 'All' })}
              className={`px-4 py-2 rounded-full text-label-md whitespace-nowrap border transition-all ${
                category === 'All'
                  ? 'bg-primary-fixed text-primary border-primary-container'
                  : 'bg-surface-container-lowest text-on-surface-variant border-surface-container hover:text-on-surface'
              }`}
            >
              All Categories
            </button>
            {CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat] || LayoutGrid;
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFilters({ category: cat })}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-label-md whitespace-nowrap border transition-all ${
                    active
                      ? 'bg-primary-fixed text-primary border-primary-container'
                      : 'bg-surface-container-lowest text-on-surface-variant border-surface-container hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="w-full py-8 bg-surface-container-low">
          <div className="max-w-7xl mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop">
            <div className="flex flex-col gap-4 mb-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <span className="text-label-sm uppercase tracking-wider text-primary-container">
                    Local Gear Near You
                  </span>
                  <h2 className="text-headline-lg text-on-surface mt-0.5">Available Rentals</h2>
                  <p className="text-body-sm text-on-surface-variant mt-0.5">
                    {loading
                      ? 'Loading listings...'
                      : `${items.length} ${items.length === 1 ? 'listing' : 'listings'}${
                          q ? ` for "${q}"` : ''
                        }`}
                    {hasFilters && !loading && (
                      <button
                        type="button"
                        onClick={() => setSearchParams(sort !== 'newest' ? { sort } : {})}
                        className="ml-2 text-primary hover:underline"
                      >
                        Clear filters
                      </button>
                    )}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 self-start sm:self-auto bg-surface-container-lowest rounded-full px-3.5 py-2 border border-surface-container">
                  <ArrowUpDown className="w-4 h-4 text-on-surface-variant" />
                  <span className="sr-only">Sort by</span>
                  <select
                    value={sort}
                    onChange={(e) => updateFilters({ sort: e.target.value })}
                    className="bg-transparent text-label-md text-on-surface focus:outline-none cursor-pointer"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {['All Cities', ...CITIES].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={city === c}
                    onClick={() => updateFilters({ city: c })}
                    className={`px-3.5 py-1.5 rounded-full text-label-md whitespace-nowrap transition-all ${
                      city === c
                        ? 'bg-primary-container text-on-primary shadow-sm'
                        : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="h-80 rounded-2xl bg-surface-container-lowest animate-pulse border border-surface-container"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-12 text-center">
                <p className="text-headline-md text-on-surface">Couldn't load rentals</p>
                <p className="text-body-md text-on-surface-variant mt-1">{error}</p>
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="mt-4 px-5 py-2 rounded-full bg-primary-container text-on-primary text-label-md"
                >
                  Try again
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-container p-12 text-center">
                <p className="text-headline-md text-on-surface">No rentals found</p>
                <p className="text-body-md text-on-surface-variant mt-1">
                  {hasFilters
                    ? 'Try a different search, city or category.'
                    : 'Nothing is listed yet. Be the first to rent out your gear!'}
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => setSearchParams({})}
                    className="mt-4 px-5 py-2 rounded-full border border-outline-variant bg-surface-container-lowest text-label-md text-on-surface hover:bg-primary-fixed/40"
                  >
                    Clear all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {items.map((item) => (
                  <ItemCard key={item._id} item={item} />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
