/* eslint-disable no-console */
// One-time migration: moves item photos stored on local disk ("/uploads/...")
// to Cloudinary and rewrites the item's image URLs.
//
//   npm run migrate:images            -> migrate
//   npm run migrate:images -- --dry   -> only report what would change
//
// Old generated demo artwork (uploads/seed-*.svg) is not migrated; it is simply
// dropped from the item (re-run `npm run seed` for the new demo photos).
// Local files are left untouched; delete backend/uploads yourself once happy.
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const connectDB = require('../config/db');
const { getCloudinary } = require('../config/cloudinary');
const { ITEM_FOLDER, UPLOAD_TRANSFORMATION } = require('../utils/imageStorage');
const Item = require('../models/Item');

const uploadsDir = path.join(__dirname, '..', 'uploads');
const dryRun = process.argv.includes('--dry');

const run = async () => {
  const cloudinary = getCloudinary();
  if (!cloudinary && !dryRun) {
    throw new Error('Cloudinary keys are missing in backend/.env (see backend/.env.example).');
  }
  await connectDB();

  const items = await Item.find({ images: { $elemMatch: { $regex: '^/uploads/' } } });
  console.log(`${items.length} item(s) still use local photos.${dryRun ? ' (dry run)' : ''}`);

  let migrated = 0;
  let dropped = 0;
  for (const item of items) {
    const next = [];
    for (const src of item.images) {
      if (!src.startsWith('/uploads/')) {
        next.push(src);
        continue;
      }
      const filename = path.basename(src);
      const filePath = path.join(uploadsDir, filename);
      if (filename.startsWith('seed-') || !fs.existsSync(filePath)) {
        console.log(`  - ${item.title}: dropping ${src} (${filename.startsWith('seed-') ? 'old demo artwork' : 'file missing'})`);
        dropped += 1;
        continue;
      }
      if (dryRun) {
        console.log(`  - ${item.title}: would upload ${src}`);
        next.push(src);
        continue;
      }
      const result = await cloudinary.uploader.upload(filePath, {
        folder: ITEM_FOLDER,
        resource_type: 'image',
        transformation: UPLOAD_TRANSFORMATION
      });
      console.log(`  - ${item.title}: ${src} -> ${result.secure_url}`);
      next.push(result.secure_url);
      migrated += 1;
    }
    if (!dryRun) {
      item.images = next;
      await item.save();
    }
  }

  console.log(
    dryRun
      ? `Dry run: nothing changed. ${dropped} reference(s) would be dropped.`
      : `Done. ${migrated} photo(s) uploaded, ${dropped} dropped.`
  );
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error(err.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
