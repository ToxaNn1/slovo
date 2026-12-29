import type { GuideSentence as Sentence } from '@slovo/contracts';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { shortWordsHeld } from '../primitives/unwidowed';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { fontScaleCap, roleTextSize, typeStyle, wallpaperGuide } from '../tokens';
import { GuideMark } from './GuideMark';
import { useGuideSize } from './wallpaper-guide-size';

type InlineButton = Exclude<Sentence[number], string>;

/** The punctuation a part of a sentence starts with, which closes up to the button before it. */
const LEADING_PUNCTUATION = /^[.,;:!?…]+/u;

/** The sentence as VoiceOver reads it: a button by its label, an icon alone by its spoken name. */
function spokenSentence(sentence: Sentence): string {
  return sentence
    .map((part) => (typeof part === 'string' ? part : 'button' in part ? part.button : part.spoken))
    .reduce((said, part) => (LEADING_PUNCTUATION.test(part) ? said + part : `${said} ${part}`));
}

/** A one-letter word a part of a sentence ends with, which no line may end with either. */
const TRAILING_SHORT_WORD = /(?<=^|\s)\p{L}\p{M}*$/u;

/**
 * What stands whole on one line: a word, or a button with the one-letter word before it and
 * the punctuation after it.
 */
type Piece =
  string | { readonly before: string; readonly button: InlineButton; readonly after: string };

function piecesOf(sentence: Sentence): Piece[] {
  /** What the part at `index` gives to the button beside it. */
  const given = (index: number, pattern: RegExp) => {
    const part = sentence[index];
    return typeof part === 'string' ? (pattern.exec(part)?.[0] ?? '') : '';
  };
  return sentence.flatMap((part, index): Piece[] => {
    if (typeof part !== 'string') {
      return [
        {
          before: given(index - 1, TRAILING_SHORT_WORD),
          button: part,
          after: given(index + 1, LEADING_PUNCTUATION),
        },
      ];
    }
    const kept = index === 0 ? part : part.replace(LEADING_PUNCTUATION, '');
    const last = index === sentence.length - 1;
    const words = last ? kept : kept.replace(TRAILING_SHORT_WORD, '');
    return shortWordsHeld(words)
      .split(' ')
      .filter((word) => word !== '');
  });
}

/**
 * A step of the wallpaper guide in plain words, the buttons of Shortcuts drawn in the sentence
 * where it names them. Words wrap whole, and neither punctuation nor a one-letter word leaves
 * its button. VoiceOver reads the whole as one sentence.
 */
export function GuideSentence({ sentence }: { sentence: Sentence }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { text } = useGuideSize();
  const fontScale = Math.min(useWindowDimensions().fontScale, fontScaleCap.number);
  const { inline } = wallpaperGuide;
  const plain = sentence.every((part) => typeof part === 'string');
  const line = text('wallpaperGuideLine');
  const wordGap = line.fontSize * fontScale * inline.wordGap;
  const style = [
    typeStyle('wallpaperGuideLine', tokens),
    line,
    // The lines without a button stand as far apart as those with one.
    !plain && { lineHeight: line.fontSize * inline.lineHeight },
    { color: tokens.colors.ink },
  ];
  const said = (words: string, key?: number) => (
    <Text key={key} {...roleTextSize('wallpaperGuideLine')} {...voice} style={style}>
      {words}
    </Text>
  );
  return (
    <View accessible accessibilityLabel={spokenSentence(sentence)} {...voice}>
      {plain ? (
        said(shortWordsHeld(sentence.join(' ')))
      ) : (
        <View style={[styles.words, { columnGap: wordGap }]}>
          {piecesOf(sentence).map((piece, index) =>
            typeof piece === 'string' ? (
              said(piece, index)
            ) : (
              <View key={index} style={styles.piece}>
                {piece.before !== '' && (
                  <View style={{ marginRight: wordGap }}>{said(piece.before)}</View>
                )}
                <Inline button={piece.button} fontScale={fontScale} />
                {piece.after !== '' && said(piece.after)}
              </View>
            ),
          )}
        </View>
      )}
    </View>
  );
}

/** A button of Shortcuts, drawn in the sentence that names it. */
function Inline({ button, fontScale }: { button: InlineButton; fontScale: number }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { at, text } = useGuideSize();
  const { inline } = wallpaperGuide;
  return (
    <View
      style={[
        styles.inline,
        {
          backgroundColor: colors.surfaceSunken,
          paddingVertical: at(inline.paddingVertical),
          paddingHorizontal: at(inline.paddingHorizontal),
        },
      ]}
    >
      {button.icon !== undefined && (
        <GuideMark name={button.icon} color={colors.accent} size={at(inline.icon) * fontScale} />
      )}
      {'button' in button && (
        <Text
          {...roleTextSize('wallpaperGuideInline')}
          {...voice}
          style={[
            typeStyle('wallpaperGuideInline', tokens),
            text('wallpaperGuideInline'),
            styles.label,
            { color: colors.ink },
          ]}
        >
          {button.button}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  piece: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  inline: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: wallpaperGuide.inline.gap,
    marginVertical: wallpaperGuide.inline.margin,
    borderRadius: wallpaperGuide.inline.radius,
  },
  label: { flexShrink: 1 },
});
