import { describe, expect, it } from 'vitest';
import {
  initialMachine,
  transition,
  type MachineContext,
  type MachineEvent,
  type MachineState,
} from './machine';
import { initialOptions } from './options';
import { REASON_DOMAIN, REASON_PREFIX, REASON_TOKEN } from './wording';

const ORIGIN = 'https://shop.example.com';
const OTHER_ORIGIN = 'https://news.example.org';

const ready: MachineContext = { disabledReason: null, chevronDisabled: false };

/** Applies the events in order, all with the same context. */
function run(
  state: MachineState,
  events: MachineEvent[],
  context: MachineContext = ready,
): MachineState {
  return events.reduce((current, event) => transition(current, event, context), state);
}

/** A machine whose panel is open, a prefix is being edited and a domain is typed, then Create pressed. */
function creatingWhileEditing(): MachineState {
  const state = run(initialMachine(ORIGIN), [
    { type: 'toggleOpen' },
    { type: 'editing', next: 'prefix' },
    { type: 'typeDomain', value: 'https://a.example.com/x' },
    { type: 'press' },
  ]);
  expect(state.phase).toBe('creating');
  return state;
}

describe('initialMachine', () => {
  it('is idle with the panel closed and the options for the origin', () => {
    expect(initialMachine(ORIGIN)).toEqual({
      options: initialOptions(ORIGIN),
      pristine: true,
      seenOrigin: ORIGIN,
      pressOrigin: ORIGIN,
      open: false,
      editing: null,
      phase: 'idle',
      error: null,
      errorSeq: 0,
      trimmed: false,
      domainFlagged: false,
    });
  });

  it('has blank options when there is no site', () => {
    expect(initialMachine(null).options).toEqual(initialOptions(null));
  });
});

describe('originChanged', () => {
  it('moves untouched options to the new origin', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'originChanged', origin: OTHER_ORIGIN }]);
    expect(state.options).toEqual(initialOptions(OTHER_ORIGIN));
    expect(state.seenOrigin).toBe(OTHER_ORIGIN);
    expect(state.pristine).toBe(true);
  });

  it('keeps edited options but still records the origin', () => {
    const edited = run(initialMachine(ORIGIN), [{ type: 'typeNote', value: 'Newsletter' }]);
    const state = run(edited, [{ type: 'originChanged', origin: OTHER_ORIGIN }]);
    expect(state.options).toEqual(edited.options);
    expect(state.seenOrigin).toBe(OTHER_ORIGIN);
  });

  it('stays the same state when the origin is the one already seen', () => {
    const state = initialMachine(ORIGIN);
    expect(transition(state, { type: 'originChanged', origin: ORIGIN }, ready)).toBe(state);
  });

  it('stays not pristine after an origin change; only a successful create resets it', () => {
    const edited = run(initialMachine(ORIGIN), [{ type: 'typePrefix', value: 'x' }]);
    expect(edited.pristine).toBe(false);
    const state = run(edited, [{ type: 'originChanged', origin: OTHER_ORIGIN }]);
    expect(state.pristine).toBe(false);
  });
});

describe('option edits', () => {
  it.each<[string, MachineEvent]>([
    ['typePrefix', { type: 'typePrefix', value: 'Work Mail' }],
    ['typeNote', { type: 'typeNote', value: 'Newsletter' }],
    ['typeDomain', { type: 'typeDomain', value: 'other.example.com' }],
    ['commitDomain', { type: 'commitDomain' }],
    ['clearDomain', { type: 'clearDomain' }],
  ])('%s clears pristine', (_name, event) => {
    expect(run(initialMachine(ORIGIN), [event]).pristine).toBe(false);
  });

  it('typePrefix lower-cases and strips whitespace through the options module', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'typePrefix', value: 'Work Mail' }]);
    expect(state.options.prefix).toBe('workmail');
    expect(state.options.prefixEdited).toBe(true);
  });

  it('typeNote stores the note', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'typeNote', value: 'Newsletter' }]);
    expect(state.options.note).toBe('Newsletter');
  });
});

