import mongoose from 'mongoose';
import { PROTECTION_LEVELS, SEVERITIES } from '../utils/constants.js';
import { isValidLngLat } from '../utils/geo.js';

const { ObjectId } = mongoose.Schema.Types;

/** A 1.28 km tile somebody wants monitored. `latest` caches the newest scan for fast lists. */
const watchSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 80 },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: {
        type: [Number],
        required: true,
        validate: { validator: isValidLngLat, message: 'Coordinates must be [lng, lat]' },
      },
    },
    autopilot: { type: Boolean, default: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    scanCount: { type: Number, default: 0 },
    lastScannedAt: { type: Date, default: null },
    latest: {
      scan: { type: ObjectId, ref: 'Scan' },
      riskScore: { type: Number, min: 0, max: 100 },
      severity: { type: String, enum: SEVERITIES },
      headline: String,
      place: String,
      protectedArea: { name: String, protectionLevel: { type: String, enum: PROTECTION_LEVELS } },
    },
  },
  { timestamps: true },
);

watchSchema.index({ location: '2dsphere' });
watchSchema.index({ 'latest.riskScore': -1, lastScannedAt: -1 });
watchSchema.index({ autopilot: 1, lastScannedAt: 1 });

export const Watch = mongoose.model('Watch', watchSchema);
