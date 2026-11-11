import { DEFAULT_ADDRESS_DOMAIN, type ConnectionStatus } from '../connection/state';
import type { CreateArgs } from '../types';
import { autoPrefix, defaultDomain, isValidDomain, normaliseDomain } from './domain';
import * as wording from './wording';

/** The editable options of the Create panel. `domain` is the text of the line, as typed. */
export interface CreateOptions {
  domain: string;
  prefix: string;
  /** True once the user typed in the prefix field; the prefix then stops following the domain (R72). */
  prefixEdited: boolean;
  note: string;
}

export function initialOptions(origin: string | null): CreateOptions {
  const domain = defaultDomain(origin);
  return { domain, prefix: autoPrefix(domain), prefixEdited: false, note: '' };
}

/** While the prefix is automatic it follows the normalised host (R72). */
function withDomain(o: CreateOptions, domain: string, host: string): CreateOptions {
  return { ...o, domain, prefix: o.prefixEdited ? o.prefix : autoPrefix(host) };
}

/** Stores the raw text as typed; the prefix follows the normalised host. */
export function typeDomain(o: CreateOptions, raw: string): CreateOptions {
  return withDomain(o, raw, normaliseDomain(raw).host);
}

/** On blur or Enter: replaces the text with the normalised host (R73). */
export function commitDomain(o: CreateOptions): { options: CreateOptions; trimmed: boolean } {
  const { host, trimmed } = normaliseDomain(o.domain);
  return { options: withDomain(o, host, host), trimmed };
}

export function clearDomain(o: CreateOptions): CreateOptions {
  return withDomain(o, '', '');
}

/** O5: lower-case with all whitespace removed. Always marks the prefix as edited, even when empty. */
export function typePrefix(o: CreateOptions, raw: string): CreateOptions {
  return { ...o, prefix: raw.toLowerCase().replace(/\s+/g, ''), prefixEdited: true };
}

export function typeNote(o: CreateOptions, raw: string): CreateOptions {
  return { ...o, note: raw };
}

const PREFIX_PATTERN = new RegExp(`^[a-z0-9_]{1,${wording.MAX_PREFIX}}$`);

export function prefixProblem(prefix: string): string | null {
  if (prefix === '' || PREFIX_PATTERN.test(prefix)) return null;
  return wording.PREFIX_PROBLEM;
}

export function domainProblem(domain: string, tabHost: string | null): string | null {
  return isValidDomain(normaliseDomain(domain).host, tabHost) ? null : wording.DOMAIN_PROBLEM;
}

export interface CreateViewState {
  /** An address when the prefix is non-empty (R78), else the plain "New alias" label. */
  label: { kind: 'address'; prefix: string; domain: string } | { kind: 'new' };
  disabledReason: string | null;
  chevronDisabled: boolean;
  prefixProblem: string | null;
  domainProblem: string | null;
}

/** Why the connection forbids creating, if it does (R76). */
function connectionReason(status: ConnectionStatus): string | null {
  switch (status) {
    case 'invalid-token':
    case 'no-permission':
      return wording.REASON_TOKEN;
    case 'not-set-up':
      return wording.REASON_NOT_SET_UP;
    case 'checking':
      return wording.REASON_CHECKING;
    default:
      return null;
  }
}

export function createView(
  o: CreateOptions,
  status: ConnectionStatus,
  addressDomain: string,
  tabHost: string | null,
): CreateViewState {
  const prefixIssue = prefixProblem(o.prefix);
  const domainIssue = domainProblem(o.domain, tabHost);
  const connection = connectionReason(status);
  const disabledReason =
    connection ??
    (prefixIssue !== null ? wording.REASON_PREFIX : null) ??
    (domainIssue !== null ? wording.REASON_DOMAIN : null);
  return {
    label:
      o.prefix === ''
        ? { kind: 'new' }
        : { kind: 'address', prefix: o.prefix, domain: addressDomain || DEFAULT_ADDRESS_DOMAIN },
    disabledReason,
    chevronDisabled: connection !== null,
    prefixProblem: prefixIssue,
    domainProblem: domainIssue,
  };
}

/**
 * The note as sent: trimmed and cut to MAX_NOTE UTF-16 units (the guard counts `.length`). The cut
 * never leaves half a surrogate pair or whitespace at the end.
 */
function cutNote(note: string): string {
  const cut = note.trim().slice(0, wording.MAX_NOTE);
  const last = cut.charCodeAt(cut.length - 1);
  const whole = last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
  return whole.trimEnd();
}

/** R74, O24: only non-empty values are sent; forDomain is an https origin. */
export function buildCreateArgs(o: CreateOptions): CreateArgs {
  const args: CreateArgs = {};
  const { host } = normaliseDomain(o.domain);
  if (host !== '') args.forDomain = `https://${host}`;
  const description = cutNote(o.note);
  if (description !== '') args.description = description;
  if (o.prefix !== '') args.emailPrefix = o.prefix;
  return args;
}