describe('the domain line', () => {
  it('commitDomain sets trimmed and flags a trimmed non-empty domain', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'typeDomain', value: 'https://shop.example.com/cart' },
      { type: 'commitDomain' },
    ]);
    expect(state.options.domain).toBe('shop.example.com');
    expect(state.trimmed).toBe(true);
    expect(state.domainFlagged).toBe(true);
  });

  it('commitDomain flags a non-empty domain that needs no trimming, without marking it trimmed', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'typeDomain', value: 'shop.example.com' },
      { type: 'commitDomain' },
    ]);
    expect(state.trimmed).toBe(false);
    expect(state.domainFlagged).toBe(true);
  });

  it('commitDomain does not flag an empty domain', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'typeDomain', value: '' },
      { type: 'commitDomain' },
    ]);
    expect(state.options.domain).toBe('');
    expect(state.trimmed).toBe(false);
    expect(state.domainFlagged).toBe(false);
  });

  it('commitDomain clears a flag set earlier when the committed domain is empty', () => {
    const context: MachineContext = { disabledReason: REASON_DOMAIN, chevronDisabled: false };
    const flagged = transition(
      run(initialMachine(ORIGIN), [{ type: 'typeDomain', value: 'nodot' }]),
      { type: 'press' },
      context,
    );
    expect(flagged.domainFlagged).toBe(true);
    const state = run(flagged, [{ type: 'typeDomain', value: '' }, { type: 'commitDomain' }]);
    expect(state.options.domain).toBe('');
    expect(state.domainFlagged).toBe(false);
  });

  it('typeDomain clears trimmed but leaves the flag', () => {
    const committed = run(initialMachine(ORIGIN), [
      { type: 'typeDomain', value: 'https://shop.example.com/cart' },
      { type: 'commitDomain' },
    ]);
    const state = run(committed, [{ type: 'typeDomain', value: 'shop.example.co' }]);
    expect(state.trimmed).toBe(false);
    expect(state.domainFlagged).toBe(true);
  });

  it('clearDomain empties the domain and clears trimmed and flagged together', () => {
    const committed = run(initialMachine(ORIGIN), [
      { type: 'typeDomain', value: 'https://shop.example.com/cart' },
      { type: 'commitDomain' },
    ]);
    const state = run(committed, [{ type: 'clearDomain' }]);
    expect(state.options.domain).toBe('');
    expect(state.trimmed).toBe(false);
    expect(state.domainFlagged).toBe(false);
  });
});

describe('the panel', () => {
  it('opens when toggled while closed', () => {
    expect(run(initialMachine(ORIGIN), [{ type: 'toggleOpen' }]).open).toBe(true);
  });

  it('closes and stops editing when toggled while open', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'toggleOpen' },
      { type: 'editing', next: 'note' },
      { type: 'toggleOpen' },
    ]);
    expect(state.open).toBe(false);
    expect(state.editing).toBeNull();
  });

  it('does not toggle when the chevron is disabled', () => {
    const state = initialMachine(ORIGIN);
    const context: MachineContext = { disabledReason: REASON_TOKEN, chevronDisabled: true };
    expect(transition(state, { type: 'toggleOpen' }, context)).toBe(state);
  });

  it('does not close an open panel when the chevron is disabled', () => {
    const open = run(initialMachine(ORIGIN), [{ type: 'toggleOpen' }]);
    const context: MachineContext = { disabledReason: REASON_TOKEN, chevronDisabled: true };
    expect(transition(open, { type: 'toggleOpen' }, context).open).toBe(true);
  });

  it('starts and ends an edit while idle', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'editing', next: 'note' }]);
    expect(state.editing).toBe('note');
    expect(run(state, [{ type: 'editing', next: null }]).editing).toBeNull();
  });

  it('does not clear pristine when the panel or an edit starts', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'toggleOpen' },
      { type: 'editing', next: 'note' },
    ]);
    expect(state.pristine).toBe(true);
  });
});

