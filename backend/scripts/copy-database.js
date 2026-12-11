/* eslint-disable no-console */
// Copies every collection of one MongoDB database into another, e.g. your local
// RentKaro DB into MongoDB Atlas before deploying. Documents keep their _id, so
// all links between users, listings, bookings and chats stay intact.
//
//   TARGET_URI="mongodb+srv://user:pass@cluster.../RentKaro" npm run db:copy
//
// Source defaults to MONGO_URI from backend/.env (your local DB). The target
// must be empty unless you pass --replace (which wipes the target's collections
// first). The source is only read, never modified.
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const SOURCE_URI = process.env.SOURCE_URI || process.env.MONGO_URI;
const TARGET_URI = process.env.TARGET_URI;
const replace = process.argv.includes('--replace');

const hostOf = (uri) => {
  try {
    const u = new URL(uri);
    return `${u.host}${u.pathname}`;
  } catch {
    return '(unparsable URI)';
  }
};

const run = async () => {
  if (!SOURCE_URI || !TARGET_URI) {
    throw new Error('Set TARGET_URI (and optionally SOURCE_URI; defaults to MONGO_URI in backend/.env).');
  }
  if (SOURCE_URI === TARGET_URI) throw new Error('Source and target are the same database.');

  const source = await mongoose.createConnection(SOURCE_URI, { serverSelectionTimeoutMS: 10000 }).asPromise();
  const target = await mongoose.createConnection(TARGET_URI, { serverSelectionTimeoutMS: 15000 }).asPromise();
  console.log(`Source: ${hostOf(SOURCE_URI)}\nTarget: ${hostOf(TARGET_URI)}`);

  const collections = (await source.db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith('system.'));

  for (const name of collections) {
    const existing = await target.db.collection(name).countDocuments();
    if (existing > 0 && !replace) {
      throw new Error(`Target collection "${name}" already has ${existing} documents. Re-run with --replace to overwrite.`);
    }
  }

  for (const name of collections) {
    const docs = await source.db.collection(name).find().toArray();
    if (replace) await target.db.collection(name).deleteMany({});
    if (docs.length > 0) await target.db.collection(name).insertMany(docs, { ordered: true });
    const copied = await target.db.collection(name).countDocuments();
    console.log(`  ${copied === docs.length ? 'ok ' : 'MISMATCH'} ${name.padEnd(14)} ${copied}/${docs.length}`);
  }

  await source.close();
  await target.close();
  console.log('Done. Indexes are created automatically when the backend starts.');
};

run().catch(async (err) => {
  console.error(err.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
