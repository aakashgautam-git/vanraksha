/**
 * Demo data: two officers (PIN sign-in), two citizens, seven watch areas and a set of
 * incidents at different stages. Incidents are created through the real
 * services, so their priority scores come from the same rules as live data,
 * then backdated so the dashboard has a history.
 *
 *   npm run seed            # wipe and re-seed
 */
import { pathToFileURL } from 'node:url';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Incident } from '../models/Incident.js';
import { hashPin, User } from '../models/User.js';
import { Scan } from '../models/Scan.js';
import { Watch } from '../models/Watch.js';
import { WatchArea } from '../models/WatchArea.js';
import { changeStatus, createIncident } from '../services/incident.service.js';
import { ensureDutyOfficer } from '../services/officer.service.js';
import { runScan } from '../services/scan.service.js';
import { toPoint } from '../utils/geo.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const DEMO_USERS = [
  // Officers sign in with a PIN only; citizens with email + password.
  { key: 'meera', name: 'Meera Nair', pin: '2468', role: 'ranger' },
  { key: 'arjun', name: 'Arjun Rao', pin: '1357', role: 'ranger' },
  { key: 'priya', name: 'Priya Shetty', email: 'citizen@vanraksha.in', password: 'Citizen@123', role: 'citizen' },
  { key: 'ravi', name: 'Ravi Kumar', email: 'ravi@vanraksha.in', password: 'Citizen@123', role: 'citizen' },
];

// Centres and radii are rough approximations of the real parks, for demo purposes.
const AREAS = [
  ['Bandipur Tiger Reserve', 'tiger_reserve', 'strict', 'Karnataka', 11.66, 76.63, 20],
  ['Nagarhole National Park', 'national_park', 'strict', 'Karnataka', 12.04, 76.13, 18],
  ['Kudremukh National Park', 'national_park', 'strict', 'Karnataka', 13.25, 75.25, 15],
  ['Bhadra Wildlife Sanctuary', 'wildlife_sanctuary', 'strict', 'Karnataka', 13.55, 75.65, 15],
  ['Silent Valley National Park', 'national_park', 'strict', 'Kerala', 11.08, 76.44, 9],
  ['Sandur Reserve Forest', 'reserve_forest', 'moderate', 'Karnataka', 15.08, 76.55, 12],
  ['Kodagu Community Forests', 'community_forest', 'moderate', 'Karnataka', 12.42, 75.74, 10],
];

