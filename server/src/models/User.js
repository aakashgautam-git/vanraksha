import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ROLES } from '../utils/constants.js';

const SALT_ROUNDS = 10;
const isCitizen = function isCitizen() {
  return this.role === 'citizen';
};

/**
 * Officers sign in with a PIN alone, so the PIN must be looked up, not just compared.
 * A keyed HMAC (secret from AUTH_SECRET / JWT_SECRET) gives a stable, unique lookup value
 * that is useless without the server secret. Brute force is limited by the PIN rate limiter.
 */
export const hashPin = (pin) => crypto.createHmac('sha256', env.pinSecret).update(String(pin)).digest('hex');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    // Citizens sign in with email + password; officers only need a PIN.
    email: {
      type: String,
      required: [isCitizen, 'Email is required'],
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Email is invalid'],
    },
    // select:false keeps secrets out of every query unless explicitly requested.
    password: { type: String, required: [isCitizen, 'Password is required'], minlength: 8, select: false },
    pinHash: { type: String, unique: true, sparse: true, select: false },
    // Marks the account created from OFFICER_PIN, so a changed PIN updates it instead of adding another.
    systemKey: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ROLES, default: 'citizen' },
    phone: { type: String, trim: true, maxlength: 20 },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.pinHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password') || !this.password) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(candidate, this.password);
};

/** The officer whose PIN this is, or null. */
userSchema.statics.findOfficerByPin = function findOfficerByPin(pin) {
  return this.findOne({ role: 'ranger', pinHash: hashPin(pin) });
};

export const User = mongoose.model('User', userSchema);
