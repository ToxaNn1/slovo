import {
  OWN_WORD_PARTS_OF_SPEECH,
  type OwnWordDraft,
  type OwnWordPartOfSpeech,
  type OwnWordRefusal,
} from '@slovo/core';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';

import { capitalised } from '../entries/capitalised';
import { Button } from '../primitives/Button';
import { Chip } from '../primitives/Chip';
import { RowChevron } from '../primitives/RowChevron';
import { ProblemLine, TextField } from '../primitives/TextField';
import { TitledSheet } from '../primitives/TitledSheet';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { minTouchTarget, ownWordDrawing, roleTextSize, typeStyle } from '../tokens';

/** A Word the Edition already has of the text in the form. */
export interface EditionWord {
  readonly entryId: string;
  readonly lemma: string;
}

/**
 * Why a save keeps nothing: a refusal of a field, or the Edition's Word of the
 * text, found by the Core when Save came before the form's own look-up.
 */
export type OwnWordSaveRefusal = OwnWordRefusal | { readonly inEdition: EditionWord };

const EMPTY: OwnWordDraft = { text: '', meaning: '', partOfSpeech: 'noun' };

/** Which field each refusal is about. */
const fieldOf: Record<OwnWordRefusal, 'text' | 'meaning'> = {
  'empty-text': 'text',
  'text-too-long': 'text',
  duplicate: 'text',
  'empty-meaning': 'meaning',
  'meaning-too-long': 'meaning',
};
const refusalKey = {
  'empty-text': 'emptyText',
  'text-too-long': 'textTooLong',
  duplicate: 'duplicate',
  'empty-meaning': 'emptyMeaning',
  'meaning-too-long': 'meaningTooLong',
} as const satisfies Record<OwnWordRefusal, string>;

type Problem = { readonly kind: 'refused'; readonly reason: OwnWordRefusal } | { kind: 'failed' };

/**
 * The form of an Own Word (mock-up 10.1): the word, its meaning, the part of
 * speech and «Зберегти», which stands over the keyboard. While the reader
 * types a new text, a Word the Edition has already shows under it and opens on
 * a tap, and «Зберегти» rests. A refused word stays as typed, with the reason
 * under its field. The keyboard rises only on a tap on a field.
 */
