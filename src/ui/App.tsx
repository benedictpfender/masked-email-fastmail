import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { footerStatus } from '../core/connection/presentation';
import {
  INITIAL_CONNECTION,
  isSyncing,
  KEYS,
  type ConnectionState,
} from '../core/connection/state';
import type { MaskedEmail } from '../core/types';
import { AliasList } from './components/AliasList';
import { Footer } from './components/Footer';
import { FunnelMenu } from './components/FunnelMenu';
import { SearchField } from './components/SearchField';
import { Settings } from './components/Settings';
import { useListView } from './hooks/useListView';
import { useNow } from './hooks/useNow';
import { useStored } from './hooks/useStored';
import { usePlatform } from './platform';
import './App.css';

type View = 'list' | 'settings';

const NO_ALIASES: MaskedEmail[] = [];
const STALE_AFTER_MS = 60_000;
const AUTO_RETRY_MS = 30_000;
const JUST_SYNCED_MS = 2_500;

interface AppProps {
  initialView?: View;
  /** Preview only (like initialView): start with this alias in the Just created group. */
  initialJustCreatedId?: string;
}

export function App({ initialView, initialJustCreatedId }: AppProps = {}) {
  const platform = usePlatform();
  const now = useNow();
  const { value: connection, loaded: connectionLoaded } = useStored<ConnectionState>(
    KEYS.connection,
    INITIAL_CONNECTION,
  );
  const { value: aliases, loaded: aliasesLoaded } = useStored<MaskedEmail[]>(
    KEYS.aliases,
    NO_ALIASES,
  );
  const list = useListView(aliases, initialJustCreatedId ?? null);
  // Wait for everything the first paint depends on, so the list never flashes "No aliases yet"
  // over a populated cache, shows the default sort and then jumps, or switches to the site groups.
  const loaded = connectionLoaded && aliasesLoaded && list.ready;
  const [view, setView] = useState<View | null>(null);
  const [justSynced, setJustSynced] = useState(false);

  // lastSyncedAt at the time the user pressed a footer sync button; null when none is pending.
  const pendingSync = useRef<{ from: number; sawSyncing: boolean } | null>(null);
  const justSyncedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opened = useRef(false);

  // Once per popup open, after the first load: choose the view and refresh a stale list.
  useEffect(() => {
    if (!loaded || opened.current) return;
    opened.current = true;
    setView(initialView ?? (connection.status === 'not-set-up' ? 'settings' : 'list'));
    const { status, lastSyncedAt } = connection;
    const stale = lastSyncedAt === null || Date.now() - lastSyncedAt > STALE_AFTER_MS;
    if (status !== 'not-set-up' && !isSyncing(connection, Date.now()) && stale) {
      void platform.commands.sync();
    }
  }, [loaded, connection, platform, initialView]);

  // Auto-retry while a sync error is showing.
  const retrying = loaded && connection.status === 'sync-error';
  useEffect(() => {
    if (!retrying) return;
    const id = setInterval(() => void platform.commands.sync(), AUTO_RETRY_MS);
    return () => clearInterval(id);
  }, [retrying, platform]);

  // The green tick follows only a sync the user started from the footer.
  useEffect(() => {
    const pending = pendingSync.current;
    if (pending === null) return;
    if (isSyncing(connection, Date.now())) {
      pending.sawSyncing = true;
      return;
    }
    // The user's sync ended without success: a later automatic retry must not show the tick.
    if (pending.sawSyncing && connection.status !== 'connected') {
      pendingSync.current = null;
      return;
    }
    if (connection.status !== 'connected' || connection.lastSyncedAt === null) return;
    if (connection.lastSyncedAt <= pending.from) return;
    pendingSync.current = null;
    if (justSyncedTimer.current !== null) clearTimeout(justSyncedTimer.current);
    setJustSynced(true);
    justSyncedTimer.current = setTimeout(() => {
      justSyncedTimer.current = null;
      setJustSynced(false);
    }, JUST_SYNCED_MS);
  }, [connection]);

  useEffect(
    () => () => {
      if (justSyncedTimer.current !== null) clearTimeout(justSyncedTimer.current);
    },
    [],
  );

  const syncFromFooter = useCallback(() => {
    if (isSyncing(connection, Date.now())) return;
    pendingSync.current = { from: connection.lastSyncedAt ?? -1, sawSyncing: false };
    void platform.commands.sync();
  }, [connection, platform]);

  // Focus handoff: Back or Esc returns focus to the footer's Settings gear, where the user came from.
  // The first render of the list never steals focus, because only backToList sets the flag.
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const focusGearOnList = useRef(false);
  const backToList = useCallback(() => {
    focusGearOnList.current = true;
    setView('list');
  }, []);
  useEffect(() => {
    if (view === 'list' && focusGearOnList.current) {
      focusGearOnList.current = false;
      settingsButtonRef.current?.focus();
    }
  }, [view]);

  const nowDate = useMemo(() => new Date(now), [now]);

  if (!loaded || view === null) return null;

  if (view === 'settings') {
    return <Settings connection={connection} now={now} onBack={backToList} />;
  }

  const { copyFeedback } = list;
  return (
    <div className="popup">
      <header className="popup__header">
        <SearchField
          query={list.query}
          onQuery={list.setQuery}
          filter={list.filter}
          onFilter={list.setFilter}
          counts={list.view.counts}
          placeholder={list.view.placeholder}
          label={list.view.searchLabel}
          funnel={
            <FunnelMenu
              open={list.menuOpen}
              onOpenChange={list.setMenuOpen}
              returnFocusTo={list.menuOpener === 'chip' ? list.chipRef : null}
              filter={list.filter}
              onFilter={list.setFilter}
              counts={list.view.counts}
              sort={list.sort}
              onSort={list.chooseSortKey}
              onReverse={list.reverse}
            />
          }
        />
      </header>
      <main className="popup__main">
        <AliasList
          view={list.view}
          sort={list.sort}
          now={nowDate}
          query={list.highlightQuery}
          expandedId={list.expandedId}
          onToggleExpand={list.toggleExpand}
          collapsed={list.collapsed}
          onToggleCollapse={list.toggleCollapse}
          justCreatedId={list.justCreatedId}
          copyFeedback={copyFeedback}
          onCopy={list.copy}
          onToggleSortMenu={list.toggleMenuFromChip}
          sortChipRef={list.chipRef}
        />
      </main>
      {/* Copy announcements live here, not in the rows: two persistent regions, like the footer's. */}
      <output className="visually-hidden">
        {copyFeedback?.kind === 'copied' ? (
          // Keyed by copy, so a repeat is a new node and is announced again.
          <span key={copyFeedback.seq}>{`Copied ${copyFeedback.address}`}</span>
        ) : null}
      </output>
      <span className="visually-hidden" role="alert">
        {copyFeedback?.kind === 'copy-failed' ? (
          <span key={copyFeedback.seq}>Couldn’t copy</span>
        ) : null}
      </span>
      <Footer
        status={footerStatus(connection, now)}
        onSync={syncFromFooter}
        onOpenSettings={() => setView('settings')}
        justSynced={justSynced}
        settingsButtonRef={settingsButtonRef}
      />
    </div>
  );
}
