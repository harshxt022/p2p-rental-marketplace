// Backend origin. Set VITE_API_URL in frontend/.env (or your host's env settings)
// when deploying, e.g. https://rentmate-api.onrender.com — with or without "/api".
const SERVER_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');

export const ASSET_BASE_URL = SERVER_URL;
export const API_BASE_URL = `${SERVER_URL}/api`;

export const CATEGORIES = [
  'Cameras & Optics',
  'Gaming & Consoles',
  'Laptops & Tech',
  'Camping & Outdoors',
  'Power Tools & DIY',
  'Sound & AV',
  'Fitness & Cycles',
  'Other'
];

export const CITIES = [
  'Chandigarh',
  'Mohali',
  'Panchkula',
  'Delhi NCR',
  'Ludhiana',
  'Bangalore',
  'Mumbai'
];

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' }
];

export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const CLOUDINARY_UPLOAD_RE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

// Resolves a stored image path to a displayable URL. Cloudinary images get
// on-the-fly optimisation: best format for the browser (WebP/AVIF), automatic
// quality and, when `width` is given, a resized copy instead of the full original.
export const getImageUrl = (src, width) => {
  if (!src) return '';
  const cloudinary = src.match(CLOUDINARY_UPLOAD_RE);
  if (cloudinary) {
    const transform = ['f_auto', 'q_auto', width ? `c_limit,w_${Math.round(width)}` : null]
      .filter(Boolean)
      .join(',');
    return `${cloudinary[1]}${transform}/${cloudinary[2]}`;
  }
  // Demo photos fall back to Pexels when Cloudinary isn't configured; it resizes via ?w=.
  if (width && src.startsWith('https://images.pexels.com/')) {
    const url = new URL(src);
    url.searchParams.set('w', String(Math.round(width)));
    return url.toString();
  }
  if (src.startsWith('http') || src.startsWith('blob:') || src.startsWith('data:')) {
    return src;
  }
  return `${ASSET_BASE_URL}${src}`;
};

export const formatRating = (user) => {
  if (!user || !user.ratingCount) return 'New';
  return `${(user.ratingSum / user.ratingCount).toFixed(1)} (${user.ratingCount})`;
};
