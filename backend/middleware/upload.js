const multer = require('multer');

// Files are kept in memory and streamed straight to Cloudinary (see
// utils/imageStorage.js), so nothing is written to the server's disk. This works
// on hosts with ephemeral filesystems such as Render or Railway.
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    const err = new Error('Only JPG, JPEG, PNG, and WEBP images are allowed');
    err.code = 'INVALID_FILE_TYPE';
    cb(err, false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 4 }
});

module.exports = upload;
