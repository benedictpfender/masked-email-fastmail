import { describe, expect, it } from 'vitest';
import { JmapError, type JmapErrorKind } from '../jmap/errors';
import { statusForError } from './errors';

describe('statusForError', () => {
  it('maps unauthorized to invalid-token with the HTTP status', () => {
    expect(statusForError(new JmapError('unauthorized', 401))).toEqual({
      status: 'invalid-token',
      errorDetail: 'Fastmail returned HTTP 401',
    });
    expect(statusForError(new JmapError('unauthorized', 403)).errorDetail).toBe(
      'Fastmail returned HTTP 403',
    );
  });

  it('maps no-permission', () => {
    expect(statusForError(new JmapError('no-permission'))).toEqual({
      status: 'no-permission',
      errorDetail: 'This token can’t manage Masked Email',
    });
  });

  it('maps network', () => {
    expect(statusForError(new JmapError('network'))).toEqual({
      status: 'sync-error',
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });

  it('maps timeout', () => {
    expect(statusForError(new JmapError('timeout'))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail didn’t respond in time',
    });
  });

  it('maps server with the HTTP status', () => {
    expect(statusForError(new JmapError('server', 503))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail returned an error (HTTP 503)',
    });
  });

  it('maps a 429 as an error Fastmail returned', () => {
    expect(statusForError(new JmapError('server', 429))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail returned an error (HTTP 429)',
    });
  });

  it('maps server without a status', () => {
    expect(statusForError(new JmapError('server'))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail returned an error',
    });
  });

  it('maps bad-response', () => {
    expect(statusForError(new JmapError('bad-response'))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail sent an unexpected response',
    });
  });

  it('maps untrusted-host', () => {
    expect(statusForError(new JmapError('untrusted-host'))).toEqual({
      status: 'sync-error',
      errorDetail: 'Fastmail sent an unexpected API address',
    });
  });

  it('maps anything else to a generic sync-error', () => {
    const generic = { status: 'sync-error', errorDetail: 'Something went wrong while syncing' };
    expect(statusForError(new Error('boom'))).toEqual(generic);
    expect(statusForError('boom')).toEqual(generic);
    expect(statusForError(undefined)).toEqual(generic);
  });

  it('never puts the error message in the detail', () => {
    const kinds: JmapErrorKind[] = [
      'unauthorized',
      'no-permission',
      'network',
      'timeout',
      'server',
      'bad-response',
      'untrusted-host',
    ];
    for (const kind of kinds) {
      expect(statusForError(new JmapError(kind, 500)).errorDetail).not.toContain('JMAP');
    }
  });
});
