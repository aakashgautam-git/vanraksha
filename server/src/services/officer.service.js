import { env } from '../config/env.js';
import { hashPin, User } from '../models/User.js';

/**
 * Makes sure the PIN in OFFICER_PIN opens an officer account. If another officer
 * already uses that PIN (e.g. seeded demo data) nothing changes; otherwise a
 * "Duty Officer" account is created, or its PIN updated when OFFICER_PIN changes.
 */
export async function ensureDutyOfficer(pin = env.officerPin) {
  if (!pin) return null;
  const pinHash = hashPin(pin);
  const existing = await User.findOne({ role: 'ranger', pinHash });
  if (existing) return existing;
  return User.findOneAndUpdate(
    { systemKey: 'duty-officer' },
    { $set: { pinHash, role: 'ranger' }, $setOnInsert: { name: 'Duty Officer' } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
}
