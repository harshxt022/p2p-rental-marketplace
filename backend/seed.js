const path = require('path');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '.env') });

const connectDB = require('./config/db');
const { getCloudinary } = require('./config/cloudinary');
const { SEED_FOLDER, UPLOAD_TRANSFORMATION } = require('./utils/imageStorage');
const User = require('./models/User');
const Item = require('./models/Item');
const Booking = require('./models/Booking');
const Conversation = require('./models/Conversation');
const Message = require('./models/Message');
const Review = require('./models/Review');
const Notification = require('./models/Notification');

// Real product photos from Pexels (free to use, no attribution required:
// https://www.pexels.com/license/). Each photo was checked to match its listing;
// photo pages are noted for credit.
const pexels = (id) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;

const SEED_PHOTOS = {
  ps5: [
    pexels(5961216), // pexels.com/photo/a-white-game-console-5961216
    pexels(17103032) // pexels.com/photo/man-hand-holding-playstation-controller-17103032
  ],
  dslr: [
    pexels(30758148), // pexels.com/photo/sony-fx3-camera-with-samyang-lens-on-orange-background-30758148
    pexels(3069870) // pexels.com/photo/black-sony-alpha-7s-ii-dslr-camera-3069870
  ],
  tent: [
    pexels(5113973), // pexels.com/photo/camping-tents-in-near-the-mountain-5113973
    pexels(4268158) // pexels.com/photo/camping-tents-on-mountain-slope-in-countryside-4268158
  ],
  macbook: [
    pexels(812264), // pexels.com/photo/photo-of-a-macbook-air-812264
    pexels(943596) // pexels.com/photo/close-up-photography-of-macbook-air-943596
  ],
  drill: [
    pexels(30413428) // pexels.com/photo/close-up-of-power-drills-on-a-workbench-30413428
  ],
  headphones: [
    pexels(33174697) // pexels.com/photo/black-over-ear-headphones-on-wooden-background-33174697
  ],
  ebike: [
    pexels(8811560), // pexels.com/photo/a-black-bicycle-parked-on-the-street-8811560
    pexels(9538575) // pexels.com/photo/black-city-bike-parked-beside-white-wall-9538575
  ],
  projector: [
    pexels(6062806), // pexels.com/photo/a-white-projector-6062806
    pexels(34786572) // pexels.com/photo/cozy-outdoor-movie-night-setup-with-projector-screen-34786572
  ]
};

const DEMO_USERS = [
  {
    name: 'Rahul Sharma',
    email: 'rahul@demo.com',
    phone: '9876543210',
    city: 'Chandigarh',
    isVerified: true,
    ratingSum: 24,
    ratingCount: 5
  },
  {
    name: 'Priya Nair',
    email: 'priya@demo.com',
    phone: '9876501234',
    city: 'Mohali',
    isVerified: true,
    ratingSum: 19,
    ratingCount: 4
  }
];

// Each owner gets 4 listings, so either demo account sees a full row of the
// other's gear on the home page.
const DEMO_ITEMS = [
  {
    owner: 'priya@demo.com',
    photos: 'ps5',
    title: 'PlayStation 5 + 2 Controllers',
    description: 'PS5 Disc Edition with two DualSense wireless controllers, HDMI 2.1 cable, FIFA 24 and God of War Ragnarok.',
    category: 'Gaming & Consoles',
    city: 'Mohali',
    dailyRate: 500,
    securityDeposit: 3000
  },
  {
    owner: 'rahul@demo.com',
    photos: 'dslr',
    title: 'Sony Alpha DSLR Camera Kit',
    description: 'Full-frame Sony DSLR camera with 28-70mm zoom lens, two batteries, 64GB SD card, and padded carry bag.',
    category: 'Cameras & Optics',
    city: 'Chandigarh',
    dailyRate: 1200,
    securityDeposit: 5000
  },
  {
    owner: 'rahul@demo.com',
    photos: 'tent',
    title: 'Quechua 4-Person Camping Tent',
    description: 'Waterproof dome camping tent with rainfly, ground tarp, and 2 sleeping mats. Ideal for weekend treks.',
    category: 'Camping & Outdoors',
    city: 'Panchkula',
    dailyRate: 350,
    securityDeposit: 1000
  },
  {
    owner: 'priya@demo.com',
    photos: 'macbook',
    title: 'MacBook Air M2 16GB / 512GB',
    description: 'Mint condition MacBook Air M2 with charger and USB-C hub for editing, travel, or client presentations.',
    category: 'Laptops & Tech',
    city: 'Delhi NCR',
    dailyRate: 900,
    securityDeposit: 6000
  },
  {
    owner: 'rahul@demo.com',
    photos: 'drill',
    title: 'Bosch 18V Cordless Drill & Bit Set',
    description: 'Heavy-duty cordless drill driver with dual lithium batteries, fast charger, and 40-piece bit kit.',
    category: 'Power Tools & DIY',
    city: 'Ludhiana',
    dailyRate: 250,
    securityDeposit: 800
  },
  {
    owner: 'priya@demo.com',
    photos: 'headphones',
    title: 'Sony WH-1000XM5 ANC Headphones',
    description: 'Active noise cancelling wireless headphones with 30-hour battery life, hard case, and flight adapter.',
    category: 'Sound & AV',
    city: 'Chandigarh',
    dailyRate: 200,
    securityDeposit: 1200
  },
  {
    owner: 'rahul@demo.com',
    photos: 'ebike',
    title: 'Fat-Tyre Electric Bike (E-Bike)',
    description: 'Pedal-assist fat-tyre e-bike with up to 50 km range per charge. Helmet, lock and charger included for multi-day rentals.',
    category: 'Fitness & Cycles',
    city: 'Bangalore',
    dailyRate: 600,
    securityDeposit: 4000
  },
  {
    owner: 'priya@demo.com',
    photos: 'projector',
    title: 'BenQ Full-HD Home Projector + 100" Screen',
    description: 'BenQ 1080p home cinema projector with a 100-inch pull-down screen, HDMI cable and a portable speaker. Perfect for movie nights and presentations.',
    category: 'Sound & AV',
    city: 'Mumbai',
    dailyRate: 700,
    securityDeposit: 5000
  }
];

