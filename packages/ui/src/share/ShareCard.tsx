import type { BadgeShape, BadgeTone } from '@slovo/contracts';
import type { ShareCardBody, ShareCardContent } from '@slovo/core';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { capitalised } from '../entries/capitalised';
import { WeekDots } from '../primitives/WeekDots';
import { BadgeMark } from '../progress/BadgeMark';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  badgeShareMark,
  poster,
  posterFormats,
  roleAt,
  roleHeadword,
  roleTextSize,
  typeStyle,
  type ShareCardFormat,
} from '../tokens';
import { Poster } from './Poster';

/** A Share Card at the board's scale, in points, by format: the Story a true 9:16, the Square 1:1. */
export const SHARE_CARD = {
  story: { width: poster.width, height: 640 },
  square: { width: poster.width, height: poster.width },
} as const satisfies Record<ShareCardFormat, { width: number; height: number }>;

/** What the Share Card draws: the content the Core built, and the watermark. */
export interface ShareCardProps {
  /** What the card shows, as the Core built it. */
  content: ShareCardContent;
  /** The watermark: the Edition's display name. */
  watermark: string;
  /** The Badge of a Badge's card: its poster mark under the band (board 10.7). */
  badge?: { shape: BadgeShape; tone: BadgeTone; symbol: string } | undefined;
}

/**
 * The Share Card of what the Core built, in a format, `width` points wide, in
 * the app's current Theme, with no app chrome: a `Poster` whose chip is the
 * overline and whose band carries the headline. A Word's shows the Lemma with
 * Stress, the part of speech with gender and registers beside the chip, and
 * the primary Definition; a Correction's the main standard equivalent, said to
 * be the right one beside the chip, over the non-standard form struck through;
 * an Idiom's its expression, its primary Definition and a place name's
 * «Походження» over its etymology; a Synonym Row's its dominant, its meaning
 * and its first members; a Tip's its title over its forms; a Weekly Recap's
 * its title and the week's numbers in tiles; a milestone's its headline, with
 * its title beside the chip, and the Badge or the Level's name under the band.
 * Its type keeps the board's proportions whatever the reader's text size, and
 * no text is cut. `onSettled` runs once the card is drawn at its final size,
 * so it can be shown only then.
 */
export function ShareCard({
  content: { shows, overline, label, body },
  watermark,
  badge,
  format,
  width,
  onSettled,
}: ShareCardProps & {
  format: ShareCardFormat;
  width: number;
  onSettled?: (() => void) | undefined;
}) {
  const { headword } = useTokens();
  const { strings } = useEdition();
  const { meta, headline } = headOf(body, strings.share.standard);
  return (
    <Poster
      // A new Entry, week or format is measured afresh.
      key={`${shows}-${format}`}
      testID="share-card"
      label={label}
      format={format}
      width={width}
      height={(SHARE_CARD[format].height * width) / SHARE_CARD[format].width}
      chip={overline}
      meta={meta}
      headline={headline}
      font={inWordFont(body) ? headword : roleHeadword}
      watermark={watermark}
      onSettled={onSettled}
    >
      {hasText(body, badge)
        ? (text) => <Blocks body={body} badge={badge} text={text} format={format} />
        : undefined}
    </Poster>
  );
}

/** The headline on the band, and the quiet line beside the chip. */
function headOf(
  body: ShareCardBody,
  standard: string,
): { readonly meta: string | undefined; readonly headline: string } {
  switch (body.kind) {
    case 'word':
      return { meta: body.grammar, headline: body.lemma };
    case 'idiom':
      return { meta: undefined, headline: body.expression };
    case 'correction':
      return { meta: standard, headline: body.standardForm };
    case 'synonymRow':
      return { meta: undefined, headline: body.dominant };
    case 'tip':
    case 'weeklyRecap':
      return { meta: undefined, headline: body.title };
    case 'milestone':
      return { meta: body.title, headline: body.headline };
  }
}

/** Whether the headline is a headword, set in the reader's Word Font; a Correction shows a form. */
function inWordFont({ kind }: ShareCardBody): boolean {
  return kind === 'word' || kind === 'idiom' || kind === 'synonymRow' || kind === 'tip';
}

/** Whether anything stands under the band: a Streak's card has its headline alone. */
function hasText(body: ShareCardBody, badge: ShareCardProps['badge']): boolean {
  return body.kind !== 'milestone' || body.detail !== undefined || badge !== undefined;
}

/** What a block needs to draw its text at the card's scale. */
interface BlockProps {
  /** A size of the board in this card's points. */
  text: (size: number) => number;
  format: ShareCardFormat;
}

