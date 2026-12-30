import { dateParts, fill } from '@slovo/contracts';
import {
  buildShareCardContent,
  formatTimeOfDay,
  localDayOf,
  localTimeOf,
  type Clock,
  type Composition,
} from '@slovo/core';
import { WallpaperCard, type GuideWallpaperLook, type LockScreenClock } from '@slovo/ui';

import { useCompositionRead } from '../composition';
import { deviceClock } from '../device/device-clock';
import { edition, editionStrings } from '../edition/edition';

const strings = editionStrings.settings.wallpaper;

/** The days whose Word the app knows, today's first. */
const readDays = ({ dailyWallpaper }: Composition) => dailyWallpaper.days();

/**
 * Draws the reader's own wallpaper for the guide: today's Word of the Day, or the nearest
 * coming one the app knows, as the daily wallpaper draws it. While the app knows none it is
 * the widget guide's sample, and while it reads, nothing, so no other Word flashes first.
 */
export function useGuideWallpaper() {
  const days = useCompositionRead(readDays, 'Could not read the Word for the wallpaper guide');
  const card = days.status === 'ready' ? days.value?.[0]?.card : undefined;
  const { sample } = editionStrings.widget.guide;
  const content =
    card && buildShareCardContent({ card }, editionStrings, edition.locale, deviceClock);
  const word =
    content?.body.kind === 'word'
      ? { ...content.body, label: content.label }
      : { ...sample, grammar: '', label: sample.lemma };
  return function GuideWallpaper({ width, height, meaningShown }: GuideWallpaperLook) {
    if (days.status === 'loading') return null;
    return (
      <WallpaperCard
        overline={editionStrings.share.wordOfTheDay}
        lemma={word.lemma}
        grammar={word.grammar}
        definition={word.definition}
        label={word.label}
        width={width}
        height={height}
        meaningShown={meaningShown}
      />
    );
  };
}

/** The day and the time on the guide's lock screen: «неділя, 27 грудня» and «20:30». */
export function lockScreenClock(clock: Clock): LockScreenClock {
  const now = clock.now();
  const { year, month, day } = localDayOf(now, clock).date;
  // getUTCDay counts from Sunday; the weekday names start on Monday.
  const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
  return {
    day: fill(strings.day, {
      weekday: strings.weekdays[weekday] ?? '',
      ...dateParts(editionStrings.dates, { day, month }, 'full'),
    }),
    time: formatTimeOfDay(localTimeOf(now, clock)),
  };
}
