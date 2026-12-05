import type { Random } from '../ports';
import type { XpRecord } from './records';
import { foldXpLog, type XpLogFold, type XpLogRules } from './xp-log-fold';

/** The records of the XP log kept in memory for the session, and their fold. */
export interface XpLogRecords {
  /** Every record kept, by id, in the order kept. */
  readonly records: ReadonlyMap<string, XpRecord>;
  /** The fold of the records kept, as it stands now: read it anew after each `keep`. */
  readonly folded: XpLogFold;
  /**
   * The id of a record kept once per Badge, per day or per date range, made
   * anew after each reset marker, so a Badge is earned again and a day is met
   * again after a Progress reset.
   */
  readonly scoped: (id: string) => string;
  /**
   * Keeps a record in the log and folds it into what the log derives. A goal
   * in Words changes what the records after it count, and a record under an
   * id already kept takes another's place, so either folds the log anew.
   */
  readonly keep: (id: string, record: XpRecord) => void;
  /** An id no other device makes: the instant, a random part and this session's count. */
  readonly newId: (at: Date) => string;
  /** The id of a wrong answer: no draw from `random`, so a Game's own draws stay as they were. */
  readonly wrongAnswerId: (at: Date) => string;
}

/** The XP log's records kept from `kept`, folded by the Edition's `rules`. */
export function xpLogRecords({
  kept,
  rules,
  random,
}: {
  kept: Iterable<readonly [string, XpRecord]> | undefined;
  rules: XpLogRules;
  random: Random;
}): XpLogRecords {
  const records = new Map<string, XpRecord>(kept);
  /** The fold of every record kept, in the order kept. */
  const foldAll = () => foldXpLog(records, rules);
  let folded = foldAll();
  /** Tells the records of one session apart when the clock and the random source stand still. */
  let sequence = 0;

  return {
    records,
    get folded() {
      return folded;
    },
    scoped: (id) => (folded.marker === undefined ? id : `${id}~${folded.marker.id}`),
    keep(id, record) {
      const anew = records.has(id) || record.kind === 'word-goal' || record.kind === 'reset';
      records.set(id, record);
      if (anew) folded = foldAll();
      else folded.add(id, record);
    },
    newId(at) {
      const randomPart = Math.floor(random.next() * 36 ** 8)
        .toString(36)
        .padStart(8, '0');
      sequence += 1;
      return `${at.getTime().toString(36)}-${randomPart}-${sequence.toString(36)}`;
    },
    wrongAnswerId(at) {
      sequence += 1;
      return `${at.getTime().toString(36)}-wrong-${sequence.toString(36)}`;
    },
  };
}
