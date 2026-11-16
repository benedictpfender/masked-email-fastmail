import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { footerStatus } from '../core/connection/presentation';
import {
  DEFAULT_ADDRESS_DOMAIN,
  INITIAL_CONNECTION,
  isSyncing,
  KEYS,
  type ConnectionState,
} from '../core/connection/state';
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
import { useFailureNotices } from './hooks/useFailureNotices';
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
const NO_VISIBLE: ReadonlyMap<string, boolean> = new Map();
const BAR_TITLE = 'Fastmail didn’t accept the change. Show it to try again.';

interface AppProps {
  initialView?: View;
  /** Preview only (like initialView): start with this alias in the Just created group. */
  initialJustCreatedId?: string;
  /** Tests only: the dwell before an on-screen failure strip counts as seen (default 9 s). */
  seenAfterMs?: number | undefined;
}

export function App({ initialView, initialJustCreatedId, seenAfterMs }: AppProps = {}) {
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
  const rows = useRowActions({ aliases, records: changes, recordsLoaded: changesLoaded });
  // The list shows the cache with the overlay applied; held rows stay until the view changes (R108).
  const list = useListView(rows.aliases, initialJustCreatedId ?? null, {
    heldIds: rows.held,
    onViewChange: rows.onViewChange,
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const { showCreated, copy } = list;
  // An alias created while no popup was waiting is pinned on the next open, not copied (O27, R96).
  const unseen = useUnseenCreate(aliases, showCreated);
  const { drop: dropUnseen } = unseen;
  // Wait for everything the first paint depends on, so the list never flashes "No aliases yet"
  // over a populated cache, shows the default sort and then jumps, or switches to the site groups.
  // The address domain is part of it: the Create button label shows it.
  // A marker waiting to be pinned holds the first paint too, so Just created never appears a frame late.
  const [view, setView] = useState<View | null>(null);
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

  // Which failure strips are on screen, as the list's observer reports them (R122).
  const [stripVisible, setStripVisible] = useState(NO_VISIBLE);
  const onStripVisibility = useCallback((next: ReadonlyMap<string, boolean>) => {
    setStripVisible((current) => (current.size === 0 && next.size === 0 ? current : next));
  }, []);
  const notices = useFailureNotices({
    aliases,
    records: changes,
    suppressed: rows.suppressed,
    view: list.view,
    rowState: rows.rowState,
    visible: stripVisible,
    active: view === 'list',
    keepRef: rows.keepRef,
    seenAfterMs,
  });

  const { bar } = notices;
  const { showRow } = rows;
  const { showAll } = list;
  // Show takes the user to the oldest failure the bar owes (R124). It is not a view change, so no
  // failed record is dismissed; the target is then rendered and the bar is owed the rest.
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
        <CreateBar
          options={create.options}
          view={create.view}
          addressDomain={addressDomain}
          open={create.open}
          onToggleOpen={create.onToggleOpen}
          editing={create.editing}
          onEditing={create.onEditing}
          phase={create.phase}
          error={create.error}
          onErrorEnd={create.onErrorEnd}
          trimmed={create.trimmed}
          domainFlagged={create.domainFlagged}
          onTypePrefix={create.onTypePrefix}
          onTypeNote={create.onTypeNote}
          onTypeDomain={create.onTypeDomain}
          onCommitDomain={create.onCommitDomain}
          onClearDomain={create.onClearDomain}
          onCreate={create.onCreate}
        />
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
          hasFailures={rows.hasFailures}
          actions={rows.actions}
          searchRef={searchRef}
          onStripVisibility={onStripVisibility}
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
          key={bar.key}
          text={bar.text}
          title={BAR_TITLE}
          onShow={onShow}
          onClose={notices.onBarClose}
        />
      )}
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
