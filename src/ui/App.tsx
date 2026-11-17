import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { describeConnection } from '../core/connection/presentation';
import {
  DEFAULT_ADDRESS_DOMAIN,
  INITIAL_CONNECTION,
  isSyncing,
  KEYS,
  type ConnectionState,
} from '../core/connection/state';
import { failureBar } from '../core/changes/display';
import type { ChangeRecords } from '../core/changes/types';
import type { CreateArgs, MaskedEmail } from '../core/types';
import { AliasList } from './components/AliasList';
import { CreateBar } from './components/CreateBar';
import { FailureBar } from './components/FailureBar';
import { Footer } from './components/Footer';
import { FunnelMenu } from './components/FunnelMenu';
import { SearchField } from './components/SearchField';
import { Settings } from './components/Settings';
import { useCreate } from './hooks/useCreate';
import { useListView } from './hooks/useListView';
import { useNow } from './hooks/useNow';
import { useRowActions } from './hooks/useRowActions';
import { useSaveSiteIcon } from './hooks/useSaveSiteIcon';
import { useSiteIcons } from './hooks/useSiteIcons';
import { useStored } from './hooks/useStored';
import { useUnseenCreate } from './hooks/useUnseenCreate';
import { usePlatform } from './platform';
import './App.css';

type View = 'list' | 'settings';

const NO_ALIASES: MaskedEmail[] = [];
const NO_CHANGES: ChangeRecords = {};
const STALE_AFTER_MS = 60_000;
const AUTO_RETRY_MS = 30_000;
const JUST_SYNCED_MS = 2_500;
const BAR_TITLE = 'Fastmail didn’t accept the change. Show it to try again.';

