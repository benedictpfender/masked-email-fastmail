// Event page (MV3, non-persistent). Treat as stateless: it is suspended when idle and
// loses memory, so everything that matters lives in storage (handoff §19).
// All listeners must be registered synchronously at the top level of main().
export default defineBackground({
  type: 'module',
  main() {
    browser.runtime.onInstalled.addListener(() => {
      // Milestone 2: schemaVersion migrations and pending-change reconciliation.
    });
  },
});
