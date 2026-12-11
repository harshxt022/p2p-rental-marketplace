const cloudinary = require('cloudinary').v2;

// Accepts either the three separate keys or the single CLOUDINARY_URL
// ("cloudinary://<api_key>:<api_secret>@<cloud_name>") shown in the Cloudinary console.
const readCredentials = () => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_URL } = process.env;
  if (CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET) {
    return {
      cloud_name: CLOUDINARY_CLOUD_NAME.trim(),
      api_key: CLOUDINARY_API_KEY.trim(),
      api_secret: CLOUDINARY_API_SECRET.trim()
    };
  }
  if (CLOUDINARY_URL) {
    try {
      const url = new URL(CLOUDINARY_URL.trim());
      if (url.protocol === 'cloudinary:' && url.hostname && url.username && url.password) {
        return {
          cloud_name: url.hostname,
          api_key: decodeURIComponent(url.username),
          api_secret: decodeURIComponent(url.password)
        };
      }
    } catch {
      // fall through: malformed URL counts as "not configured"
    }
  }
  return null;
};

const isCloudinaryConfigured = () => Boolean(readCredentials());

const getCloudName = () => readCredentials()?.cloud_name || '';

// Returns a configured SDK instance, or null when keys are missing.
const getCloudinary = () => {
  const credentials = readCredentials();
  if (!credentials) return null;
  cloudinary.config({ ...credentials, secure: true });
  return cloudinary;
};

module.exports = { getCloudinary, getCloudName, isCloudinaryConfigured };
