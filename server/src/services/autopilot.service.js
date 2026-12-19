import { env } from '../config/env.js';
import { Watch } from '../models/Watch.js';
import { runScan } from './scan.service.js';

/**
 * Autopilot keeps the watchlist fresh: every few minutes it rescans the
 * areas (with autopilot on) whose last scan is older than RESCAN_HOURS.
 * Scans run one at a time to stay polite to the free public APIs.
 */
export async function runAutopilotTick({ now = Date.now(), limit = 5 } = {}) {
  const staleBefore = new Date(now - env.rescanHours * 3600 * 1000);
  const due = await Watch.find({
    autopilot: true,
    $or: [{ lastScannedAt: null }, { lastScannedAt: { $lte: staleBefore } }],
  })
    .sort({ lastScannedAt: 1 })
    .limit(limit);

  for (const watch of due) {
    try {
      await runScan(watch, { trigger: 'autopilot' });
    } catch (err) {
      console.error(`[autopilot] scan of ${watch._id} failed:`, err.message);
    }
  }
  return due.length;
}

let running = false;

export function startAutopilot() {
  if (env.isTest || env.autopilotIntervalMin <= 0) return null;
  const timer = setInterval(async () => {
    if (running) return; // never overlap ticks
    running = true;
    try {
      const count = await runAutopilotTick();
      if (count) console.log(`[autopilot] rescanned ${count} area(s)`);
    } finally {
      running = false;
    }
  }, env.autopilotIntervalMin * 60 * 1000);
  timer.unref(); // don't keep the process alive just for this
  console.log(`[autopilot] on: checking every ${env.autopilotIntervalMin} min, rescanning after ${env.rescanHours} h`);
  return timer;
}
