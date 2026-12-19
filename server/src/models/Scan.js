import mongoose from 'mongoose';
import { SEVERITIES } from '../utils/constants.js';

const { ObjectId, Mixed } = mongoose.Schema.Types;

/**
 * One assessment of a watched tile. `sources` holds each provider's result as
 * { status: 'ok' | 'unavailable' | 'disabled', data?, error? }. It is stored
 * as Mixed because third-party payloads evolve independently of our schema;
 * the score itself only depends on the typed fields below.
 */
const scanSchema = new mongoose.Schema(
  {
    watch: { type: ObjectId, ref: 'Watch', required: true },
    trigger: { type: String, enum: ['create', 'manual', 'autopilot'], required: true },
    triggeredBy: { type: ObjectId, ref: 'User', default: null },
    tile: { west: Number, south: Number, east: Number, north: Number },
    riskScore: { type: Number, min: 0, max: 100, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    headline: String,
    factors: [{ _id: false, label: String, points: Number, kind: String }],
    context: {
      protectedArea: { name: String, protectionLevel: String, type: { type: String } },
      incidents: {
        total: Number,
        open: Number,
        confirmed: Number,
        recent: [{ _id: false, id: ObjectId, title: String, category: String, status: String }],
      },
    },
    sources: { type: Mixed, default: {} },
    durationMs: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

scanSchema.index({ watch: 1, createdAt: -1 });

export const Scan = mongoose.model('Scan', scanSchema);