describe('pressing Create', () => {
  it('starts creating and clears the error', () => {
    const failed = run(initialMachine(ORIGIN), [{ type: 'press' }, { type: 'createFailed' }]);
    expect(failed.error).toEqual({ seq: 1 });
    const state = run(failed, [{ type: 'press' }]);
    expect(state.phase).toBe('creating');
    expect(state.error).toBeNull();
  });

  it('keeps the options when it starts', () => {
    const edited = run(initialMachine(ORIGIN), [{ type: 'typeNote', value: 'Newsletter' }]);
    expect(run(edited, [{ type: 'press' }]).options).toEqual(edited.options);
  });

  it('does nothing when the connection forbids creating, and flags no domain', () => {
    const state = initialMachine(ORIGIN);
    const context: MachineContext = { disabledReason: REASON_TOKEN, chevronDisabled: true };
    expect(transition(state, { type: 'press' }, context)).toBe(state);
  });

  it('does nothing when the prefix is invalid, and flags no domain', () => {
    const state = initialMachine(ORIGIN);
    const context: MachineContext = { disabledReason: REASON_PREFIX, chevronDisabled: false };
    expect(transition(state, { type: 'press' }, context)).toBe(state);
  });

  it('flags the domain without starting when the domain is the reason', () => {
    const context: MachineContext = { disabledReason: REASON_DOMAIN, chevronDisabled: false };
    const state = transition(initialMachine(ORIGIN), { type: 'press' }, context);
    expect(state.phase).toBe('idle');
    expect(state.domainFlagged).toBe(true);
  });

  it('a second press in a row changes nothing, so only the first starts a request', () => {
    const first = transition(initialMachine(ORIGIN), { type: 'press' }, ready);
    expect(first.phase).toBe('creating');
    expect(transition(first, { type: 'press' }, ready)).toBe(first);
  });

  it.each(['copied', 'created'] as const)('is ignored while the button shows %s', (phase) => {
    const state: MachineState = { ...initialMachine(ORIGIN), phase };
    expect(transition(state, { type: 'press' }, ready)).toBe(state);
  });

  it('ignores a disabled reason while creating and does not flag the domain', () => {
    const creating = creatingWhileEditing();
    const context: MachineContext = { disabledReason: REASON_DOMAIN, chevronDisabled: false };
    expect(transition(creating, { type: 'press' }, context)).toBe(creating);
  });
});

describe('while creating', () => {
  const blocked: [string, MachineEvent][] = [
    ['typePrefix', { type: 'typePrefix', value: 'other' }],
    ['typeNote', { type: 'typeNote', value: 'other' }],
    ['typeDomain', { type: 'typeDomain', value: 'other.example.com' }],
    ['commitDomain', { type: 'commitDomain' }],
    ['clearDomain', { type: 'clearDomain' }],
    ['toggleOpen', { type: 'toggleOpen' }],
    ['editing with a field', { type: 'editing', next: 'note' }],
  ];

  it.each(blocked)('%s changes nothing', (_name, event) => {
    const before = creatingWhileEditing();
    expect(transition(before, event, ready)).toEqual(before);
  });

  it('still lets editing(null) end an edit', () => {
    const before = creatingWhileEditing();
    expect(before.editing).toBe('prefix');
    const state = transition(before, { type: 'editing', next: null }, ready);
    expect(state.editing).toBeNull();
    expect(state.phase).toBe('creating');
  });
});

