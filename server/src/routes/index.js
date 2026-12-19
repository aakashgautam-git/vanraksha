import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import * as auth from '../controllers/auth.controller.js';
import * as incidents from '../controllers/incident.controller.js';
import * as misc from '../controllers/misc.controller.js';
import * as watchAreas from '../controllers/watchArea.controller.js';
import * as watches from '../controllers/watch.controller.js';
import { authorize, protect } from '../middleware/auth.js';
import { uploadPhoto } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, officerLoginSchema, registerSchema } from '../validators/auth.schema.js';
import { idParams } from '../validators/common.js';
import {
  addNoteSchema,
  changeStatusSchema,
  createIncidentSchema,
  listIncidentsQuery,
} from '../validators/incident.schema.js';
import { createWatchSchema, updateWatchSchema } from '../validators/watch.schema.js';
import { createWatchAreaSchema, locationQuery, updateWatchAreaSchema } from '../validators/watchArea.schema.js';

const rangerOnly = [protect, authorize('ranger')];

// Slows down password guessing; disabled in tests so suites can log in freely.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { error: { message: 'Too many attempts, please try again in a few minutes', code: 'RATE_LIMITED' } },
});

// PINs are short, so officer sign-in gets a much tighter limit than passwords.
const pinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { error: { message: 'Too many PIN attempts, please try again in 15 minutes', code: 'RATE_LIMITED' } },
});

// Scans call free public APIs, so cap how often one client can trigger them.
const scanLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { error: { message: 'Too many scans, please wait a few minutes', code: 'RATE_LIMITED' } },
});

const authRouter = Router()
  .post('/register', authLimiter, validate({ body: registerSchema }), auth.register)
  .post('/login', authLimiter, validate({ body: loginSchema }), auth.login)
  .post('/officer', pinLimiter, validate({ body: officerLoginSchema }), auth.officerLogin)
  .get('/me', protect, auth.me);

const incidentRouter = Router()
  .use(protect)
  .get('/', validate({ query: listIncidentsQuery }), incidents.list)
  // multer must run first: it is what parses the multipart body into req.body.
  .post('/', uploadPhoto, validate({ body: createIncidentSchema }), incidents.create)
  .get('/:id', validate({ params: idParams }), incidents.getOne)
  .delete('/:id', validate({ params: idParams }), incidents.remove)
  .post('/:id/notes', validate({ params: idParams, body: addNoteSchema }), incidents.addNote)
  .patch(
    '/:id/status',
    authorize('ranger'),
    validate({ params: idParams, body: changeStatusSchema }),
    incidents.changeStatus,
  );

const watchAreaRouter = Router()
  .get('/', protect, watchAreas.list)
  .get('/check', protect, validate({ query: locationQuery }), watchAreas.check)
  .post('/', ...rangerOnly, validate({ body: createWatchAreaSchema }), watchAreas.create)
  .patch('/:id', ...rangerOnly, validate({ params: idParams, body: updateWatchAreaSchema }), watchAreas.update)
  .delete('/:id', ...rangerOnly, validate({ params: idParams }), watchAreas.remove);

const watchRouter = Router()
  .use(protect)
  .get('/', watches.list)
  .post('/', scanLimiter, validate({ body: createWatchSchema }), watches.create)
  .get('/:id', validate({ params: idParams }), watches.getOne)
  .post('/:id/scan', scanLimiter, validate({ params: idParams }), watches.rescan)
  .patch('/:id', validate({ params: idParams, body: updateWatchSchema }), watches.update)
  .delete('/:id', validate({ params: idParams }), watches.remove);

export const apiRouter = Router()
  .get('/health', misc.health)
  .use('/auth', authRouter)
  .use('/incidents', incidentRouter)
  .use('/watch-areas', watchAreaRouter)
  .use('/watches', watchRouter)
  .get('/fires', protect, watches.fires)
  .get('/public/highlight', watches.highlight)
  .get('/stats/overview', ...rangerOnly, misc.overview)
  .get('/users/rangers', ...rangerOnly, misc.listRangers);
