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
export function spokenSentence(sentence: Sentence): string {
  return sentence
    .map((part) => (typeof part === 'string' ? part : 'button' in part ? part.button : part.spoken))
    .reduce((said, part) => (LEADING_PUNCTUATION.test(part) ? said + part : `${said} ${part}`));
}

/** What stands whole on one line: a word, or a button with the punctuation after it. */
type Piece = string | { readonly button: InlineButton; readonly after: string };

function piecesOf(sentence: Sentence): Piece[] {
  return sentence.flatMap((part, index): Piece[] => {
    if (typeof part !== 'string') {
      const next = sentence[index + 1];
      const after = typeof next === 'string' ? LEADING_PUNCTUATION.exec(next)?.[0] : undefined;
      return [{ button: part, after: after ?? '' }];
    }
    const words = index === 0 ? part : part.replace(LEADING_PUNCTUATION, '').trim();
    return shortWordsHeld(words)
      .split(' ')
      .filter((word) => word !== '');
  });
}

/**
 * A step of the wallpaper guide in plain words, the buttons of Shortcuts drawn in the sentence
 * where it names them. Words wrap whole, and punctuation never leaves its button. VoiceOver
 * reads the whole as one sentence.
 */
export function GuideSentence({ sentence }: { sentence: Sentence }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { text } = useGuideSize();
  const fontScale = Math.min(useWindowDimensions().fontScale, fontScaleCap.number);
  const line = text('wallpaperGuideLine');
  const style = [typeStyle('wallpaperGuideLine', tokens), line, { color: tokens.colors.ink }];
  const said = (words: string, key?: number) => (
    <Text key={key} {...roleTextSize('wallpaperGuideLine')} {...voice} style={style}>
      {words}
    </Text>
  );
  const plain = sentence.every((part) => typeof part === 'string');
  return (
    <View accessible accessibilityLabel={spokenSentence(sentence)} {...voice}>
      {plain ? (
        said(shortWordsHeld(sentence.join(' ')))
      ) : (
        <View
          style={[
            styles.words,
            { columnGap: line.fontSize * fontScale * wallpaperGuide.inline.wordGap },
          ]}
        >
          {piecesOf(sentence).map((piece, index) =>
            typeof piece === 'string' ? (
              said(piece, index)
            ) : (
              <View key={index} style={styles.piece}>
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
