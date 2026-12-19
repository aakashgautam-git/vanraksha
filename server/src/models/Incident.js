import mongoose from 'mongoose';
import { CATEGORIES, PROTECTION_LEVELS, SEVERITIES } from '../utils/constants.js';
import { isValidLngLat } from '../utils/geo.js';
import { STATUSES } from '../services/workflow.service.js';

const { ObjectId } = mongoose.Schema.Types;

const timelineEntrySchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['created', 'status_change', 'note'], required: true },
    status: { type: String, enum: STATUSES },
    note: { type: String, trim: true, maxlength: 1000 },
    by: { type: ObjectId, ref: 'User' },
    // Snapshot of the author's name so the history stays readable if a user is removed.
    byName: { type: String },
    byRole: { type: String },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const priorityFactorSchema = new mongoose.Schema(
  { label: { type: String, required: true }, points: { type: Number, required: true } },
  { _id: false },
);

const incidentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 2000 },
    category: { type: String, enum: CATEGORIES, required: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: {
        type: [Number],
        required: true,
        validate: { validator: isValidLngLat, message: 'Coordinates must be [lng, lat]' },
      },
    },
    locationName: { type: String, trim: true, maxlength: 120 },
    estimatedAreaHa: { type: Number, min: 0, max: 10_000, default: 0 },
    photoUrl: { type: String },

    // Derived when the report is filed (see incident.service.js).
    priorityScore: { type: Number, min: 0, max: 100, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    priorityFactors: { type: [priorityFactorSchema], default: [] },
    watchArea: {
      id: { type: ObjectId, ref: 'WatchArea' },
      name: String,
      protectionLevel: { type: String, enum: PROTECTION_LEVELS },
    },

    status: { type: String, enum: STATUSES, default: 'reported' },
    reporter: { type: ObjectId, ref: 'User', required: true },
    assignedTo: { type: ObjectId, ref: 'User', default: null },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    timeline: { type: [timelineEntrySchema], default: [] },
  },
  { timestamps: true },
);

incidentSchema.index({ location: '2dsphere' });
incidentSchema.index({ status: 1, priorityScore: -1, createdAt: -1 });
incidentSchema.index({ reporter: 1, createdAt: -1 });
incidentSchema.index({ assignedTo: 1, status: 1 });

export const Incident = mongoose.model('Incident', incidentSchema);
