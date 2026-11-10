// Live checks against Fastmail's Masked Email API that the docs leave open (spikes/REPORT.md §3).
//
//   FASTMAIL_TOKEN=... node spikes/fastmail-live.mjs            read-only: session + forDomain shapes
//   FASTMAIL_TOKEN=... node spikes/fastmail-live.mjs --create   also creates test aliases (see below)
//
// --create makes up to three aliases described "masked-mail-extension spike, safe to delete",
// exercises deleted -> enabled, and leaves them all in state "deleted". They never receive mail,
// so they can be removed for good from Fastmail > Settings > Masked Email > Review deleted.
//
// The token is read from the environment and is never printed. Output contains no alias
// addresses or site names from your account, only shapes and counts, so it is safe to paste back.

const CAP = 'https://www.fastmail.com/dev/maskedemail';
const token = process.env.FASTMAIL_TOKEN;
if (!token) {
  console.error('Set FASTMAIL_TOKEN (a token with Masked Email access only).');
  process.exit(1);
}
const create = process.argv.includes('--create');
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const sessionRes = await fetch('https://api.fastmail.com/jmap/session', { headers });
console.log('session: HTTP', sessionRes.status);
if (!sessionRes.ok) process.exit(1);
const session = await sessionRes.json();
const accountId = session.primaryAccounts?.[CAP];
console.log('masked email capability in session:', CAP in (session.capabilities ?? {}));
console.log('primary account for capability:', accountId ? 'present' : 'MISSING');
console.log('apiUrl host:', new URL(session.apiUrl).host);
if (!accountId) process.exit(1);

async function call(method, args) {
  const res = await fetch(session.apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ using: ['urn:ietf:params:jmap:core', CAP], methodCalls: [[method, { accountId, ...args }, '0']] }),
  });
  const body = await res.json();
  const [name, result] = body.methodResponses[0];
  return { name, result };
}

function shape(forDomain) {
  if (forDomain === '' || forDomain == null) return 'empty';
  if (/^https?:\/\/[^/]+$/.test(forDomain)) return 'origin (scheme://host)';
  if (/^https?:\/\//.test(forDomain)) return 'url with path';
  if (/^[a-z0-9.-]+$/i.test(forDomain)) return 'bare host';
  return 'other';
}

// 1. Existing aliases: how forDomain is stored, per creating client.
const { result: list } = await call('MaskedEmail/get', { ids: null });
const byState = {};
const byClient = {};
for (const a of list.list) {
  byState[a.state] = (byState[a.state] ?? 0) + 1;
  const key = `${a.createdBy || '(empty createdBy)'} -> ${shape(a.forDomain)}`;
  byClient[key] = (byClient[key] ?? 0) + 1;
}
console.log('\naliases by state:', byState);
console.log('forDomain shape by createdBy:');
for (const [k, n] of Object.entries(byClient).sort()) console.log(`  ${n}\t${k}`);
const domains = new Set(list.list.map((a) => a.email.split('@')[1]));
console.log('number of distinct address domains:', domains.size);

if (!create) {
  console.log('\nRead-only run finished. Re-run with --create for the write checks.');
  process.exit(0);
}

// 2. Create: prefix rules, forDomain normalisation, default state, address shape.
const NOTE = 'masked-mail-extension spike, safe to delete';
const { result: created } = await call('MaskedEmail/set', {
  create: {
    upper: { emailPrefix: 'SpikeTest', forDomain: 'https://spike-upper.example', description: NOTE, state: 'enabled' },
    bare: { emailPrefix: 'spike_test', forDomain: 'spike-bare.example', description: NOTE, state: 'enabled' },
    nostate: { forDomain: 'https://www.spike-origin.example', description: NOTE },
  },
});
const made = [];
for (const key of ['upper', 'bare', 'nostate']) {
  const ok = created.created?.[key];
  const bad = created.notCreated?.[key];
  if (ok) {
    made.push(ok.id);
    const [local, domain] = ok.email.split('@');
    const masked = local.replace(/[a-z]/g, 'a').replace(/[0-9]/g, '9');
    console.log(`create ${key}: OK, local part shape "${masked}", domain is ${domains.has(domain) ? 'one already used' : 'new'}`);
    console.log(`  returned props: ${Object.keys(ok).sort().join(', ')}`);
  } else {
    console.log(`create ${key}: REJECTED ${bad?.type} ${bad?.description ?? ''}`);
  }
}
const { result: fetched } = await call('MaskedEmail/get', { ids: made });
for (const a of fetched.list) console.log(`stored: state=${a.state} forDomain=${JSON.stringify(a.forDomain)} createdBy=${JSON.stringify(a.createdBy)}`);

// 3. deleted -> enabled (Undo and Restore depend on it), then leave everything deleted.
if (made.length) {
  const id = made[0];
  const toDeleted = await call('MaskedEmail/set', { update: { [id]: { state: 'deleted' } } });
  console.log('\nenabled -> deleted:', toDeleted.result.updated && id in toDeleted.result.updated ? 'OK' : JSON.stringify(toDeleted.result.notUpdated));
  const back = await call('MaskedEmail/set', { update: { [id]: { state: 'enabled' } } });
  console.log('deleted -> enabled:', back.result.updated && id in back.result.updated ? 'OK' : JSON.stringify(back.result.notUpdated));
  const { result: after } = await call('MaskedEmail/get', { ids: [id] });
  console.log('state after restore:', after.list[0]?.state);
  const toPending = await call('MaskedEmail/set', { update: { [id]: { state: 'pending' } } });
  console.log('enabled -> pending (expected to fail):', JSON.stringify(toPending.result.notUpdated ?? 'accepted'));
  const cleanup = await call('MaskedEmail/set', { update: Object.fromEntries(made.map((m) => [m, { state: 'deleted' }])) });
  console.log('cleanup, set all test aliases to deleted:', Object.keys(cleanup.result.updated ?? {}).length, 'of', made.length);
}
