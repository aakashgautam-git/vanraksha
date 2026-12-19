import { AppError } from '../utils/AppError.js';

/**
 * Incident life-cycle, as a small state machine:
 *
 *   reported ──► under_review ──► dispatched ──► resolved
 *       │              │               │
 *       └──────────────┴───────────────┴──────► rejected (false alarm / duplicate)
 *
 * Resolved and rejected incidents can be reopened (back to under_review).
 */
export const STATUSES = Object.freeze(['reported', 'under_review', 'dispatched', 'resolved', 'rejected']);

export const OPEN_STATUSES = Object.freeze(['reported', 'under_review', 'dispatched']);

export const TRANSITIONS = Object.freeze({
  reported: ['under_review', 'rejected'],
  under_review: ['dispatched', 'rejected'],
  dispatched: ['resolved', 'rejected'],
  resolved: ['under_review'],
  rejected: ['under_review'],
});

/** Moving into these states must be justified with a note. */
const NOTE_REQUIRED = new Set(['resolved', 'rejected']);

export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);

/** Throws a client-facing error if the move is not allowed. */
export function assertTransition(from, to, { note } = {}) {
  if (from === to) {
    throw AppError.conflict(`Incident is already "${to}"`);
  }
  if (!canTransition(from, to)) {
    throw AppError.conflict(`Cannot move an incident from "${from}" to "${to}"`, {
      allowed: TRANSITIONS[from] ?? [],
    });
  }
  if (NOTE_REQUIRED.has(to) && !note?.trim()) {
    throw AppError.badRequest(`A note is required when marking an incident as "${to}"`);
  }
}
