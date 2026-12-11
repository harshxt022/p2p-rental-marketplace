const fs = require('fs');
const path = require('path');
const { getCloudinary, getCloudName } = require('../config/cloudinary');
const { HttpError } = require('./http');

const ITEM_FOLDER = 'rentmate/items';
// Shared demo artwork uploaded by seed.js; never deleted when an item changes.
const SEED_FOLDER = 'rentmate/seed';
// Large originals are downscaled on upload to keep storage and bandwidth low.
const UPLOAD_TRANSFORMATION = [{ width: 1600, height: 1600, crop: 'limit' }];
const legacyUploadsDir = path.join(__dirname, '..', 'uploads');

const CLOUDINARY_URL_RE =
  /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i;

// "https://res.cloudinary.com/demo/image/upload/v17/rentmate/items/abc.jpg"
//   -> { cloudName: 'demo', publicId: 'rentmate/items/abc' }
const parseCloudinaryUrl = (url) => {
  if (typeof url !== 'string') return null;
  const match = url.match(CLOUDINARY_URL_RE);
  return match ? { cloudName: match[1], publicId: match[2] } : null;
};

const uploadBuffer = (cloudinary, file, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image', transformation: UPLOAD_TRANSFORMATION },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(file.buffer);
  });

// Best-effort cleanup; never throws. Handles Cloudinary URLs from this account
// and legacy "/uploads/..." files from the old local-disk storage.
const deleteImages = (urls = []) => {
  const cloudinary = getCloudinary();
  const ownCloud = getCloudName();
  urls.forEach((url) => {
    const parsed = parseCloudinaryUrl(url);
    if (parsed) {
      if (!cloudinary || parsed.cloudName !== ownCloud) return;
      if (parsed.publicId.startsWith(`${SEED_FOLDER}/`)) return;
      cloudinary.uploader
        .destroy(parsed.publicId, { resource_type: 'image', invalidate: true })
        .catch((err) => console.warn(`Cloudinary delete failed for ${parsed.publicId}: ${err.message}`));
      return;
    }
    if (typeof url === 'string' && url.startsWith('/uploads/')) {
      const filename = path.basename(url);
      if (!filename || filename.startsWith('seed-')) return;
      fs.unlink(path.join(legacyUploadsDir, filename), () => {});
    }
  });
};

// Uploads multer memory-storage files to Cloudinary and returns their HTTPS URLs.
// All-or-nothing: if any upload fails, the ones that succeeded are removed again.
const uploadItemImages = async (files = []) => {
  if (!files || files.length === 0) return [];
  const cloudinary = getCloudinary();
  if (!cloudinary) {
    throw new HttpError(
      503,
      'Photo uploads are not configured on the server (missing Cloudinary keys in backend/.env).'
    );
  }

  const results = await Promise.allSettled(files.map((file) => uploadBuffer(cloudinary, file, ITEM_FOLDER)));
  const uploaded = results.filter((r) => r.status === 'fulfilled').map((r) => r.value.secure_url);
  const failure = results.find((r) => r.status === 'rejected');
  if (failure) {
    deleteImages(uploaded);
    const reason = failure.reason?.error?.message || failure.reason?.message || 'unknown error';
    throw new HttpError(502, `Photo upload to Cloudinary failed: ${reason}`);
  }
  return uploaded;
};

module.exports = {
  ITEM_FOLDER,
  SEED_FOLDER,
  UPLOAD_TRANSFORMATION,
  parseCloudinaryUrl,
  uploadItemImages,
  deleteImages
};
