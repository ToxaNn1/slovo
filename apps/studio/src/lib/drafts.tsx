import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { cn } from './utils';

/*
 * Form drafts: every studio form field is kept in the browser's storage on
 * every change, so a closed tab or a reload loses nothing. The URL carries
 * only the draft's id (`?draft=k3f9a`); the values stay on this device.
 */

/** The part of the browser's `localStorage` the drafts use. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** A page's drafts in the browser's storage; every call survives a storage that refuses. */
export interface Drafts {
  /** The id of the page's most recently changed draft, or null. */
  latest(page: string): string | null;
  newId(): string;
  /** The draft's stored fields, `form/name` → value; empty when there is none. */
  read(page: string, id: string): Readonly<Record<string, unknown>>;
  write(page: string, id: string, field: string, value: unknown): void;
  /** Forgets one form's fields; a draft left with none is removed. */
  clear(page: string, id: string, form: string): void;
  /** Removes drafts older than the limit and entries that cannot be read. */
  prune(): void;
}

const PREFIX = 'studio-draft:';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const keyOf = (page: string, id: string) => `${PREFIX}${page}:${id}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

interface Entry {
  savedAt: number;
  fields: Record<string, unknown>;
}

/** Parses a stored entry once, where it enters; anything else is null. */
function parseEntry(raw: string | null): Entry | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || typeof value['savedAt'] !== 'number' || !isRecord(value['fields'])) {
      return null;
    }
    return { savedAt: value['savedAt'], fields: value['fields'] };
  } catch {
    return null;
  }
}

const randomId = () => Math.random().toString(36).slice(2, 7).padEnd(5, '0');

/** The drafts over a storage; time and the new ids are injected for tests. */
export function draftStore({
  storage,
  now = () => Date.now(),
  newId = randomId,
  maxAgeMs = MAX_AGE_MS,
}: {
  storage: () => DraftStorage | null;
  now?: () => number;
  newId?: () => string;
  maxAgeMs?: number;
}): Drafts {
  /** Runs against the storage; a missing or refusing storage gives the fallback. */
  const using = <T,>(fallback: T, act: (store: DraftStorage) => T): T => {
    try {
      const store = storage();
      return store === null ? fallback : act(store);
    } catch {
      return fallback;
    }
  };
  const keys = (store: DraftStorage) => {
    const found: string[] = [];
    for (let at = 0; at < store.length; at += 1) {
      const key = store.key(at);
      if (key?.startsWith(PREFIX) === true) found.push(key);
    }
    return found;
  };
  const save = (store: DraftStorage, key: string, fields: Record<string, unknown>) => {
    if (Object.keys(fields).length === 0) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ savedAt: now(), fields }));
  };
  return {
    latest: (page) =>
      using(null, (store) => {
        const own = `${PREFIX}${page}:`;
        let best: { id: string; savedAt: number } | null = null;
        for (const key of keys(store)) {
          if (!key.startsWith(own)) continue;
          const entry = parseEntry(store.getItem(key));
          if (entry !== null && (best === null || entry.savedAt > best.savedAt)) {
            best = { id: key.slice(own.length), savedAt: entry.savedAt };
          }
        }
        return best?.id ?? null;
      }),
    newId,
    read: (page, id) =>
      using({}, (store) => parseEntry(store.getItem(keyOf(page, id)))?.fields ?? {}),
    write: (page, id, field, value) => {
      using(undefined, (store) => {
        const key = keyOf(page, id);
        const fields = parseEntry(store.getItem(key))?.fields ?? {};
        save(store, key, { ...fields, [field]: value });
      });
    },
    clear: (page, id, form) => {
      using(undefined, (store) => {
        const key = keyOf(page, id);
        const fields = parseEntry(store.getItem(key))?.fields ?? {};
        save(
          store,
          key,
          Object.fromEntries(
            Object.entries(fields).filter(([name]) => !name.startsWith(`${form}/`)),
          ),
        );
      });
    },
    prune: () => {
      using(undefined, (store) => {
        for (const key of keys(store)) {
          const entry = parseEntry(store.getItem(key));
          if (entry === null || now() - entry.savedAt > maxAgeMs) store.removeItem(key);
        }
      });
    },
  };
}

/** The drafts in this browser's `localStorage`. */
export const browserDrafts = (): Drafts =>
  draftStore({ storage: () => (typeof localStorage === 'undefined' ? null : localStorage) });

interface Scope {
  drafts: Drafts;
  page: string;
  id: string;
  /** Bumped by «Очистити»: a form's fields go back to their start. */
  epochs: Readonly<Record<string, number>>;
  clear: (form: string) => void;
}

const DraftContext = createContext<Scope | null>(null);

/**
 * One page's draft. `id` is the URL's draft id; without one the page's latest
 * draft opens (or a new one) and `onId` puts its id in the URL.
 */
export function DraftScope({
  drafts,
  page,
  id: urlId,
  onId,
  children,
}: {
  drafts: Drafts;
  page: string;
  id: string | undefined;
  onId: (id: string) => void;
  children: ReactNode;
}) {
  // The draft last open here: a link without `?draft=` (the tab bar) keeps it.
  const [known, setKnown] = useState(() => {
    drafts.prune();
    return urlId ?? drafts.latest(page) ?? drafts.newId();
  });
  if (urlId !== undefined && urlId !== known) setKnown(urlId);
  const id = urlId ?? known;
  useEffect(() => {
    if (urlId === undefined) onId(id);
  }, [urlId, id, onId]);
  const [epochs, setEpochs] = useState<Readonly<Record<string, number>>>({});
  const clear = useCallback(
    (form: string) => {
      drafts.clear(page, id, form);
      setEpochs((now) => ({ ...now, [form]: (now[form] ?? 0) + 1 }));
    },
    [drafts, page, id],
  );
  const scope = useMemo(
    () => ({ drafts, page, id, epochs, clear }),
    [drafts, page, id, epochs, clear],
  );
  // Another draft id opens its own fields.
  return (
    <DraftContext.Provider key={id} value={scope}>
      {children}
    </DraftContext.Provider>
  );
}

/** Reads a stored value back, or undefined when it is not one the field takes. */
export type DraftParse<T> = (raw: unknown) => T | undefined;

export const text: DraftParse<string> = (raw) => (typeof raw === 'string' ? raw : undefined);
export const number: DraftParse<number> = (raw) =>
  typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
export const flag: DraftParse<boolean> = (raw) => (typeof raw === 'boolean' ? raw : undefined);
export const oneOf =
  <T,>(options: readonly T[]): DraftParse<T> =>
  (raw) =>
    options.find((option) => option === raw);
/** A field checked by a contracts schema. */
export const schema =
  <T,>(checked: {
    safeParse: (raw: unknown) => { success: true; data: T } | { success: false };
  }): DraftParse<T> =>
  (raw) => {
    const result = checked.safeParse(raw);
    return result.success ? result.data : undefined;
  };
/** A list whose every item reads; otherwise the whole list is dropped. */
export const listOf =
  <T,>(parse: DraftParse<T>): DraftParse<T[]> =>
  (raw) => {
    if (!Array.isArray(raw)) return undefined;
    const items: T[] = [];
    for (const item of raw) {
      const read = parse(item);
      if (read === undefined) return undefined;
      items.push(read);
    }
    return items;
  };
/** A field that may be empty. */
export const orNull =
  <T,>(parse: DraftParse<T>): DraftParse<T | null> =>
  (raw) =>
    raw === null ? null : parse(raw);

/**
 * `useState` for a form field whose value is kept in the page's draft on every
 * change and restored when the page opens again. Outside a DraftScope it is a
 * plain `useState`.
 */
export function useDraftState<T>(
  form: string,
  name: string,
  initial: T,
  parse: DraftParse<T>,
): readonly [T, (next: T) => void] {
  const scope = useContext(DraftContext);
  const field = `${form}/${name}`;
  const epoch = scope?.epochs[form] ?? 0;
  const [held, setHeld] = useState(() => {
    const raw = scope?.drafts.read(scope.page, scope.id)[field];
    return { epoch, value: raw === undefined ? initial : (parse(raw) ?? initial) };
  });
  const value = held.epoch === epoch ? held.value : initial;
  const set = (next: T) => {
    setHeld({ epoch, value: next });
    scope?.drafts.write(scope.page, scope.id, field, next);
  };
  return [value, set] as const;
}

/** «Очистити»: resets one form's fields and forgets them; nothing outside a DraftScope. */
export function ClearDraft({ form, className }: { form: string; className?: string }) {
  const scope = useContext(DraftContext);
  if (scope === null) return null;
  return (
    <button
      type="button"
      className={cn(
        'min-h-11 self-end px-1 text-[15px] font-semibold text-muted-foreground',
        className,
      )}
      onClick={() => {
        scope.clear(form);
      }}
    >
      Очистити
    </button>
  );
}