/** What the card shows under the band. */
function Blocks({
  body,
  badge,
  ...props
}: BlockProps & { body: ShareCardBody; badge: ShareCardProps['badge'] }) {
  const { strings } = useEdition();
  const { text, format } = props;
  const { form } = posterFormats[format].type;
  switch (body.kind) {
    case 'word':
      return <PosterDefinition value={body.definition} text={text} format={format} />;
    case 'idiom':
      return (
        <>
          <PosterDefinition value={body.definition} text={text} format={format} />
          {body.etymology !== undefined && (
            <Labelled {...props} label={strings.idiomCard.etymology}>
              <PosterDefinition value={body.etymology} text={text} format={format} />
            </Labelled>
          )}
        </>
      );
    case 'correction':
      return (
        <Labelled {...props} label={strings.share.nonStandard}>
          <Form size={text(form)} value={body.nonStandardForm} struck />
        </Labelled>
      );
    case 'synonymRow':
      return (
        <>
          <PosterDefinition value={body.meaning} text={text} format={format} />
          <Label {...props} value={body.members} />
        </>
      );
    case 'tip':
      return (
        <>
          {body.nonStandardForm !== undefined && (
            <Labelled {...props} label={strings.share.nonStandard}>
              <Form size={text(form)} value={body.nonStandardForm} struck />
            </Labelled>
          )}
          <Labelled {...props} label={strings.share.standard}>
            <Form size={text(form)} value={body.standardForm} />
          </Labelled>
        </>
      );
    case 'weeklyRecap':
      return <WeekNumbers numbers={body.numbers} {...props} />;
    case 'milestone':
      return (
        <>
          {badge !== undefined && (
            <BadgeMark
              testID="share-card-badge"
              shape={badge.shape}
              tone={badge.tone}
              symbol={badge.symbol}
              state={{ kind: 'earned', isNew: false }}
              size={text(badgeShareMark.side)}
            />
          )}
          {body.detail !== undefined && (
            <PosterDefinition value={body.detail} text={text} format={format} />
          )}
        </>
      );
  }
}

/** A poster's reading text, starting with a capital as an Entry card's does. */
export function PosterDefinition({
  value,
  text,
  format,
}: {
  value: string;
  text: BlockProps['text'];
  format: keyof typeof posterFormats;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('posterText')}
      style={[
        typeStyle('posterText', tokens),
        roleAt('posterText', text(posterFormats[format].type.text)),
        { color: tokens.colors.ink },
      ]}
    >
      {capitalised(value, voice.accessibilityLanguage)}
    </Text>
  );
}

/** A quiet label; with `oneLine` it shrinks to its line, so a word never breaks. */
function Label({
  value,
  text,
  format,
  oneLine = false,
}: BlockProps & { value: string; oneLine?: boolean }) {
  const tokens = useTokens();
  return (
    <Text
      {...roleTextSize('posterLabel')}
      {...(oneLine && { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}
      style={[
        typeStyle('posterLabel', tokens),
        roleAt('posterLabel', text(posterFormats[format].type.label)),
        { color: tokens.colors.muted },
      ]}
    >
      {value}
    </Text>
  );
}

/** A label over what it names. */
function Labelled({
  label,
  children,
  ...props
}: BlockProps & { label: string; children: ReactNode }) {
  return (
    <View>
      <Label {...props} value={label} />
      {children}
    </View>
  );
}

/** A form of a Correction or a Tip, struck through when it is the non-standard one. */
function Form({ value, size, struck = false }: { value: string; size: number; struck?: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  return (
    <Text
      {...roleTextSize('posterForm')}
      style={[
        typeStyle('posterForm', tokens),
        roleAt('posterForm', size),
        { color: colors.ink },
        struck && [styles.struck, { textDecorationColor: colors.accent }],
      ]}
    >
      {value}
    </Text>
  );
}

/** The week's numbers of a Weekly Recap, each in a tile over its label. */
function WeekNumbers({
  numbers,
  ...props
}: BlockProps & { numbers: Extract<ShareCardBody, { kind: 'weeklyRecap' }>['numbers'] }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { text, format } = props;
  const { type, statBasis } = posterFormats[format];
  const stat = roleAt('posterStat', text(type.stat));
  return (
    <View style={[styles.stats, { gap: text(poster.stat.gap) }]}>
      {numbers.map((number) => (
        <View
          key={number.label}
          style={{
            flexBasis: statBasis,
            flexGrow: 1,
            padding: text(poster.stat.padding),
            borderRadius: text(poster.stat.radius),
            backgroundColor: colors.surfaceSunken,
          }}
        >
          {'weekDays' in number ? (
            <WeekDots
              days={number.weekDays}
              color={colors.ink}
              size={text(type.stat) * poster.stat.weekDot}
              height={stat.lineHeight}
            />
          ) : (
            <Text
              {...roleTextSize('posterStat')}
              style={[typeStyle('posterStat', tokens), stat, { color: colors.ink }]}
            >
              {number.count}
            </Text>
          )}
          <Label {...props} value={number.label} oneLine />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  struck: { textDecorationLine: 'line-through' },
  stats: { flexDirection: 'row', flexWrap: 'wrap' },
});
