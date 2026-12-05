import { SNAPSHOT_BANDS, type SnapshotNumber } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';

import { adminApi } from '../api';
import type { periodDays } from '../filters';
import { BarList } from './bar-list';
import { SkeletonCard } from './ui/skeleton';

/** A band of a number: its lowest and its highest, `null` for the last, open one. */
interface Band {
  readonly lowest: number;
  readonly highest: number | null;
}

/** The band whose lowest number is `key`, or `undefined` for a key the code never names. */
function bandOf(number: SnapshotNumber, key: string): Band | undefined {
  const bands = SNAPSHOT_BANDS[number];
  const index = bands.findIndex((lowest) => String(lowest) === key);
  if (index === -1) return undefined;
  const next = bands[index + 1];
  return { lowest: bands[index] ?? 0, highest: next === undefined ? null : next - 1 };
}

/** «день», «дні» or «днів» after `count`. */
function daysWord(count: number) {
  const last = count % 10;
  const lastTwo = count % 100;
  if (last === 1 && lastTwo !== 11) return 'день';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'дні';
  return 'днів';
}

/** A count's band: the word for none, one number, a range, or «і більше». */
const countBand =
  (none: string) =>
  ({ lowest, highest }: Band) => {
    if (highest === 0) return none;
    if (highest === null) return `${String(lowest)} і більше`;
    return highest === lowest ? String(lowest) : `${String(lowest)}–${String(highest)}`;
  };

/** The Ukrainian name of each band of each number. */
const BAND_NAMES: Readonly<Record<SnapshotNumber, (band: Band) => string>> = {
  streak: ({ lowest, highest }) => {
    if (highest === null) return `${String(lowest)} днів і більше`;
    if (highest === lowest) return `${String(lowest)} ${daysWord(lowest)}`;
    return `${String(lowest)}–${String(highest)} ${daysWord(highest)}`;
  },
  level: ({ lowest, highest }) => {
    if (highest === null) return `Рівень ${String(lowest)} і вище`;
    return highest === lowest
      ? `Рівень ${String(lowest)}`
      : `Рівні ${String(lowest)}–${String(highest)}`;
  },
  favorites: countBand('Жодного'),
  collections: countBand('Жодної'),
  known: countBand('Жодного'),
};

/** The cards of the weekly snapshots, in the order «Звички й поступ» draws them. */
const CARDS: readonly { readonly number: SnapshotNumber; readonly label: string }[] = [
  { number: 'streak', label: 'Довжина серії' },
  { number: 'level', label: 'Рівень читача' },
  { number: 'favorites', label: 'Слів в обраному' },
  { number: 'collections', label: 'Добірок' },
  { number: 'known', label: 'Знайомих слів' },
];

/**
 * The readers by band of the five numbers of their newest weekly snapshot in
 * the period, one card per number, «Немає даних» while the event never came.
 */
export function ReaderSnapshots({
  editionId,
  days,
  className,
}: {
  readonly editionId: string;
  readonly days: ReturnType<typeof periodDays>;
  readonly className: string;
}) {
  const snapshots = useQuery({
    queryKey: ['analyticsSnapshots', editionId, days],
    queryFn: () => adminApi.analyticsSnapshots({ editionId, ...days }),
    retry: false,
  });
  const data = snapshots.data;
  if (snapshots.isError) return null;
  return (
    <>
      {CARDS.map(({ number, label }) =>
        data === undefined ? (
          <SkeletonCard key={number} shape="list" className={className} />
        ) : (
          <BarList
            key={number}
            label={label}
            meta="читачі"
            rows={data[number]}
            keyLabel={(key) => {
              const band = bandOf(number, key);
              return band === undefined ? undefined : BAND_NAMES[number](band);
            }}
            className={className}
          />
        ),
      )}
    </>
  );
}
