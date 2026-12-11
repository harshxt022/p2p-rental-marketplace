const mongoose = require('mongoose');

const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  // Build the indexes declared on the models (unique review per booking, query indexes, ...).
  await Promise.all(
    Object.values(mongoose.models).map((model) =>
      model.createIndexes().catch((err) => {
        console.warn(`Index build skipped for ${model.modelName}: ${err.message}`);
      })
    )
  );
};

module.exports = connectDB;
