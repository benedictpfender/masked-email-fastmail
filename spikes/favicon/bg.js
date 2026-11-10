// No host permissions at all: everything here runs on the activeTab grant from the click.
// "scripting" adds no host access; it is only used for the in-page attempt (D).
const SERVER = 'http://127.0.0.1:8766';
const log = (m) => fetch(`${SERVER}/log?m=${encodeURIComponent(`icon: ${m}`)}`).catch(() => {});
const short = (s) => (s && s.length > 70 ? `${s.slice(0, 70)}…(${s.length} chars)` : String(s));

async function attempt(label, fn) {
  try {
    await log(`${label}: OK ${await fn()}`);
  } catch (e) {
    await log(`${label}: FAILED ${e.name}: ${e.message}`);
  }
}

browser.action.onClicked.addListener(async (clickedTab) => {
  const [queried] = await browser.tabs.query({ active: true, currentWindow: true });
  await log(`--- ${clickedTab.url}`);
  await log(`onClicked tab.favIconUrl = ${short(clickedTab.favIconUrl)}`);
  await log(`tabs.query from background: url=${short(queried?.url)} favIconUrl=${short(queried?.favIconUrl)}`);
  const icon = clickedTab.favIconUrl;
  if (!icon) return;

  await attempt('A fetch() from background', async () => {
    const res = await fetch(icon);
    const blob = await res.blob();
    return `status ${res.status}, ${blob.size} bytes, ${blob.type}`;
  });

  await attempt('B <img> + canvas.toDataURL in background', async () => {
    const img = new Image();
    img.src = icon;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    canvas.getContext('2d').drawImage(img, 0, 0, 32, 32);
    return short(canvas.toDataURL('image/png'));
  });

  await attempt('C <img> with crossOrigin=anonymous + canvas', async () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = icon;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    canvas.getContext('2d').drawImage(img, 0, 0, 32, 32);
    return short(canvas.toDataURL('image/png'));
  });

  await attempt('D scripting.executeScript: fetch inside the page', async () => {
    const [result] = await browser.scripting.executeScript({
      target: { tabId: clickedTab.id },
      func: async (url) => {
        const res = await fetch(url);
        const blob = await res.blob();
        return await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
      },
      args: [icon],
    });
    if (result.error) throw result.error;
    return short(result.result);
  });
});