// Uploads the demo photos to Cloudinary into the "rentmate/seed" folder under
// fixed names, so re-seeding overwrites instead of piling up duplicates. Without
// Cloudinary keys, or if an upload fails, the Pexels URL is used directly.
const resolveSeedPhotos = async () => {
  const cloudinary = getCloudinary();
  if (!cloudinary) {
    console.warn('Cloudinary not configured: seed items will use Pexels image URLs directly.');
  }
  let uploaded = 0;
  const entries = await Promise.all(
    Object.entries(SEED_PHOTOS).map(async ([key, urls]) => {
      const resolved = await Promise.all(
        urls.map(async (url, idx) => {
          if (!cloudinary) return url;
          try {
            const result = await cloudinary.uploader.upload(url, {
              folder: SEED_FOLDER,
              public_id: `${key}-${idx + 1}`,
              overwrite: true,
              invalidate: true,
              resource_type: 'image',
              transformation: UPLOAD_TRANSFORMATION
            });
            uploaded += 1;
            return result.secure_url;
          } catch (err) {
            const reason = err?.error?.message || err?.message || 'unknown error';
            console.warn(`Cloudinary upload failed for ${key}-${idx + 1} (${reason}); using Pexels URL.`);
            return url;
          }
        })
      );
      return [key, resolved];
    })
  );
  if (cloudinary) console.log(`Uploaded ${uploaded} demo photos to Cloudinary (folder ${SEED_FOLDER}).`);
  return Object.fromEntries(entries);
};

// `npm run seed:photos`: gives the demo listings their photos and adds any demo
// listing that is missing. Never deletes users, listings, bookings or chats.
const refreshDemoCatalog = async (photos) => {
  const owners = await User.find({ email: { $in: DEMO_USERS.map((u) => u.email) } }).select('_id email');
  const ownerId = (email) => owners.find((u) => u.email === email)?._id;
  let updated = 0;
  let added = 0;
  for (const { owner, photos: key, ...fields } of DEMO_ITEMS) {
    const result = await Item.updateMany({ title: fields.title }, { $set: { images: photos[key] } });
    if (result.matchedCount > 0) {
      updated += result.matchedCount;
      console.log(`  photos updated: ${fields.title}`);
    } else if (ownerId(owner)) {
      await Item.create({ ...fields, owner: ownerId(owner), images: photos[key] });
      added += 1;
      console.log(`  listing added:  ${fields.title}`);
    } else {
      console.log(`  skipped (demo owner ${owner} not found): ${fields.title}`);
    }
  }
  console.log(`Done: ${updated} demo listing(s) updated, ${added} added. Nothing was deleted.`);
};

const seed = async () => {
  await connectDB();

  // Upload photos before wiping data, so a slow or failed upload never leaves an empty DB.
  const photos = await resolveSeedPhotos();

  if (process.argv.includes('--photos-only')) {
    await refreshDemoCatalog(photos);
    await mongoose.disconnect();
    return;
  }

  await Promise.all([
    Review.deleteMany({}),
    Notification.deleteMany({}),
    Message.deleteMany({}),
    Conversation.deleteMany({}),
    Booking.deleteMany({}),
    Item.deleteMany({}),
    User.deleteMany({})
  ]);

  const hashedPassword = await bcrypt.hash('123456', 10);
  const users = await User.create(DEMO_USERS.map((u) => ({ ...u, password: hashedPassword })));
  const ownerId = (email) => users.find((u) => u.email === email)._id;

  await Item.create(
    DEMO_ITEMS.map(({ owner, photos: key, ...fields }) => ({
      ...fields,
      owner: ownerId(owner),
      images: photos[key]
    }))
  );

  console.log(`Seed completed: ${users.length} demo users and ${DEMO_ITEMS.length} items created.`);
  await mongoose.disconnect();
};

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
