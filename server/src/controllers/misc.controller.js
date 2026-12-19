import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { getOverview } from '../services/stats.service.js';

export async function overview(_req, res) {
  res.json({ data: await getOverview() });
}

export async function listRangers(_req, res) {
  const rangers = await User.find({ role: 'ranger' }).select('name email').sort({ name: 1 }).lean();
  res.json({ data: rangers });
}

export function health(_req, res) {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    data: { status: dbUp ? 'ok' : 'degraded', database: dbUp ? 'connected' : 'disconnected', uptimeS: Math.round(process.uptime()) },
  });
}
