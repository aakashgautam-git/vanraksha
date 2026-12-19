import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, STATUSES, TRANSITIONS } from '../../src/services/workflow.service.js';

describe('incident workflow', () => {
  it('defines transitions for every status', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...STATUSES].sort());
  });

  it.each([
    ['reported', 'under_review'],
    ['reported', 'rejected'],
    ['under_review', 'dispatched'],
    ['dispatched', 'resolved'],
    ['resolved', 'under_review'],
    ['rejected', 'under_review'],
  ])('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ['reported', 'dispatched'],
    ['reported', 'resolved'],
    ['under_review', 'resolved'],
    ['resolved', 'dispatched'],
    ['unknown', 'reported'],
  ])('blocks %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it('rejects an illegal move with 409 and lists the allowed ones', () => {
    expect(() => assertTransition('reported', 'resolved')).toThrow(
      expect.objectContaining({ statusCode: 409, details: { allowed: ['under_review', 'rejected'] } }),
    );
  });

  it('rejects a move to the current status', () => {
    expect(() => assertTransition('dispatched', 'dispatched')).toThrow(/already/);
  });

  it('requires a note to resolve or reject', () => {
    expect(() => assertTransition('dispatched', 'resolved', { note: '   ' })).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => assertTransition('reported', 'rejected')).toThrow(/note is required/);
    expect(() => assertTransition('dispatched', 'resolved', { note: 'Seized logs' })).not.toThrow();
  });
});
