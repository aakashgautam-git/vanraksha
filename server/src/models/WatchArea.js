import mongoose from 'mongoose';
import { AREA_TYPES, MAX_AREA_RADIUS_KM, PROTECTION_LEVELS } from '../utils/constants.js';
import { isValidLngLat } from '../utils/geo.js';

/**
 * A protected or watched forest area, modelled as a circle (centre + radius).
 * Circles keep the geometry simple to draw, store and query; see README
 * "Known limitations" for why real boundaries would be polygons.
 */
const watchAreaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 100 },
    type: { type: String, enum: AREA_TYPES, required: true },
    protectionLevel: { type: String, enum: PROTECTION_LEVELS, required: true },
    state: { type: String, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500 },
    center: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: {
        type: [Number],
        required: true,
        validate: { validator: isValidLngLat, message: 'Coordinates must be [lng, lat]' },
      },
    },
    radiusKm: { type: Number, required: true, min: 0.1, max: MAX_AREA_RADIUS_KM },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

watchAreaSchema.index({ center: '2dsphere' });

/**
 * Returns every area whose circle contains the point, strictest protection
 * first, then nearest centre first. Each result carries `distanceM`.
 */
watchAreaSchema.statics.findContaining = async function findContaining(lat, lng) {
  const areas = await this.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceM',
        maxDistance: MAX_AREA_RADIUS_KM * 1000,
        spherical: true,
      },
    },
    { $match: { $expr: { $lte: ['$distanceM', { $multiply: ['$radiusKm', 1000] }] } } },
  ]);

  const rank = (area) => PROTECTION_LEVELS.indexOf(area.protectionLevel);
  return areas.sort((a, b) => rank(a) - rank(b) || a.distanceM - b.distanceM);
};

export const WatchArea = mongoose.model('WatchArea', watchAreaSchema);
