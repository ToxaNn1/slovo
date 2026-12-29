import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import { createInTurn, createSubscribers, newestFirst } from '../in-turn';
import type { ReviewXp } from '../knowledge/kept-knowledge-marks';
import {
  answerKnowledge,
  isDue,
  shownMark,
  type KnowledgeMark,
  type KnowledgeRecord,
} from '../knowledge/knowledge-record';
import type { ShownKnowledge } from '../knowledge/knowledge-state';
import { dayNumber, parseLocalDate, todayDate, type LocalDate } from '../local-date';
import type { Clock, Random } from '../ports';
import type { ReadsAgain } from '../read-again';
import type { Subject } from '../subject';
import type { TextComparison } from '../text/text-comparison';
import { staged, writeStaged } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { OWN_WORD_PARTS_OF_SPEECH } from './records';

/** The part of speech of an Own Word, as the reader picked it. */
export type OwnWordPartOfSpeech = (typeof OWN_WORD_PARTS_OF_SPEECH)[number];

/** What the reader writes of an Own Word. */
export interface OwnWordDraft {
  readonly text: string;
  readonly meaning: string;
  readonly partOfSpeech: OwnWordPartOfSpeech;
}

/**
 * A word the reader wrote down. It is not an Entry: it has no rarity, Stress,
 * forms, pictures or sound, and `kind` tells it from one wherever both stand.
 */
export interface OwnWord extends OwnWordDraft {
  readonly kind: 'ownWord';
  readonly ownWordId: string;
  readonly addedAt: Date;
  readonly editedAt: Date;
  /** The local days to its next Review, due at 0 or less; nothing once it is Learned. */
  readonly daysUntilReview: number | undefined;
  /** The mark its screen shows, `review` while it is due. */
  readonly shown: ShownKnowledge;
}

/** The longest text and meaning of an Own Word, in characters: together far inside a Sync record's 8 KB. */
export const OWN_WORD_TEXT_MAX_LENGTH = 60;
export const OWN_WORD_MEANING_MAX_LENGTH = 300;

/** Why an Own Word is refused, for the UI to say in the Edition's words. */
export type OwnWordRefusal =
  | 'empty-text'
  | 'empty-meaning'
  | 'text-too-long'
  | 'meaning-too-long'
  /** Another Own Word has the text, whatever its case, Stress marks and apostrophes. */
  | 'duplicate';

/** The Word of the Edition with the text of a word the reader typed, which they open in its place. */
export interface OwnWordInEdition {
  readonly entryId: string;
  readonly lemma: string;
}

export type OwnWordResult =
  | { readonly ok: true; readonly word: OwnWord }
  | { readonly ok: false; readonly reason: OwnWordRefusal }
  /** The Edition has a Word with the text: nothing is kept, and the reader is shown its Word. */
  | { readonly ok: false; readonly reason: 'in-edition'; readonly word: OwnWordInEdition };

/** The undo of one delete, which `OwnWords.restore` takes. */
export interface DeletedOwnWord {
  readonly ownWordId: string;
}

/** The places the reader decides about under «Де показувати», each off until they turn it on. */
export const OWN_WORD_PLACES = ['feed', 'games', 'widget', 'notifications'] as const;
export type OwnWordPlace = (typeof OWN_WORD_PLACES)[number];
export type OwnWordPlaces = Readonly<Record<OwnWordPlace, boolean>>;

