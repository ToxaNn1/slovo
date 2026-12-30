import { fill } from '@slovo/contracts';
import type { VocabularySizeResult, VocabularySizeRun } from '@slovo/core';
import {
  UndoToastProvider,
  useTokens,
  useUndoToast,
  VocabularySizeList,
  VocabularySizeResult as ResultView,
  VocabularySizeUnclear,
} from '@slovo/ui';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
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

/** How long after a list comes up «Далі» stays deaf, so a double tap never skips a list. */
const DOUBLE_TAP_MS = 400;

/** Where the test stands: a list of the run, its result, no result to tell, or no test to take. */
type Step =
  | { readonly kind: 'list'; readonly run: VocabularySizeRun; readonly place: number }
  | { readonly kind: 'result'; readonly result: VocabularySizeResult }
  | { readonly kind: 'unclear' }
  | { readonly kind: 'none' };

/** Where the test goes when it can't be taken or has nothing to go back to. */
type Home = '/game' | '/settings';

/**
 * The Vocabulary Size Test «Скільки слів ти знаєш?», opened from its card on
 * the Games hub or from Settings: 4 lists of words to tap, then the result,
 * with its Share Card, or the offer to try again when nothing can be told
 * from the taps. ✕ goes back and sets nothing; «Готово» goes back. A draw
 * with nothing opens `home` instead; a finish that fails keeps the last list
 * and says so.
 */
export function VocabularySizeScreen({ home }: { home: Home }) {
  const { colors } = useTokens();
  return (
    <SafeAreaView
      testID="vocabulary-size"
      edges={['top', 'left', 'right']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <UndoToastProvider>
        <Test home={home} />
      </UndoToastProvider>
    </SafeAreaView>
  );
}

/** What VoiceOver hears as the step comes up; nothing for the first list, whose screen it just opened. */
function announcementOf(step: Step | undefined): string | undefined {
  switch (step?.kind) {
    case 'list':
      return step.place === 1
        ? undefined
        : fill(strings.announcement, {
            n: String(step.place),
            total: String(step.run.lists.length),
          });
    case 'result': {
      const { estimate, of } = vocabularySizeResultTexts(step.result, { from: 1, to: 1 });
      return `${strings.result.lead} ${estimate} ${of}`;
    }
    case 'unclear':
      return `${strings.unclear.title}. ${strings.unclear.line}`;
    case 'none':
    case undefined:
      return undefined;
  }
}

function Test({ home }: { home: Home }) {
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const { vocabularySize, rarityRange } = useComposition();
  const { shareCard } = useShell();
  const share = useShown().progressShareCards ? shareCard : undefined;
  const [step, setStep] = useState<Step>();
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  const [finishing, setFinishing] = useState(false);
  const [sharing, setSharing] = useState(false);
  // A retry counts up, so the effect draws again.
  const [attempt, setAttempt] = useState(0);
  const deaf = useRef(false);
  const showToast = useUndoToast();
  const draw = useEffectEvent(() => vocabularySize.draw());
  useEffect(() => {
    let open = true;
    draw()
      .then((run) => {
        if (!open) return;
        setStep(run === undefined ? { kind: 'none' } : { kind: 'list', run, place: 1 });
      })
      .catch((error: unknown) => {
        logError('Could not draw the Vocabulary Size Test', error);
        if (open) setStep({ kind: 'none' });
      });
    return () => {
      open = false;
    };
  }, [attempt]);

  const announcement = announcementOf(step);
  useEffect(() => {
    if (announcement !== undefined) AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(home);
  };
  const next = (run: VocabularySizeRun, at: number) => {
    if (deaf.current) return;
    deaf.current = true;
    if (at < run.lists.length) {
      setStep({ kind: 'list', run, place: at + 1 });
      setTimeout(() => {
        deaf.current = false;
      }, DOUBLE_TAP_MS);
      return;
    }
    setFinishing(true);
    void keep('the Vocabulary Size Test result', run.finish(tapped)).then((outcome) => {
      deaf.current = false;
      setFinishing(false);
      if (outcome === undefined) showToast({ look: 'plate', message: strings.saveFailed });
      else if (outcome.kind === 'counted') setStep({ kind: 'result', result: outcome.result });
      else setStep(outcome);
    });
  };
  const again = () => {
    setTapped(new Set());
    setStep(undefined);
    setAttempt((count) => count + 1);
  };
  if (step?.kind === 'none') return <Redirect href={home} />;

  return (
    <>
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
          progressLabel={fill(strings.announcement, {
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
          busy={finishing}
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
      {step?.kind === 'unclear' && (
        <VocabularySizeUnclear
          testID="vocabulary-size-unclear"
          title={strings.unclear.title}
          line={strings.unclear.line}
          again={strings.unclear.again}
          done={strings.result.done}
          onAgain={again}
          onDone={back}
          bottomInset={bottom}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
