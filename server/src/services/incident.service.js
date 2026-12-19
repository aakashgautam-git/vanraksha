import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { WatchArea } from '../models/WatchArea.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex, toPoint } from '../utils/geo.js';
import { scoreIncident } from './priority.service.js';
import { assertTransition } from './workflow.service.js';

const CORROBORATION_RADIUS_M = 1000;
const CORROBORATION_WINDOW_DAYS = 7;

const SORTS = Object.freeze({
  priority: { priorityScore: -1, createdAt: -1 },
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
});

const PEOPLE_FIELDS = 'name email role';

const timelineEntry = (user, fields) => ({
  ...fields,
  by: user._id,
  byName: user.name,
  byRole: user.role,
  at: new Date(),
});

/** Reports filed close by in the last week (open or confirmed, not false alarms). */
function countNearbyReports(lat, lng) {
  const since = new Date(Date.now() - CORROBORATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return Incident.countDocuments({
    createdAt: { $gte: since },
    status: { $ne: 'rejected' },
    location: {
      // $near is not allowed in countDocuments; $geoWithin/$centerSphere is.
      $geoWithin: { $centerSphere: [[lng, lat], CORROBORATION_RADIUS_M / 6_378_100] },
    },
  });
}

/** Protected-area context for a coordinate, used by the report form's live check. */
export async function locateInWatchArea(lat, lng) {
  const [area] = await WatchArea.findContaining(lat, lng);
  return area ?? null;
}

export async function createIncident(input, user, { photoUrl } = {}) {
  const { lat, lng, ...rest } = input;

  const [area, nearbyReports] = await Promise.all([
    locateInWatchArea(lat, lng),
    countNearbyReports(lat, lng),
  ]);

  const { score, severity, factors } = scoreIncident({
    category: rest.category,
    estimatedAreaHa: rest.estimatedAreaHa ?? 0,
    watchArea: area,
    nearbyReports,
  });

  return Incident.create({
    ...rest,
    location: toPoint(lat, lng),
    photoUrl,
    priorityScore: score,
    severity,
    priorityFactors: factors,
    watchArea: area ? { id: area._id, name: area.name, protectionLevel: area.protectionLevel } : undefined,
    reporter: user._id,
    timeline: [timelineEntry(user, { type: 'created', status: 'reported', note: 'Report filed' })],
  });
}

/** Rangers see everything; citizens only ever see their own reports. */
function visibilityFilter(user) {
  return user.role === 'ranger' ? {} : { reporter: user._id };
}

export async function listIncidents(query, user) {
  const { status, severity, category, q, assigned, page, limit, sort } = query;
  const filter = visibilityFilter(user);

  if (status) filter.status = { $in: status };
  if (severity) filter.severity = { $in: severity };
  if (category) filter.category = { $in: category };
  if (assigned === 'me') filter.assignedTo = user._id;
  if (assigned === 'none') filter.assignedTo = null;
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: pattern }, { description: pattern }, { locationName: pattern }];
  }

  const [items, total] = await Promise.all([
    Incident.find(filter)
      .select('-timeline -priorityFactors')
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('reporter', 'name')
      .populate('assignedTo', 'name')
      .lean(),
    Incident.countDocuments(filter),
  ]);

  return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/**
 * Loads an incident the user may see. Someone else's report answers 404, not
 * 403, so ids cannot be probed to learn which incidents exist.
 */
export async function getIncidentForUser(id, user) {
  const incident = await Incident.findOne({ _id: id, ...visibilityFilter(user) })
    .populate('reporter', PEOPLE_FIELDS)
    .populate('assignedTo', PEOPLE_FIELDS);
  if (!incident) throw AppError.notFound('Incident not found');
  return incident;
}

async function resolveAssignee(assigneeId, actingUser) {
  if (!assigneeId) return actingUser;
  const assignee = await User.findById(assigneeId).lean();
  if (!assignee || assignee.role !== 'ranger') {
    throw AppError.badRequest('Incidents can only be assigned to a ranger');
  }
  return assignee;
}

export async function changeStatus(id, { status: next, note, assigneeId }, user) {
  const incident = await Incident.findById(id);
  if (!incident) throw AppError.notFound('Incident not found');

  assertTransition(incident.status, next, { note });

  const now = new Date();
  let entryNote = note?.trim();

  if (next === 'dispatched') {
    const assignee = await resolveAssignee(assigneeId, user);
    incident.assignedTo = assignee._id;
    const assignment = `Assigned to ${assignee.name}`;
    entryNote = entryNote ? `${assignment}. ${entryNote}` : assignment;
  }
  if (incident.status === 'reported' && !incident.firstResponseAt) {
    incident.firstResponseAt = now;
  }
  incident.resolvedAt = next === 'resolved' || next === 'rejected' ? now : null;
  incident.status = next;
  incident.timeline.push(timelineEntry(user, { type: 'status_change', status: next, note: entryNote }));

  await incident.save();
  return getIncidentForUser(incident._id, user);
}

export async function addNote(id, note, user) {
  const incident = await getIncidentForUser(id, user);
  incident.timeline.push(timelineEntry(user, { type: 'note', note }));
  await incident.save();
  return incident;
}

/** Reporters may withdraw a report until a ranger picks it up; rangers may always delete. */
export async function deleteIncident(id, user) {
  const incident = await getIncidentForUser(id, user);
  if (user.role !== 'ranger' && incident.status !== 'reported') {
    throw AppError.conflict('This report is already being handled and can no longer be withdrawn');
  }
  await incident.deleteOne();
  return incident;
}
