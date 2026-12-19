import { WatchArea } from '../models/WatchArea.js';
import { locateInWatchArea } from '../services/incident.service.js';
import { AppError } from '../utils/AppError.js';
import { toPoint } from '../utils/geo.js';

/** Turns validated { lat, lng, ...rest } into the stored shape { center, ...rest }. */
function toDocument({ lat, lng, ...rest }) {
  return lat === undefined ? rest : { ...rest, center: toPoint(lat, lng) };
}

export async function list(_req, res) {
  const areas = await WatchArea.find().sort({ name: 1 }).lean();
  res.json({ data: areas });
}

export async function create(req, res) {
  const area = await WatchArea.create({ ...toDocument(req.validated.body), createdBy: req.user._id });
  res.status(201).json({ data: area });
}

export async function update(req, res) {
  const area = await WatchArea.findByIdAndUpdate(req.validated.params.id, toDocument(req.validated.body), {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!area) throw AppError.notFound('Watch area not found');
  res.json({ data: area });
}

export async function remove(req, res) {
  const area = await WatchArea.findByIdAndDelete(req.validated.params.id);
  if (!area) throw AppError.notFound('Watch area not found');
  res.status(204).end();
}

/** GET /check?lat=&lng=: which protected area (if any) contains this point. */
export async function check(req, res) {
  const { lat, lng } = req.validated.query;
  const area = await locateInWatchArea(lat, lng);
  res.json({
    data: area && {
      _id: area._id,
      name: area.name,
      type: area.type,
      protectionLevel: area.protectionLevel,
      distanceKm: Math.round((area.distanceM / 1000) * 10) / 10,
    },
  });
}
