/* global SCENARIO */
const SERVER = 'http://127.0.0.1:8766';
const log = (m) => fetch(`${SERVER}/log?m=${encodeURIComponent(`${SCENARIO} bg: ${m}`)}`).catch(() => {});
const LONG = 45_000; // longer than the 30 s idle timeout

log('script evaluated (wake)');

browser.runtime.onSuspend.addListener(() => log('runtime.onSuspend fired'));
browser.runtime.onSuspendCanceled.addListener(() => log('runtime.onSuspendCanceled fired'));

browser.runtime.onInstalled.addListener(async () => {
  await log('onInstalled, opening the stand-in popup page');
  await browser.tabs.create({ url: browser.runtime.getURL('page.html') });
});

// Alarm used to wake the page after a suspension and look for the pending record.
browser.alarms.onAlarm.addListener(async (alarm) => {
  const { pending } = await browser.storage.local.get('pending');
  await log(`alarm "${alarm.name}" woke the page; pending record in storage: ${JSON.stringify(pending ?? null)}`);
});

async function request(id, ms) {
  await browser.storage.local.set({ pending: { id, startedAt: Date.now() } });
  const started = Date.now();
  try {
    const res = await fetch(`${SERVER}/delay?id=${id}&ms=${ms}`);
    await res.json();
    await browser.storage.local.remove('pending');
    await log(`request ${id} resolved after ${Date.now() - started} ms; pending cleared`);
  } catch (e) {
    await log(`request ${id} failed: ${e.name}`);
  }
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'start') return undefined;
  log(`message from page, closing tab ${sender.tab?.id} (the "popup")`);
  // Close the sender first, as a popup would be closed by the user.
  browser.tabs.remove(sender.tab.id);
  browser.alarms.create('wake', { delayInMinutes: 1.25 });

  if (SCENARIO === 'S1') {
    request('S1-short', 3000);
  } else if (SCENARIO === 'S2') {
    request('S2-long', LONG);
  } else if (SCENARIO === 'S3') {
    const beat = setInterval(() => browser.runtime.getPlatformInfo(), 10_000);
    request('S3-long-heartbeat', LONG).finally(() => clearInterval(beat));
  } else if (SCENARIO === 'S4') {
    // Return the promise: tests whether a pending onMessage listener keeps the page alive.
    return request('S4-long-in-listener', LONG);
  }
  return undefined;
});
