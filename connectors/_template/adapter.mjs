// Code flows only. Each receives { db, runId, offline, args, route } and returns a summary
// object (e.g. { newListings }). Write listings with recordListings / upsertListing so every
// screening rule applies; never submit or send here without going through the gates.
export default {
  // async find({ db, runId, offline, route }) {
  //   return { newListings: 0 };
  // },
  // setup(ctx, config) {}   // optional: runs when the connector loads; use ctx.effect for cleanup
};