export function App() {
  const platform = usePlatform();
  const now = useNow();
  // First among the stored reads: the icons are the largest value, so their read starts first.
  const { icons, loaded: iconsLoaded } = useSiteIcons();
  const { value: connection, loaded: connectionLoaded } = useStored<ConnectionState>(
    KEYS.connection,
    INITIAL_CONNECTION,
  );
  const { value: aliases, loaded: aliasesLoaded } = useStored<MaskedEmail[]>(
    KEYS.aliases,
    NO_ALIASES,
  );
  const { value: addressDomain, loaded: addressDomainLoaded } = useStored<string>(
    KEYS.addressDomain,
    DEFAULT_ADDRESS_DOMAIN,
  );
  const { value: changes, loaded: changesLoaded } = useStored<ChangeRecords>(
    KEYS.changes,
    NO_CHANGES,
  );
  // Wait for everything the first paint depends on, so the list never flashes "No aliases yet"
  // over a populated cache, shows the default sort and then jumps, or switches to the site groups.
  // The address domain is part of it: the Create button label shows it.
  // A marker waiting to be pinned holds the first paint too, so Just created never appears a frame late.
  const [view, setView] = useState<View | null>(null);
  // A failed record counts as shown only while the list is up, never in Settings (O60).
  const rows = useRowActions({
    aliases,
    records: changes,
    recordsLoaded: changesLoaded,
    active: view === 'list',
  });
  // The list shows the cache with the overlay applied; held rows stay until the view changes (R108).
  const list = useListView(rows.aliases, null, {
    heldIds: rows.held,
    onViewChange: rows.onViewChange,
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const { showCreated, copy } = list;
  // An alias created while no popup was waiting is pinned on the next open, not copied (O27, R96).
  const unseen = useUnseenCreate(aliases, showCreated);
  const { drop: dropUnseen } = unseen;
  const loaded =
    connectionLoaded &&
    aliasesLoaded &&
    changesLoaded &&
    addressDomainLoaded &&
    list.ready &&
    unseen.loaded &&
    iconsLoaded &&
    (view !== null || !unseen.pending);
  // After the first paint, and only for a site the user has an alias for, the tab's icon is sent
  // to the background to be saved (R140); a create on the site sends it too.
  const { afterCreate } = useSaveSiteIcon({
    ready: loaded && view !== null,
    origin: list.origin,
    favIconUrl: list.favIconUrl,
    aliases,
    stored: icons,
  });
  // The new alias is pinned first, then copied; the copy result decides "Copied" or "Created" (R83).
  // The marker is dropped after the copy has started, so the storage read never delays the clipboard write.
  const onCreated = useCallback(
    async (alias: MaskedEmail): Promise<boolean> => {
      showCreated(alias);
      const copying = copy(alias);
      afterCreate(alias);
      await dropUnseen(alias.id);
      return copying;
    },
    [showCreated, copy, afterCreate, dropUnseen],
  );
  const createAlias = useCallback((args: CreateArgs) => platform.aliases.create(args), [platform]);
  const create = useCreate({
    origin: list.origin,
    status: connection.status,
    addressDomain,
    createAlias,
    onCreated,
  });
  const [justSynced, setJustSynced] = useState(false);

  // lastSyncedAt at the time the user pressed a footer sync button; null when none is pending.
  const pendingSync = useRef<{ from: number; sawSyncing: boolean } | null>(null);
  const justSyncedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opened = useRef(false);

  // Once per popup open, after the first load: choose the view and refresh a stale list.
  useEffect(() => {
    if (!loaded || opened.current) return;
    opened.current = true;
    setView(connection.status === 'not-set-up' ? 'settings' : 'list');
    const { status, lastSyncedAt } = connection;
    const stale = lastSyncedAt === null || Date.now() - lastSyncedAt > STALE_AFTER_MS;
    if (status !== 'not-set-up' && !isSyncing(connection, Date.now()) && stale) {
      void platform.commands.sync();
    }
  }, [loaded, connection, platform]);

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

  // The failure bar lists the copies whose row is not rendered (R123, O60). A failure in a bar
  // that was closed, or that ran out, does not return to the bar (R177).
  const { state: rowsState, keepRef } = rows;
  const { view: listView, collapsed } = list;
  const [closed, setClosed] = useState<readonly string[]>([]);
  const bar = useMemo(
    () =>
      failureBar({
        state: rowsState,
        records: changes,
        aliases,
        view: listView,
        collapsed,
        closed,
      }),
    [rowsState, changes, aliases, listView, collapsed, closed],
  );
  // A layout effect, so a view change never reads a bar older than the last commit (R177).
  useLayoutEffect(() => {
    keepRef.current = bar?.ids ?? [];
  }, [bar, keepRef]);
  const onBarClose = useCallback(() => {
    if (bar !== null) setClosed((current) => [...current, ...bar.keys]);
  }, [bar]);

  const { showRow } = rows;
  const { showAll } = list;
  // Show takes the user to the oldest failure the bar lists (R124). It is not a view change, so
  // every copy stays; the target is then rendered and the bar lists the rest.
  const onShow = useCallback(() => {
    const [first] = bar?.ids ?? [];
    if (first === undefined) return;
    showRow(first);
    showAll();
  }, [bar, showRow, showAll]);

  if (!loaded || view === null) return null;

  if (view === 'settings') {
    return <Settings connection={connection} now={now} onBack={backToList} />;
  }

  const { copyFeedback } = list;
  return (
    <div className="popup">
      <div className="popup__create">
        <CreateBar model={create} addressDomain={addressDomain} />
      </div>
      <header className="popup__header">
        <SearchField
          query={list.query}
          onQuery={list.setQuery}
          filter={list.filter}
          onFilter={list.setFilter}
          counts={list.view.counts}
          placeholder={list.view.placeholder}
          label={list.view.searchLabel}
          inputRef={searchRef}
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
          icons={icons}
          now={nowDate}
          query={list.highlightQuery}
          expandedId={list.expandedId}
          onToggleExpand={list.toggleExpand}
          collapsed={list.collapsed}
          onToggleCollapse={list.toggleCollapse}
          justCreatedId={list.justCreatedId}
          scrollTopSeq={list.scrollTopSeq}
          copyFeedback={copyFeedback}
          onCopy={list.copy}
          onToggleSortMenu={list.toggleMenuFromChip}
          sortChipRef={list.chipRef}
          rowState={rows.rowState}
          actions={rows.actions}
          searchRef={searchRef}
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
      {bar !== null && (
        <FailureBar
          // A changed set of failures is a new bar with a fresh timer (R123).
          key={bar.keys.join('|')}
          text={bar.text}
          title={BAR_TITLE}
          onShow={onShow}
          onClose={onBarClose}
        />
      )}
      <Footer
        status={describeConnection(connection, now).footer}
        onSync={syncFromFooter}
        onOpenSettings={() => setView('settings')}
        justSynced={justSynced}
        settingsButtonRef={settingsButtonRef}
      />
    </div>
  );
}