export function OwnWordSheet({
  visible,
  initial = EMPTY,
  findWord,
  onOpenWord,
  onSave,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  /** What the form opens with: the word being changed, or the query Search found nothing for. */
  initial?: OwnWordDraft | undefined;
  /** The Word the Edition has of the text, if any. */
  findWord: (text: string) => Promise<EditionWord | undefined>;
  onOpenWord: (word: EditionWord) => void;
  /** Resolves to why the word is refused, or to nothing once it is kept. Rejects when it could not be kept. */
  onSave: (draft: OwnWordDraft) => Promise<OwnWordSaveRefusal | undefined>;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
}) {
  const { strings, voice } = useEdition();
  const { ownWords } = strings;
  const { form } = ownWords;
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState<Problem>();
  const [found, setFound] = useState<{ readonly text: string; readonly word: EditionWord }>();
  const [open, setOpen] = useState(visible);
  const meaningField = useRef<TextInputInstance>(null);
  const saving = useRef(false);
  // Each opening starts from the word as it is now, with nothing refused.
  if (open !== visible) {
    setOpen(visible);
    if (visible) {
      setDraft(initial);
      setProblem(undefined);
    }
  }

  // The word being changed was kept once, so its own text is not held against it.
  const changing = initial.meaning !== '';
  const wanted = !visible || (changing && draft.text === initial.text) ? '' : draft.text;
  useEffect(() => {
    if (wanted.trim() === '') return undefined;
    let current = true;
    findWord(wanted).then(
      (word) => {
        if (current) setFound(word === undefined ? undefined : { text: wanted, word });
      },
      (error: unknown) => {
        // Not known to be there: the form goes on without the notice.
        console.error('Could not look the word up in the Edition', error);
      },
    );
    return () => {
      current = false;
    };
  }, [findWord, wanted]);
  const exists = found?.text === wanted ? found.word : undefined;

  const existsTitle =
    exists === undefined
      ? undefined
      : fill(form.exists.title, { word: capitalised(exists.lemma, voice.accessibilityLanguage) });

  function change(next: Partial<OwnWordDraft>) {
    setDraft({ ...draft, ...next });
    setProblem(undefined);
  }

  async function save() {
    if (saving.current || exists !== undefined) return;
    saving.current = true;
    try {
      const reason = await onSave(draft);
      if (typeof reason === 'object') {
        // The notice of the Edition's Word shows as the look-up would show it; the text stays.
        setFound({ text: draft.text, word: reason.inEdition });
        setProblem(undefined);
      } else setProblem(reason === undefined ? undefined : { kind: 'refused', reason });
    } catch (error) {
      // Nothing was kept: the form stays as the reader typed it, to try again.
      console.error('Could not keep the Own Word', error);
      setProblem({ kind: 'failed' });
    } finally {
      saving.current = false;
    }
  }

  const problemOf = (field: 'text' | 'meaning') =>
    problem?.kind === 'refused' && fieldOf[problem.reason] === field
      ? form.refusal[refusalKey[problem.reason]]
      : undefined;

  return (
    <TitledSheet
      visible={visible}
      title={ownWords.one}
      cancelLabel={form.cancel}
      onClose={onClose}
      onDismissed={onDismissed}
      testID="own-word-sheet"
      footer={
        <Button
          testID="own-word-save"
          label={form.save}
          disabled={exists !== undefined}
          accessibilityHint={existsTitle}
          onPress={() => void save()}
        />
      }
    >
      <TextField
        testID="own-word-text"
        label={form.text}
        labelInside
        value={draft.text}
        onChangeText={(text) => {
          change({ text });
        }}
        problem={problemOf('text')}
        problemCause={problem}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => {
          meaningField.current?.focus();
        }}
      />
      {exists !== undefined && existsTitle !== undefined && (
        <ExistsNotice
          title={existsTitle}
          onPress={() => {
            onOpenWord(exists);
          }}
        />
      )}
      <TextField
        ref={meaningField}
        testID="own-word-meaning"
        label={form.meaning}
        labelInside
        multiline
        value={draft.meaning}
        onChangeText={(meaning) => {
          change({ meaning });
        }}
        problem={problemOf('meaning')}
        problemCause={problem}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
      />
      <View style={styles.parts}>
        {OWN_WORD_PARTS_OF_SPEECH.map((partOfSpeech: OwnWordPartOfSpeech) => (
          <Chip
            key={partOfSpeech}
            testID={`own-word-part-${partOfSpeech}`}
            label={ownWords.partsOfSpeech[partOfSpeech]}
            accessibilityLabel={`${form.partOfSpeech}: ${ownWords.partsOfSpeech[partOfSpeech]}`}
            on={draft.partOfSpeech === partOfSpeech}
            onPress={() => {
              change({ partOfSpeech });
            }}
          />
        ))}
      </View>
      <ProblemLine
        testID="own-word-failed"
        problem={problem?.kind === 'failed' ? form.failed : undefined}
        cause={problem}
      />
    </TitledSheet>
  );
}

/**
 * «… уже є в SLOVO» under the word's field, which VoiceOver announces as it
 * shows, after the letter it is reading; a tap opens that Word.
 */
function ExistsNotice({ title, onPress }: { title: string; onPress: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const { exists } = strings.ownWords.form;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibilityWithOptions(title, { queue: true });
  }, [title]);
  return (
    <Pressable
      testID="own-word-exists"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${exists.message}`}
      {...voice}
      onPress={onPress}
      style={[styles.notice, { backgroundColor: colors.surfaceSunken }]}
    >
      <View style={styles.noticeText}>
        <Text
          {...roleTextSize('fieldLabel')}
          style={[typeStyle('fieldLabel', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        <Text
          {...roleTextSize('fieldText')}
          style={[typeStyle('fieldText', tokens), { color: colors.muted }]}
        >
          {exists.message}
        </Text>
      </View>
      <RowChevron />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: ownWordDrawing.chipGap },
  notice: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ownWordDrawing.notice.gap,
    borderRadius: ownWordDrawing.notice.radius,
    paddingVertical: ownWordDrawing.notice.paddingVertical,
    paddingHorizontal: ownWordDrawing.notice.paddingHorizontal,
  },
  noticeText: { flex: 1 },
});
