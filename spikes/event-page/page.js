// Stands in for the popup: sends one message and is closed straight away by the background.
browser.runtime.sendMessage({ type: 'start' }).catch(() => {});
