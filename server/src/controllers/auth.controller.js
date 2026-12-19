import { signToken } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const authResponse = (user) => ({ data: { token: signToken(user), user } });

/** Public sign-up is for citizens only; officer accounts are opened with a PIN. */
export async function register(req, res) {
  const user = await User.create({ ...req.validated.body, role: 'citizen' });
  res.status(201).json(authResponse(user));
}

/** Citizen sign-in with email + password. */
export async function login(req, res) {
  const { email, password } = req.validated.body;
  const user = await User.findOne({ email }).select('+password');

  // One message for every failure (unknown email, wrong password, officer account):
  // the response never reveals which accounts exist.
  if (!user || user.role !== 'citizen' || !(await user.comparePassword(password))) {
    throw AppError.unauthorized('Incorrect email or password');
  }
  res.json(authResponse(user));
}

/** Officer sign-in with a PIN only. */
export async function officerLogin(req, res) {
  const user = await User.findOfficerByPin(req.validated.body.pin);
  if (!user) throw AppError.unauthorized('Incorrect officer PIN');
  res.json(authResponse(user));
}

export function me(req, res) {
  const { __v, ...user } = req.user;
  res.json({ data: user });
}
