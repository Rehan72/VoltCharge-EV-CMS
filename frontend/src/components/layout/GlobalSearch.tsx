import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { globalSearchService } from '@/services/apiServices';
import { useDebounce } from '@/hooks/useDebounce';
import { Button } from '@/components/ui/Button';
import type { GlobalSearchResult } from '@/types';

const GROUP_LABELS: Record<string, string> = {
  locations: 'Locations',
  chargers: 'Chargers',
  sessions: 'Charging sessions',
  drivers: 'Drivers',
  transactions: 'Transactions',
  users: 'Users',
};

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const debouncedQuery = useDebounce(query.trim(), 250);
  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery],
    queryFn: () => globalSearchService.search(debouncedQuery),
    enabled: open && debouncedQuery.length >= 2,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });

  const groups = searchQuery.data?.results || {};
  const results = useMemo(
    () => Object.entries(groups).flatMap(([group, items]) =>
      (items as GlobalSearchResult[]).map((item) => ({ ...item, group }))
    ),
    [groups]
  );

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === 'Escape' && open) {
        setOpen(false);
        setQuery('');
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), a[href]'
      )
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search VoltCharge"
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 lg:w-auto lg:min-w-56 lg:justify-between"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="hidden flex-1 truncate text-left text-xs lg:block">Search locations, chargers…</span>
        <kbd className="hidden shrink-0 rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] lg:block">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/45 px-3 pt-[12vh] backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="global-search-title"
            onKeyDown={handleDialogKeyDown}
            className="surface-card flex max-h-[min(80vh,42rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl shadow-2xl ring-1 ring-black/5 dark:ring-white/5"
          >
            <h2 id="global-search-title" className="sr-only">Search VoltCharge</h2>
            <div className="flex min-h-16 items-center gap-3 border-b border-[var(--border-subtle)] px-5">
              <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              <input
                ref={inputRef}
                aria-label="Search locations, chargers, sessions, and more"
                name="global-search"
                placeholder="Search locations, chargers, sessions, drivers…"
                maxLength={80}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-12 min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-[var(--text-primary)] outline-none ring-0 placeholder:text-[var(--text-muted)] focus:border-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
                style={{ outline: 'none', boxShadow: 'none' }}
              />
              <button
                type="button"
                onClick={close}
                aria-label="Close search"
                className="rounded-lg p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div
              className="min-h-0 max-h-[min(60vh,32rem)] flex-1 overflow-y-auto p-2"
              aria-live="polite"
            >
              {query.trim().length < 2 ? (
                <p className="px-3 py-8 text-center text-sm text-[var(--text-muted)]">
                  Enter at least 2 characters to search your network.
                </p>
              ) : searchQuery.isLoading ? (
                <p className="px-3 py-8 text-center text-sm text-[var(--text-muted)]">Searching…</p>
              ) : searchQuery.isError ? (
                <div className="px-3 py-6 text-center">
                  <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
                    {(searchQuery.error as Error).message}
                  </p>
                  <Button className="mt-3" size="sm" variant="outline" onClick={() => searchQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : results.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-[var(--text-muted)]">
                  No matching records found.
                </p>
              ) : (
                Object.entries(groups).map(([group, items]) => {
                  const groupItems = items as GlobalSearchResult[];
                  if (groupItems.length === 0) return null;
                  return (
                    <section key={group} aria-label={GROUP_LABELS[group] || group}>
                      <h3 className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {GROUP_LABELS[group] || group}
                      </h3>
                      <ul>
                        {groupItems.map((item) => (
                          <li key={`${group}-${item.id}`}>
                            <Link
                              to={item.href}
                              onClick={close}
                              className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--bg-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-700"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-[var(--text-primary)]">
                                  {item.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--text-muted)]">
                                  {item.subtitle}
                                </span>
                              </span>
                              {item.status && (
                                <span className="shrink-0 rounded-full bg-[var(--bg-elevated)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">
                                  {item.status}
                                </span>
                              )}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] px-4 py-2 text-[10px] text-[var(--text-muted)]">
              <span>Results are limited to records you are allowed to view.</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