describe('a successful create', () => {
  it('ends in copied when the address reached the clipboard', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createSucceeded', copied: true },
    ]);
    expect(state.phase).toBe('copied');
  });

  it('ends in created when it did not', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createSucceeded', copied: false },
    ]);
    expect(state.phase).toBe('created');
  });

  it('resets the options, panel, edit and notices, keeping nothing of the old options', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'toggleOpen' },
      { type: 'editing', next: 'domain' },
      { type: 'typeNote', value: 'Newsletter' },
      { type: 'typePrefix', value: 'custom' },
      { type: 'typeDomain', value: 'https://shop.example.com/cart' },
      { type: 'commitDomain' },
      { type: 'press' },
      { type: 'createSucceeded', copied: true },
    ]);
    expect(state.options).toEqual(initialOptions(ORIGIN));
    expect(state.pristine).toBe(true);
    expect(state.open).toBe(false);
    expect(state.editing).toBeNull();
    expect(state.trimmed).toBe(false);
    expect(state.domainFlagged).toBe(false);
  });

  it('follows the origin again afterwards', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'typeNote', value: 'Newsletter' },
      { type: 'press' },
      { type: 'createSucceeded', copied: true },
      { type: 'originChanged', origin: OTHER_ORIGIN },
    ]);
    expect(state.options).toEqual(initialOptions(OTHER_ORIGIN));
  });

  it('resets to the origin of the press, not the one seen while the request ran', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'originChanged', origin: OTHER_ORIGIN },
      { type: 'createSucceeded', copied: true },
    ]);
    expect(state.options).toEqual(initialOptions(ORIGIN));
    expect(state.seenOrigin).toBe(OTHER_ORIGIN);
    expect(state.pristine).toBe(true);
  });

  it('uses the origin that was current at the press when the origin changed earlier', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'originChanged', origin: OTHER_ORIGIN },
      { type: 'press' },
      { type: 'createSucceeded', copied: true },
    ]);
    expect(state.options).toEqual(initialOptions(OTHER_ORIGIN));
  });

  it('is ignored when no create is running', () => {
    const state = initialMachine(ORIGIN);
    expect(transition(state, { type: 'createSucceeded', copied: true }, ready)).toBe(state);
  });
});

describe('a failed create', () => {
  it('returns to idle with error 1', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'press' }, { type: 'createFailed' }]);
    expect(state.phase).toBe('idle');
    expect(state.error).toEqual({ seq: 1 });
  });

  it('counts a second failure as error 2', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createFailed' },
      { type: 'press' },
      { type: 'createFailed' },
    ]);
    expect(state.error).toEqual({ seq: 2 });
    expect(state.errorSeq).toBe(2);
  });

  it('keeps counting after the error ended', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createFailed' },
      { type: 'errorEnded' },
      { type: 'press' },
      { type: 'createFailed' },
    ]);
    expect(state.error).toEqual({ seq: 2 });
  });

  it('keeps the options, panel, edit and notices', () => {
    const before = run(initialMachine(ORIGIN), [
      { type: 'toggleOpen' },
      { type: 'editing', next: 'note' },
      { type: 'typeNote', value: 'Newsletter' },
      { type: 'typeDomain', value: 'https://shop.example.com/cart' },
      { type: 'commitDomain' },
      { type: 'press' },
    ]);
    const state = transition(before, { type: 'createFailed' }, ready);
    expect(state).toEqual({
      ...before,
      phase: 'idle',
      errorSeq: 1,
      error: { seq: 1 },
    });
    expect(state.pristine).toBe(false);
  });

  it('is ignored when no create is running', () => {
    const state = initialMachine(ORIGIN);
    expect(transition(state, { type: 'createFailed' }, ready)).toBe(state);
  });
});

describe('doneElapsed and errorEnded', () => {
  it.each([true, false])('moves the done phase back to idle (copied: %s)', (copied) => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createSucceeded', copied },
      { type: 'doneElapsed' },
    ]);
    expect(state.phase).toBe('idle');
  });

  it('does not end a running create', () => {
    const creating = run(initialMachine(ORIGIN), [{ type: 'press' }]);
    expect(transition(creating, { type: 'doneElapsed' }, ready)).toBe(creating);
  });

  it('errorEnded clears the error', () => {
    const state = run(initialMachine(ORIGIN), [
      { type: 'press' },
      { type: 'createFailed' },
      { type: 'errorEnded' },
    ]);
    expect(state.error).toBeNull();
    expect(state.errorSeq).toBe(1);
  });

  it('errorEnded works while a create runs', () => {
    const state = run(initialMachine(ORIGIN), [{ type: 'press' }, { type: 'errorEnded' }]);
    expect(state.phase).toBe('creating');
  });
});

describe('purity', () => {
  it('does not change the state it is given', () => {
    const state = initialMachine(ORIGIN);
    const frozen = structuredClone(state);
    run(state, [
      { type: 'typeNote', value: 'x' },
      { type: 'toggleOpen' },
      { type: 'press' },
      { type: 'createFailed' },
    ]);
    expect(state).toEqual(frozen);
  });
});
