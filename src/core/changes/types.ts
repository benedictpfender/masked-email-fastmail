/** What a row action asks for; it picks the failure text. */
export type ChangeKind = 'enable' | 'disable' | 'delete' | 'restore' | 'undo' | 'note';

/** The states a row action can ask for. `pending` is never requested. */
export type ChangeState = 'enabled' | 'disabled' | 'deleted';

/** The desired values of an alias; a key that is absent stays as it is. */
export interface ChangePatch {
  state?: ChangeState;
  description?: string;
}

/** The background's note of one alias's change in flight or failed. `at` is epoch ms. */
export interface ChangeRecord {
  kind: ChangeKind;
  patch: ChangePatch;
  status: 'pending' | 'failed';
  at: number;
}

/** Stored under `KEYS.changes`, keyed by alias id. */
export type ChangeRecords = Record<string, ChangeRecord>;

/** The `alias/change` message body. */
export interface ChangeRequest {
  id: string;
  kind: ChangeKind;
  patch: ChangePatch;
}