// [title, category, lat, lng, ha, final status, days ago, reporter, place, description]
const INCIDENTS = [
  ['Fresh tree stumps near Moolehole range road', 'illegal_logging', 11.7, 76.6, 1.5, 'dispatched', 1.2, 'priya', 'Moolehole range',
    'About twenty freshly cut stumps next to the range road, sawdust still wet. Tyre marks from a heavy vehicle lead towards the state highway.'],
  ['Chainsaw sounds heard at dawn', 'illegal_logging', 11.703, 76.603, 0, 'reported', 0.6, 'ravi', 'Moolehole range',
    'Heard at least two chainsaws running for about forty minutes around 5:30 am from inside the forest, east of the road.'],
  ['Smoke and flames on the hillside', 'fire', 11.62, 76.68, 8, 'under_review', 0.2, 'ravi', 'Gopalaswamy Betta slopes',
    'Thick white smoke and visible flames on the southern slope, spreading uphill with the wind. Dry grass all around.'],
  ['Truck loading teak logs at night', 'illegal_logging', 12.0, 76.1, 0.5, 'resolved', 9, 'priya', 'Kutta border',
    'Saw a lorry without number plates being loaded with teak logs at 11 pm. Around six people, two torches, no forest department vehicle nearby.'],
  ['Snare traps found along the stream', 'poaching', 12.08, 76.18, 0, 'reported', 2, 'ravi', 'Nagarhole river bank',
    'Found four wire snares tied to saplings along the stream path used by deer. Removed one, left the rest and marked the trees with cloth.'],
  ['Excavators expanding pit beyond the fence', 'mining', 15.1, 76.52, 6, 'dispatched', 3, 'priya', 'Sandur ridge',
    'Two excavators are digging outside the fenced lease boundary. Red dust covers the trees on the slope below and a new pit has opened.'],
  ['New haul road cut through scrub forest', 'mining', 15.05, 76.6, 2, 'reported', 1, 'ravi', 'Sandur east',
    'A new dirt road about 8 m wide has been bulldozed through the scrub forest in the last week, connecting to the mining area.'],
  ['Fencing erected inside forest land', 'encroachment', 12.4, 75.7, 1.2, 'under_review', 4, 'priya', 'Near Virajpet',
    'Barbed-wire fencing with concrete posts has appeared around a patch of forest, and some undergrowth has been burned inside it.'],
  ['Plastic waste dumped near the check dam', 'dumping', 12.3, 76.65, 0.05, 'resolved', 12, 'ravi', 'Outskirts of Mysuru',
    'Several truckloads of mixed plastic and construction waste dumped beside the check dam at the forest edge. Cattle are eating from it.'],
  ['Ground fire spreading in grassland', 'fire', 13.22, 75.28, 3, 'resolved', 6, 'priya', 'Kudremukh grasslands',
    'Low ground fire moving across the shola grassland towards the forest patch. No one around, smoke visible from the main road.'],
  ['Sandalwood tree cut and removed', 'illegal_logging', 11.09, 76.45, 0.1, 'reported', 0.1, 'ravi', 'Silent Valley buffer',
    'A mature sandalwood tree was cut at the base and the heartwood removed. Only branches and bark left behind, cut looks very recent.'],
  ['Suspicious camp with lights deep inside forest', 'poaching', 13.55, 75.62, 0, 'rejected', 8, 'priya', 'Bhadra interior',
    'Saw a small camp with lights and a fire deep inside the sanctuary late at night. Three or four people, could not see what they carried.'],
  ['Clearing for coffee expansion', 'encroachment', 12.45, 75.78, 3, 'reported', 5, 'ravi', 'Kodagu estate edge',
    'Forest next to a coffee estate is being cleared: understorey removed and young coffee plants already planted in rows under the remaining trees.'],
  ['Crop residue fire spreading to forest edge', 'fire', 12.95, 76.2, 0.8, 'rejected', 10, 'priya', 'Near Hunsur',
    'Farmers burning crop residue next to the forest; flames reached the boundary trees and smoke is drifting into the forest.'],
  ['Quarry blasting near the reserve boundary', 'mining', 15.2, 76.4, 1, 'under_review', 7, 'ravi', 'North of Sandur',
    'Regular blasting from a stone quarry close to the reserve boundary. Cracks in a nearby well and wildlife no longer seen at the waterhole.'],
  ['Logs floating downstream after rain', 'illegal_logging', 13.28, 75.2, 0, 'dispatched', 2, 'priya', 'Bhadra river source',
    'After last night\'s rain, a number of sawn logs are floating down the river from upstream. They look cut, not fallen trees.'],
  ['Elephant carcass found, tusks missing', 'poaching', 11.68, 76.62, 0, 'resolved', 13, 'ravi', 'Bandipur core',
    'Found the carcass of a male elephant about 200 m off the safari track, tusks removed. Strong smell, probably a few days old.'],
];

// Tiles on the watchlist: [name, lat, lng, autopilot]. Hasdeo Arand and Sandur are real mining frontiers.
const WATCHES = [
  ['Hasdeo Arand coal block', 22.8538, 82.7639, true],
  ['Sandur iron-ore ridge', 15.1, 76.52, true],
  ['Moolehole range road', 11.7, 76.6, true],
  ['Nagarhole, Kutta border', 12.0, 76.1, true],
  ['Kodagu estate edge', 12.45, 75.78, true],
  ['Kudremukh grasslands', 13.22, 75.28, false],
  ['Silent Valley buffer', 11.09, 76.45, true],
];

