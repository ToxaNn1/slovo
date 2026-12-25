import { StatsPill, StatsSheet, type MoodDays } from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { useSubscribed } from '../opening';
import { useShown } from '../shown-in-effect';

/**
 * The Stats pill (the flame alone while the Streak is hidden), and the stats
 * sheet it opens, both kept up to date while
 * they show, as the reader is shown the statistics, with the days by Mood
 * counted each time the sheet opens. Its «Грати зараз» closes it and opens
 * the Game tab, which opens on the mode last picked, and starts no Game; with
 * the Game off it is left out.
 */
export function StatsPillAndSheet() {
  const everyShown = useShown();
  const shown = everyShown.stats;
  const gameShown = everyShown.tabs.includes('game');
  const router = useRouter();
  const source = useComposition().progress;
  const progress = useSubscribed(source, ({ state }) => state);
  const [open, setOpen] = useState(false);
  const mood = useComposition().mood;
  const [moodDays, setMoodDays] = useState<readonly MoodDays[]>([]);
  useEffect(() => {
    if (!open) return;
    let current = true;
    mood
      .daysByMood()
      .then((days) => {
        if (current)
          setMoodDays(mood.moods.map((each) => ({ mood: each, days: days.get(each.id) ?? 0 })));
      })
      .catch((error: unknown) => {
        logError('Could not read the Mood days', error);
      });
    return () => {
      current = false;
    };
  }, [open, mood]);
  if (shown === undefined) return null;
  return (
    <>
      <StatsPill
        streak={progress.streak}
        hideStreak={!shown.streak}
        onPress={() => {
          setOpen(true);
        }}
      />
      <StatsSheet
        visible={open}
        stats={progress}
        hideStreak={!shown.streak}
        knowledge={shown.knowledge}
        moodDays={moodDays}
        onClose={() => {
          setOpen(false);
        }}
        onPlay={
          gameShown
            ? () => {
                setOpen(false);
                router.navigate('/game');
              }
            : undefined
        }
      />
    </>
  );
}
