import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name is too long'),
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters') // bcrypt only uses the first 72 bytes
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/\d/, 'Password must contain a number'),
  phone: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number')
      .optional(),
  ),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

export const officerLoginSchema = z.object({
  pin: z
    .string({ error: 'Enter your officer PIN' })
    .trim()
    .min(4, 'PIN must be at least 4 characters')
    .max(32, 'PIN is too long')
    .regex(/^\S+$/, 'PIN cannot contain spaces'),
});
