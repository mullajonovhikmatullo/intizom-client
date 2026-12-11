import { useCallback, useEffect, useRef, useState } from "react";
import type { ListPage } from "@/lib/api";

export const DEFAULT_PAGE_SIZE = 20;

interface Options<T> {
  /** Loads `limit` rows after the first `offset` ones, in the server's order. */
  fetchPage: (offset: number, limit: number) => Promise<ListPage<T>>;
  /** The server's order, so rows added or edited locally land where it would put them. */
  compare: (a: T, b: T) => number;
  pageSize?: number;
  /** A list that starts hidden (e.g. a collapsed section) can wait until it is opened. */
  enabled?: boolean;
  onError?: (error: unknown) => void;
}

export interface ListSnapshot<T> {
  items: T[];
  total: number;
}

/**
 * A server-paginated list that loads its next page as the end scrolls into view.
 *
 * The next request asks for the rows after the ones already shown (`offset` =
 * rows held), so local inserts and deletes, which the server also has, keep it
 * aligned: no row is skipped and repeats are dropped by id.
 */
export function useInfiniteList<T extends { id: string }>({
  fetchPage,
  compare,
  pageSize = DEFAULT_PAGE_SIZE,
  enabled = true,
  onError,
}: Options<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Mirrors of state for callbacks that must not go stale between renders.
  const itemsRef = useRef<T[]>([]);
  const totalRef = useRef(0);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const sentinelVisible = useRef(false);
  const fetchRef = useRef(fetchPage);
  const errorRef = useRef(onError);
  fetchRef.current = fetchPage;
  errorRef.current = onError;

  const commit = useCallback((nextItems: T[], nextTotal: number) => {
    itemsRef.current = nextItems;
    totalRef.current = nextTotal;
    setItems(nextItems);
    setTotal(nextTotal);
  }, []);

  const hasMore = loaded && items.length < total;

  const loadMore = useCallback(async () => {
    if (inFlight.current || itemsRef.current.length >= totalRef.current) return;
    inFlight.current = true;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const page = await fetchRef.current(itemsRef.current.length, pageSize);
      if (gen !== generation.current) return;
      const known = new Set(itemsRef.current.map((item) => item.id));
      commit([...itemsRef.current, ...page.items.filter((item) => !known.has(item.id))], page.total);
    } catch (error) {
      if (gen === generation.current) errorRef.current?.(error);
    } finally {
      if (gen === generation.current) {
        inFlight.current = false;
        setLoadingMore(false);
      }
    }
  }, [commit, pageSize]);

  const reload = useCallback(async () => {
    const gen = ++generation.current;
    inFlight.current = true;
    setLoading(true);
    try {
      const page = await fetchRef.current(0, pageSize);
      if (gen !== generation.current) return;
      commit(page.items, page.total);
      setLoaded(true);
    } catch (error) {
      if (gen === generation.current) errorRef.current?.(error);
    } finally {
      if (gen === generation.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [commit, pageSize]);

  useEffect(() => {
    if (enabled && !loaded) void reload();
  }, [enabled, loaded, reload]);

  // A page shorter than the screen leaves the sentinel in view, which fires no new
  // intersection event: keep loading until it is pushed out or the list ends.
  useEffect(() => {
    if (loaded && sentinelVisible.current && items.length < total) void loadMore();
  }, [items.length, total, loaded, loadMore]);

  const observer = useRef<IntersectionObserver | null>(null);
  /** Put on an element after the last row; reaching it loads the next page. */
  const sentinelRef = useCallback(
    (node: Element | null) => {
      observer.current?.disconnect();
      observer.current = null;
      sentinelVisible.current = false;
      if (!node) return;
      observer.current = new IntersectionObserver(
        ([entry]) => {
          sentinelVisible.current = entry.isIntersecting;
          if (entry.isIntersecting) void loadMore();
        },
        // Start before the end is on screen, so scrolling rarely meets a spinner.
        { rootMargin: "0px 0px 400px 0px" },
      );
      observer.current.observe(node);
    },
    [loadMore],
  );

  useEffect(() => () => observer.current?.disconnect(), []);

  /** True when `item` sorts after everything loaded while more rows wait on the server. */
  const beyondLoaded = (list: T[], item: T) =>
    list.length < totalRef.current && list.length > 0 && compare(item, list[list.length - 1]) > 0;

  /** A row the server now has (created, or moved into this list). */
  const insert = useCallback(
    (item: T) => {
      const list = itemsRef.current.filter((existing) => existing.id !== item.id);
      const wasHeld = list.length !== itemsRef.current.length;
      const nextTotal = wasHeld ? totalRef.current : totalRef.current + 1;
      // Past the loaded part it will arrive with a later page, in its place.
      if (beyondLoaded(list, item)) return commit(list, nextTotal);
      commit([...list, item].sort(compare), nextTotal);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, compare],
  );

  /** A row edited in place; it moves if its sort key changed. */
  const update = useCallback(
    (item: T) => {
      if (!itemsRef.current.some((existing) => existing.id === item.id)) return;
      const list = itemsRef.current.filter((existing) => existing.id !== item.id);
      if (beyondLoaded(list, item)) return commit(list, totalRef.current);
      commit([...list, item].sort(compare), totalRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, compare],
  );

  /** A row the server no longer has here (deleted, or moved to another list). */
  const remove = useCallback(
    (id: string) => {
      if (!itemsRef.current.some((item) => item.id === id)) return;
      commit(
        itemsRef.current.filter((item) => item.id !== id),
        Math.max(0, totalRef.current - 1),
      );
    },
    [commit],
  );

  /** For optimistic updates: take one before changing rows, restore it on failure. */
  const snapshot = useCallback(
    (): ListSnapshot<T> => ({ items: itemsRef.current, total: totalRef.current }),
    [],
  );
  const restore = useCallback((saved: ListSnapshot<T>) => commit(saved.items, saved.total), [commit]);

  return {
    items,
    total,
    loading,
    loaded,
    loadingMore,
    hasMore,
    sentinelRef,
    loadMore,
    reload,
    insert,
    update,
    remove,
    snapshot,
    restore,
  };
}
