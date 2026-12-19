import { env } from '../config/env.js';
import { signToken } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const authResponse = (user) => ({ data: { token: signToken(user), user } });

export async function register(req, res) {
  const { inviteCode, ...fields } = req.validated.body;

  // Anyone can sign up as a citizen; rangers need the department's invite code.
  let role = 'citizen';
  if (inviteCode) {
    if (inviteCode !== env.rangerInviteCode) {
      throw AppError.badRequest('Invalid ranger invite code', [
        { field: 'inviteCode', message: 'This invite code is not valid' },
      ]);
    }
    role = 'ranger';
  }

  const user = await User.create({ ...fields, role });
  res.status(201).json(authResponse(user));
}

export async function login(req, res) {
  const { email, password } = req.validated.body;
  const user = await User.findOne({ email }).select('+password');

  // Same message for unknown email and wrong password: don't reveal which accounts exist.
  if (!user || !(await user.comparePassword(password))) {
    throw AppError.unauthorized('Incorrect email or password');
  }
  res.json(authResponse(user));
}

export function me(req, res) {
  const { __v, ...user } = req.user;
  res.json({ data: user });
}
