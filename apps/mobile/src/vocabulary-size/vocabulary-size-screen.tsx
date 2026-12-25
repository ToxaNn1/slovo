import { fill } from '@slovo/contracts';
import type { VocabularySizeResult, VocabularySizeRun } from '@slovo/core';
import { useTokens, VocabularySizeList, VocabularySizeResult as ResultView } from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { ShareCardSheet } from '../share/share-card-sheet';
import { useShell } from '../shell-value';
import { useShown } from '../shown-in-effect';
import { vocabularySizeResultTexts, vocabularySizeShareSubject } from './vocabulary-size';

const strings = editionStrings.vocabularySize;

/** Where the test stands: a list of the run, or its result. */
type Step =
  | { readonly kind: 'list'; readonly run: VocabularySizeRun; readonly place: number }
  | { readonly kind: 'result'; readonly result: VocabularySizeResult };

/**
 * The Vocabulary Size Test «Скільки слів ти знаєш?», opened from its card on
 * the Games hub or from Settings: 4 lists of words to tap, then the result,
 * with its Share Card. ✕ goes back and sets nothing; «Готово» goes back. A
 * draw with nothing goes back at once, as does a finish that fails.
 */
export function VocabularySizeScreen() {
  const { colors } = useTokens();
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const { vocabularySize, rarityRange } = useComposition();
  const { shareCard } = useShell();
  const share = useShown().progressShareCards ? shareCard : undefined;
  const [step, setStep] = useState<Step>();
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  const [sharing, setSharing] = useState(false);
  const draw = useEffectEvent(() => vocabularySize.draw());
  useEffect(() => {
    let open = true;
    draw()
      .then((run) => {
        if (!open) return;
        if (run === undefined) router.back();
        else setStep({ kind: 'list', run, place: 1 });
      })
      .catch((error: unknown) => {
        logError('Could not draw the Vocabulary Size Test', error);
        if (open) router.back();
      });
    return () => {
      open = false;
    };
  }, [router]);

  const place = step?.kind === 'list' ? step.place : undefined;
  const total = step?.kind === 'list' ? step.run.lists.length : 0;
  useEffect(() => {
    if (place === undefined || place === 1) return;
    AccessibilityInfo.announceForAccessibility(
      fill(strings.announcement, { n: String(place), total: String(total) }),
    );
  }, [place, total]);

  const back = () => {
    router.back();
  };
  const next = (run: VocabularySizeRun, at: number) => {
    if (at < run.lists.length) {
      setStep({ kind: 'list', run, place: at + 1 });
      return;
    }
    void keep('the Vocabulary Size Test result', run.finish(tapped)).then((result) => {
      if (result === undefined) router.back();
      else setStep({ kind: 'result', result });
    });
  };

  return (
    <SafeAreaView
      testID="vocabulary-size"
      edges={['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {step?.kind === 'list' && (
        <VocabularySizeList
          testID="vocabulary-size-list"
          items={step.run.lists[step.place - 1] ?? []}
          tapped={tapped}
          onToggle={(key) => {
            setTapped((was) => {
              const now = new Set(was);
              if (!now.delete(key)) now.add(key);
              return now;
            });
          }}
          place={step.place}
          total={step.run.lists.length}
          progress={fill(strings.progress, {
            n: String(step.place),
            total: String(step.run.lists.length),
          })}
          title={strings.title}
          hint={strings.hint}
          next={strings.next}
          close={strings.close}
          onClose={back}
          onNext={() => {
            next(step.run, step.place);
          }}
          bottomInset={bottom}
        />
      )}
      {step?.kind === 'result' && (
        <>
          <ResultView
            testID="vocabulary-size-result"
            lead={strings.result.lead}
            {...vocabularySizeResultTexts(step.result, rarityRange.state)}
            shareLabel={strings.result.share}
            done={strings.result.done}
            onShare={
              share === undefined
                ? undefined
                : () => {
                    setSharing(true);
                  }
            }
            onDone={back}
            bottomInset={bottom}
          />
          {sharing && share !== undefined && (
            <ShareCardSheet
              subject={vocabularySizeShareSubject(step.result)}
              kind="vocabularySize"
              share={share}
              visible
              onClose={() => {
                setSharing(false);
              }}
            />
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
