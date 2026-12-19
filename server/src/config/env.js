import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Keys can live in the repo-root .env (shared by the whole project) or in server/.env.
// The root file is read first, so its values win; server/.env fills in the rest.
// Tests never read .env files, so local keys can't change their results.
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: [path.resolve(serverRoot, '../.env'), path.resolve(serverRoot, '.env')], quiet: true });
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

function readSecret(name, devFallback) {
  const value = process.env[name];
  if (value) return value;
  if (isProduction) {
    throw new Error(`Environment variable ${name} is required in production`);
  }
  return devFallback;
}

function readOfficerPin() {
  const pin = (process.env.OFFICER_PIN || '').trim().replace(/^"|"$/g, '');
  if (!pin) {
    if (isProduction) throw new Error('Environment variable OFFICER_PIN is required in production');
    return '';
  }
  if (!/^\S{4,32}$/.test(pin)) throw new Error('OFFICER_PIN must be 4 to 32 characters with no spaces');
  return pin;
}

export const env = Object.freeze({
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  port: Number(process.env.PORT) || 5050,
  // "memory" starts an in-memory MongoDB (dev/demo only, needs devDependencies).
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/vanraksha',
  jwtSecret: readSecret('JWT_SECRET', 'dev-only-insecure-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Officers sign in with a PIN only. OFFICER_PIN is the duty officer's PIN (4–32 characters);
  // AUTH_SECRET keys the PIN hashes (falls back to JWT_SECRET).
  officerPin: readOfficerPin(),
  pinSecret: process.env.AUTH_SECRET || readSecret('JWT_SECRET', 'dev-only-insecure-secret-change-me'),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || 'uploads'),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 5) * 1024 * 1024,
  seedOnStart: process.env.SEED_ON_START === 'true',
  // Free public data used by scans (Open-Meteo, OpenStreetMap). Set to "false" to work offline.
  externalSources: process.env.EXTERNAL_SOURCES !== 'false',
  // Optional free key for NASA FIRMS active-fire data: https://firms.modaps.eosdis.nasa.gov/api/map_key/
  firmsMapKey: process.env.FIRMS_MAP_KEY || '',
  autopilotIntervalMin: Number(process.env.AUTOPILOT_INTERVAL_MIN ?? 10),
  rescanHours: Number(process.env.RESCAN_HOURS || 24),
  clientDist: path.resolve(serverRoot, '../client/dist'),
});