/** The reader's Own Words, read once when they open; none, and none changed, with `ownWords` off. */
export interface OwnWords {
  /** The Own Words, newest first; the same array until something changes. */
  readonly list: readonly OwnWord[];
  get(ownWordId: string): OwnWord | undefined;
  /** Where the reader has them shown besides Review, Collections and Search. */
  readonly places: OwnWordPlaces;
  /** Keeps whether they are shown in the place and tells the subscribers, so they leave it at once. */
  setPlace(place: OwnWordPlace, shown: boolean): Promise<void>;
  /** The Own Words the place may show, newest first: none while it, or `ownWords`, is off. */
  shownIn(place: OwnWordPlace): readonly OwnWord[];
  /**
   * Adds the word, Unknown from the start, so its first Review is tomorrow. A
   * text the Edition has a Word of is refused with `in-edition` and that Word,
   * however fast the reader taps, as it is looked up on the device.
   */
  add(draft: OwnWordDraft): Promise<OwnWordResult>;
  /**
   * Changes the word, its mark and Review as they are. Nothing for a word that
   * doesn't exist. A new text the Edition has a Word of is refused as `add` refuses it.
   */
  edit(ownWordId: string, draft: OwnWordDraft): Promise<OwnWordResult | undefined>;
  /** Deletes the word with its mark. Its places in Collections stay kept and read as absent. */
  delete(ownWordId: string): Promise<DeletedOwnWord | undefined>;
  /** Brings a deleted word back exactly as it was, its mark too, whichever composition deleted it. */
  restore(deleted: DeletedOwnWord): Promise<void>;
  /**
   * Answers the word today by the interval rule of an Entry; the mark it
   * shows already changes nothing. A Review answer earns its XP. It counts
   * nothing for the Community Counters or Analytics.
   */
  mark(ownWordId: string, mark: KnowledgeMark): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const { ownWords: wordRecords, ownWordKnowledge: markRecords } = userStateRecords;
const placeRecords = {
  feed: userStateRecords.ownWordsInFeed,
  games: userStateRecords.ownWordsInGames,
  widget: userStateRecords.ownWordsInWidget,
  notifications: userStateRecords.ownWordsInNotifications,
} as const;

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 12;
const ID_ATTEMPTS = 5;

/** What every id of an Own Word starts with; no Entry id does (`ID_PREFIX`). */
const OWN_WORD_ID_PREFIX = 'own-';
export const isOwnWordId = (id: string): boolean => id.startsWith(OWN_WORD_ID_PREFIX);

interface Kept extends OwnWordDraft {
  readonly addedAt: string;
  readonly editedAt: string;
}

/** The deletes still known, by their undo; outside every composition, as the undo outlives a reopen. */
const deletions = new WeakMap<DeletedOwnWord, { word: Kept; mark: KnowledgeRecord | undefined }>();

const lengthOf = (text: string) => Array.from(text).length;

const NONE: readonly OwnWord[] = [];
const newest = newestFirst<OwnWord>(
  (word) => word.addedAt,
  (word) => word.ownWordId,
);

/** Opens the Own Words over the user state, for the Core composition. */
export async function openOwnWords({
  edition,
  userState,
  clock,
  random,
  comparison,
  dayStarted,
  xp,
  analytics,
  editionWord,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: UserState;
  clock: Clock;
  random: Random;
  comparison: Pick<TextComparison, 'key' | 'isApostrophe' | 'apostrophe'>;
  /** The new local day, which the days until a Review follow. */
  dayStarted: Pick<Subject<LocalDate>, 'subscribe'>;
  xp: ReviewXp;
  analytics: Pick<Analytics, 'track'>;
  /** The Edition's Word of the text, as Search finds it on the device; none when it has none. */
  editionWord: (text: string) => Promise<OwnWordInEdition | undefined>;
}): Promise<OwnWords & ReadsAgain> {
  const on = () => edition.isFeatureEnabled('ownWords');
  const read = () => Promise.all([userState.list(wordRecords), userState.list(markRecords)]);
  let [words, marks]: [ReadonlyMap<string, Kept>, ReadonlyMap<string, KnowledgeRecord>] =
    await read();
  async function readPlaces(): Promise<OwnWordPlaces> {
    const [feed, games, widget, notifications] = await Promise.all([
      userState.read(placeRecords.feed),
      userState.read(placeRecords.games),
      userState.read(placeRecords.widget),
      userState.read(placeRecords.notifications),
    ]);
    return {
      feed: feed ?? false,
      games: games ?? false,
      widget: widget ?? false,
      notifications: notifications ?? false,
    };
  }
  let places = await readPlaces();
  const inTurn = createInTurn();
  const subscribers = createSubscribers();

  function viewOf(ownWordId: string, { addedAt, editedAt, ...draft }: Kept): OwnWord {
    const today = todayDate(clock);
    // A word whose mark is still to come with a later page of a pull is due at once.
    const record = marks.get(ownWordId);
    const days =
      record === undefined
        ? 0
        : record.reviewDay === null
          ? undefined
          : dayNumber(parseLocalDate(record.reviewDay)) - dayNumber(today);
    return {
      kind: 'ownWord',
      ownWordId,
      ...draft,
      addedAt: new Date(addedAt),
      editedAt: new Date(editedAt),
      daysUntilReview: days,
      shown: shownMark(record, today) ?? 'review',
    };
  }
  const listed = () => [...words].map(([id, word]) => viewOf(id, word)).sort(newest);
  let list = listed();
  const get = (ownWordId: string) =>
    on() ? list.find((word) => word.ownWordId === ownWordId) : undefined;

  function changed(): void {
    list = listed();
    subscribers.tell();
  }
  dayStarted.subscribe(changed);

  /** One line of plain text: NFC, the Edition's one apostrophe, single spaces, nothing Sync can't keep. */
  const clean = (text: string) =>
    Array.from(text.normalize('NFC').replace(/\p{Cs}/gu, ''), (character) =>
      comparison.apostrophe !== undefined && comparison.isApostrophe(character)
        ? comparison.apostrophe
        : character,
    )
      .join('')
      .replace(/[\s\p{Cc}]+/gu, ' ')
      .trim();

  /** The draft as it is kept, or why it is refused for the word `ownId`, or for a new one. */
  function checked(draft: OwnWordDraft, ownId?: string): OwnWordDraft | OwnWordRefusal {
    const text = clean(draft.text);
    const meaning = clean(draft.meaning);
    const key = comparison.key(text, 'definition');
    if (key === '') return 'empty-text';
    if (meaning === '') return 'empty-meaning';
    if (lengthOf(text) > OWN_WORD_TEXT_MAX_LENGTH) return 'text-too-long';
    if (lengthOf(meaning) > OWN_WORD_MEANING_MAX_LENGTH) return 'meaning-too-long';
    const taken = [...words].some(
      ([id, word]) => id !== ownId && comparison.key(word.text, 'definition') === key,
    );
    return taken ? 'duplicate' : { text, meaning, partOfSpeech: draft.partOfSpeech };
  }

  function newId(): string {
    for (let attempt = 0; attempt < ID_ATTEMPTS; attempt += 1) {
      const id = `${OWN_WORD_ID_PREFIX}${Array.from(
        { length: ID_LENGTH },
        () => ID_ALPHABET[Math.floor(random.next() * ID_ALPHABET.length)],
      ).join('')}`;
      if (!words.has(id)) return id;
    }
    throw new Error('The random port gave no free Own Word id.');
  }

  /** Writes the word and its mark together, then keeps both. */
  async function put(id: string, word: Kept, mark: KnowledgeRecord | undefined): Promise<OwnWord> {
    await userState.write(
      new Map([...wordRecords.record(id).change(word), ...markRecords.record(id).change(mark)]),
    );
    words = new Map([...words, [id, word]]);
    if (mark !== undefined) marks = new Map([...marks, [id, mark]]);
    changed();
    return viewOf(id, word);
  }

  async function add(draft: OwnWordDraft): Promise<OwnWordResult> {
    if (!on()) throw new Error('Own Words are off in this Edition.');
    const kept = checked(draft);
    if (typeof kept === 'string') return { ok: false, reason: kept };
    const there = await editionWord(kept.text);
    if (there !== undefined) return { ok: false, reason: 'in-edition', word: there };
    const at = clock.now().toISOString();
    const mark = { ...answerKnowledge(undefined, 'unknown', todayDate(clock)), markedAt: at };
    const word = await put(newId(), { ...kept, addedAt: at, editedAt: at }, mark);
    void analytics.track('ownWordAdded', {}).catch(() => undefined);
    return { ok: true, word };
  }

  async function edit(id: string, draft: OwnWordDraft): Promise<OwnWordResult | undefined> {
    const word = words.get(id);
    if (!on() || word === undefined) return undefined;
    const kept = checked(draft, id);
    if (typeof kept === 'string') return { ok: false, reason: kept };
    // A text kept before is not held against the word, so its meaning can always change.
    const key = (text: string) => comparison.key(text, 'definition');
    const there = key(kept.text) === key(word.text) ? undefined : await editionWord(kept.text);
    if (there !== undefined) return { ok: false, reason: 'in-edition', word: there };
    const next = { ...kept, addedAt: word.addedAt, editedAt: clock.now().toISOString() };
    await userState.write(wordRecords.record(id).change(next));
    words = new Map([...words, [id, next]]);
    changed();
    return { ok: true, word: viewOf(id, next) };
  }

  async function deleteWord(id: string): Promise<DeletedOwnWord | undefined> {
    const word = words.get(id);
    if (!on() || word === undefined) return undefined;
    const deleted: DeletedOwnWord = Object.freeze({ ownWordId: id });
    deletions.set(deleted, { word, mark: marks.get(id) });
    await userState.write(
      new Map([
        ...wordRecords.record(id).change(undefined),
        ...markRecords.record(id).change(undefined),
      ]),
    );
    words = new Map([...words].filter(([other]) => other !== id));
    marks = new Map([...marks].filter(([other]) => other !== id));
    changed();
    void analytics.track('ownWordDeleted', {}).catch(() => undefined);
    return deleted;
  }

  async function restore(deleted: DeletedOwnWord): Promise<void> {
    const deletion = deletions.get(deleted);
    if (deletion === undefined || words.has(deleted.ownWordId)) return;
    await put(deleted.ownWordId, deletion.word, deletion.mark);
  }

  async function mark(id: string, answer: KnowledgeMark): Promise<void> {
    const today = todayDate(clock);
    const record = marks.get(id);
    if (!on() || !words.has(id) || shownMark(record, today) === answer) return;
    const next = {
      ...answerKnowledge(record, answer, today),
      markedAt: clock.now().toISOString(),
    };
    await writeStaged(userState, [
      staged(markRecords.record(id).change(next)),
      isDue(record, today) ? xp.award({ source: 'review-answer', entryId: id }) : undefined,
    ]);
    marks = new Map([...marks, [id, next]]);
    changed();
  }

  async function setPlace(place: OwnWordPlace, shown: boolean): Promise<void> {
    if (!on() || places[place] === shown) return;
    const record = placeRecords[place];
    await userState.write(record.change(shown));
    places = { ...places, [place]: shown };
    subscribers.tell();
    // The switch alone, never a word: `settings.` is only where it is kept.
    const setting = record.key.replace('settings.', '');
    void analytics.track('settingChanged', { setting, value: shown }).catch(() => undefined);
  }

  return {
    get places() {
      return places;
    },
    setPlace: (place, shown) => inTurn(() => setPlace(place, shown)),
    shownIn: (place) => (on() && places[place] ? list : NONE),
    get list() {
      return on() ? list : NONE;
    },
    get,
    add: (draft) => inTurn(() => add(draft)),
    edit: (id, draft) => inTurn(() => edit(id, draft)),
    delete: (id) => inTurn(() => deleteWord(id)),
    restore: (deleted) => inTurn(() => restore(deleted)),
    mark: (id, answer) => inTurn(() => mark(id, answer)),
    readAgain: () =>
      inTurn(async () => {
        const before = JSON.stringify([list, places]);
        [[words, marks], places] = await Promise.all([read(), readPlaces()]);
        if (JSON.stringify([listed(), places]) === before) return false;
        changed();
        return true;
      }),
    subscribe: subscribers.subscribe,
  };
}
