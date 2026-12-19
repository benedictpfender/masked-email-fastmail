import type { ChangeKind } from './types';

/** Strip and Undo bar strings of the row actions, the add-on's visible wording, described in docs/features.md. */

const FAILURE_TEXT: Record<ChangeKind, string> = {
  enable: 'Couldn’t enable',
  disable: 'Couldn’t disable',
  delete: 'Couldn’t delete',
  note: 'Couldn’t save note',
  restore: 'Couldn’t restore',
  undo: 'Couldn’t undo',
};

export function failureText(kind: ChangeKind): string {
  return FAILURE_TEXT[kind];
}

export function undoText(address: string): string {
  return `${address} deleted`;
}

export const CONFIRM_TEXT = 'This alias has received mail. Delete anyway?';
