import { publicPhotoUrl } from '../middleware/upload.js';
import * as incidents from '../services/incident.service.js';

export async function create(req, res) {
  const incident = await incidents.createIncident(req.validated.body, req.user, {
    photoUrl: publicPhotoUrl(req.file),
  });
  res.status(201).json({ data: incident });
}

export async function list(req, res) {
  const result = await incidents.listIncidents(req.validated.query, req.user);
  res.json({ data: result });
}

export async function getOne(req, res) {
  const incident = await incidents.getIncidentForUser(req.validated.params.id, req.user);
  res.json({ data: incident });
}

export async function changeStatus(req, res) {
  const incident = await incidents.changeStatus(req.validated.params.id, req.validated.body, req.user);
  res.json({ data: incident });
}

export async function addNote(req, res) {
  const incident = await incidents.addNote(req.validated.params.id, req.validated.body.note, req.user);
  res.status(201).json({ data: incident });
}

export async function remove(req, res) {
  await incidents.deleteIncident(req.validated.params.id, req.user);
  res.status(204).end();
}
