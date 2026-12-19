import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

export const signToken = (user) =>
  jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

/** Requires a valid `Authorization: Bearer <jwt>` header and loads the user. */
export async function protect(req, _res, next) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw AppError.unauthorized();
  }

  // jwt errors (expired / malformed) are mapped to 401 by the error handler.
  const payload = jwt.verify(token, env.jwtSecret);

  // Re-read the user so deleted accounts and role changes take effect immediately.
  const user = await User.findById(payload.sub).lean();
  if (!user) throw AppError.unauthorized('Your account no longer exists');

  req.user = user;
  next();
}

/** Restricts a route to the given roles. Use after `protect`. */
export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user?.role)) {
      throw AppError.forbidden('Only forest rangers can do that');
    }
    next();
  };
