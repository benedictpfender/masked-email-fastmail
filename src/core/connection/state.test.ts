import { describe, expect, it } from 'vitest';
import type { ChangeRecord, ChangeRecords } from '../changes/types';
import { INITIAL_CONNECTION, STALE_AFTER_MS, syncOnOpen, type ConnectionState } from './state';

const NOW = 1_800_000_000_000;

function connected(overrides: Partial<ConnectionState> = {}): ConnectionState {
  return { ...INITIAL_CONNECTION, status: 'connected', lastSyncedAt: NOW - 10_000, ...overrides };
}

function record(status: ChangeRecord['status']): ChangeRecords {
  return { 'a.1': { kind: 'disable', patch: { state: 'disabled' }, status, at: NOW } };
}

describe('syncOnOpen', () => {
  it('is false on a fresh list with no records', () => {
    expect(syncOnOpen(connected(), {}, NOW)).toBe(false);
  });

  it('is true on a fresh list with a pending record (R187)', () => {
    expect(syncOnOpen(connected(), record('pending'), NOW)).toBe(true);
  });

  it('is false on a fresh list with only failed records', () => {
    expect(syncOnOpen(connected(), record('failed'), NOW)).toBe(false);
  });

  it('is true once the list is older than the stale limit', () => {
    expect(STALE_AFTER_MS).toBe(60_000);
    expect(syncOnOpen(connected({ lastSyncedAt: NOW - 61_000 }), {}, NOW)).toBe(true);
  });

  it('is true when never synced', () => {
    expect(syncOnOpen(connected({ lastSyncedAt: null }), {}, NOW)).toBe(true);
  });

  it('is false when nothing is set up, even with a pending record', () => {
    expect(syncOnOpen(INITIAL_CONNECTION, record('pending'), NOW)).toBe(false);
  });

  it('is false while a sync is running, even with a pending record', () => {
    expect(syncOnOpen(connected({ syncingSince: NOW - 1_000 }), record('pending'), NOW)).toBe(
      false,
    );
  });
});
