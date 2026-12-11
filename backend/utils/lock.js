// Minimal per-key async mutex. Serialises critical sections (e.g. "check for
// overlapping bookings, then approve") for the same key inside this process so
// two concurrent requests cannot both pass the check.
const chains = new Map();

const withLock = async (key, fn) => {
  const previous = chains.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  chains.set(key, tail);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (chains.get(key) === tail) {
      chains.delete(key);
    }
  }
};

module.exports = { withLock };