// Steps taken from "reported" to reach each final status, with a note and hours after the previous step.
const PATHS = {
  reported: [],
  under_review: [['under_review', 'Report reviewed, checking with the beat forester', 3]],
  dispatched: [
    ['under_review', 'Report reviewed, location confirmed on the map', 2],
    ['dispatched', 'Patrol team leaving now', 1.5],
  ],
  resolved: [
    ['under_review', 'Report reviewed and prioritised', 4],
    ['dispatched', 'Field team assigned', 2],
    ['resolved', 'Verified on site. Case registered and evidence collected for the range office.', 30],
  ],
  rejected: [
    ['under_review', 'Report reviewed', 5],
    ['rejected', 'Checked in the field: activity was authorised / not a forest offence.', 20],
  ],
};

export async function seedDatabase({ reset = true } = {}) {
  if (!reset && (await User.estimatedDocumentCount()) > 0) {
    console.log('[seed] Data already present, skipping');
    return;
  }
  await Promise.all(
    [User, WatchArea, Incident, Watch, Scan].map((model) => model.deleteMany({})),
  );

  const users = {};
  for (const { key, pin, ...fields } of DEMO_USERS) {
    users[key] = await User.create(pin ? { ...fields, pinHash: hashPin(pin) } : fields);
  }

  await WatchArea.insertMany(
    AREAS.map(([name, type, protectionLevel, state, lat, lng, radiusKm]) => ({
      name,
      type,
      protectionLevel,
      state,
      radiusKm,
      center: toPoint(lat, lng),
      createdBy: users.meera._id,
    })),
  );
  await Promise.all([WatchArea, Incident, Watch, Scan].map((model) => model.syncIndexes()));

  const now = Date.now();
  // Oldest first, so "nearby report" corroboration builds up as it would in real life.
  const ordered = [...INCIDENTS].sort((a, b) => b[6] - a[6]);

  for (const [i, row] of ordered.entries()) {
    const [title, category, lat, lng, estimatedAreaHa, finalStatus, daysAgo, reporterKey, locationName, description] = row;
    const ranger = i % 2 === 0 ? users.meera : users.arjun;

    const created = await createIncident(
      { title, category, lat, lng, estimatedAreaHa, locationName, description },
      users[reporterKey],
    );
    for (const [status, note] of PATHS[finalStatus]) {
      await changeStatus(created._id, { status, note }, ranger);
    }

    // Backdate the creation time and each timeline step.
    const doc = await Incident.findById(created._id).lean();
    let t = now - daysAgo * DAY;
    const createdAt = new Date(t);
    const timeline = doc.timeline.map((entry, idx) => {
      if (idx > 0) t = Math.min(t + PATHS[finalStatus][idx - 1][2] * HOUR, now - 5 * 60 * 1000);
      return { ...entry, at: new Date(t) };
    });
    await Incident.collection.updateOne(
      { _id: doc._id },
      {
        $set: {
          createdAt,
          updatedAt: timeline.at(-1).at,
          timeline,
          firstResponseAt: timeline[1]?.at ?? null,
          resolvedAt: ['resolved', 'rejected'].includes(finalStatus) ? timeline.at(-1).at : null,
        },
      },
    );
  }

  // Watched tiles get a real first scan (live Sentinel-1/2 and public data when reachable).
  // Two at a time, so the free imagery service isn't flooded with requests.
  console.log(`[seed] Scanning ${WATCHES.length} watched areas with live satellite data (about a minute)…`);
  const queue = [...WATCHES];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, lat, lng, autopilot] = next;
      const watch = await Watch.create({ name, autopilot, location: toPoint(lat, lng), createdBy: users.meera._id });
      const scan = await runScan(watch, { trigger: 'create', user: users.meera });
      console.log(`[seed]   ${name}: ${scan.riskScore} (${scan.headline})`);
    }
  };
  await Promise.all([worker(), worker()]);

  console.log(
    `[seed] Created ${DEMO_USERS.length} users, ${AREAS.length} protected areas, ${INCIDENTS.length} incidents, ${WATCHES.length} watched areas`,
  );
  await ensureDutyOfficer();
  console.log('[seed] Officer sign-in: PIN 2468 (Meera Nair) or 1357 (Arjun Rao)');
  console.log('[seed] Citizen sign-in: citizen@vanraksha.in / Citizen@123');
}

// Run directly: `node src/seed/seed.js`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDB(env.mongoUri);
    await seedDatabase({ reset: true });
  } catch (err) {
    console.error('[seed] Failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}
