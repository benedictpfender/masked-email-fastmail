import { JmapError } from '../jmap/errors';
import type { ConnectionStatus } from './state';

/**
 * Maps a failure to a connection status and a plain-language detail. The detail is built
 * from the error kind and HTTP status only, so it never contains the token or a URL.
 */
export function statusForError(error: unknown): { status: ConnectionStatus; errorDetail: string } {
  if (error instanceof JmapError) {
    switch (error.kind) {
      case 'unauthorized':
        return {
          status: 'invalid-token',
          errorDetail:
            error.httpStatus === null
              ? 'Fastmail rejected the token'
              : `Fastmail returned HTTP ${error.httpStatus}`,
        };
      case 'no-permission':
        return { status: 'no-permission', errorDetail: 'This token can’t manage Masked Email' };
      case 'network':
        return { status: 'sync-error', errorDetail: 'Couldn’t reach Fastmail' };
      case 'timeout':
        return { status: 'sync-error', errorDetail: 'Fastmail didn’t respond in time' };
      case 'server':
        return {
          status: 'sync-error',
          errorDetail:
            error.httpStatus === null
              ? 'Fastmail returned an error'
              : `Fastmail returned an error (HTTP ${error.httpStatus})`,
        };
      case 'bad-response':
        return { status: 'sync-error', errorDetail: 'Fastmail sent an unexpected response' };
      case 'untrusted-host':
        return { status: 'sync-error', errorDetail: 'Fastmail sent an unexpected API address' };
    }
  }
  return { status: 'sync-error', errorDetail: 'Something went wrong while syncing' };
}
