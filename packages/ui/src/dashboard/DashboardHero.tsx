import { dateParts } from '@slovo/contracts';
import {
  partOfSpeechText,
  stressLabel,
  withoutStress,
  type InterfaceSound,
  type LocalDate,
  type WordOfTheDayHero,
} from '@slovo/core';
import { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { AccentGround } from '../entries/AccentGround';
import { Mascot } from '../primitives/Mascot';
import { PressedTile } from '../primitives/PressedTile';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  dashboard,
  roleSize,
  space,
  typeStyle,
  wedges,
  withAlpha,
  type TypeRole,
  roleTextSize,
} from '../tokens';
import { FlyingLemma, RisesIn } from './HeroReveal';
import { HeroSparks } from './HeroSparks';
import { UnseenMeasure, useTextFit } from '../primitives/TextFit';

const { hero: place } = dashboard;
const { card } = place;
const RARITY_BARS = [1, 2, 3, 4, 5] as const;
/** The board's room between the Lemma's line and the card's top. */
const LEMMA_GAP = card.top - place.lemma.top - roleSize('dashboardLemma').lineHeight;

/**
 * The Word of the Day hero of the Dashboard, on the red ground
 * whose bottom falls to the left. Unrevealed, it shouts «Лови слово!» under a
 * giant «?» with «Розкрий слово» and the waiting Mascot; revealed, it shows
 * the Lemma in capitals over a cream card of its Stress and part of speech,
 * rarity bars, short Definition and rarity, with «Ще про слово →», which opens
 * the Feed on the Word of the Day card, and the happy Mascot. Revealed while
 * on screen, it opens as the board does: the reveal shouts, the
 * Mascot shouts a moment, the Lemma flies in letter by letter and the card,
 * then the button, rise in. Opened already revealed, it stands still.
 * With `sparks`, the Mascot throws the board's sparks from its megaphone,
 * closed and open. Each day's hero opens anew, so a new day's
 * reveal plays though the day before stood revealed.
 */
export function DashboardHero(props: Parameters<typeof HeroOfTheDay>[0]) {
  const { year, month, day } = props.hero.date;
  return <HeroOfTheDay key={`${String(year)}-${String(month)}-${String(day)}`} {...props} />;
}

function HeroOfTheDay({
  hero,
  sparks,
  onReveal,
  onToCard,
}: {
  hero: WordOfTheDayHero;
  /** The Edition's `heroSparks` is on in effect. */
  sparks: boolean;
  onReveal: () => void;
  onToCard: () => void;
}) {
  const { strings } = useEdition();
  const mascotShown = useMascotShown();
  const revealed = hero.state === 'revealed';
  const [openedClosed] = useState(!revealed);
  const plays = revealed && openedClosed;
  const [shouted, setShouted] = useState(false);
  useEffect(() => {
    if (!plays) return undefined;
    const timer = setTimeout(() => {
      setShouted(true);
    }, place.reveal.shouts);
    return () => {
      clearTimeout(timer);
    };
  }, [plays]);
  const mascot = !revealed ? 'waits' : plays && !shouted ? 'shouts' : 'happy';
  // Beside the Mascot, the button keeps right of it and draws its label smaller to fit.
  const toCardPlace = [{ bottom: place.button.bottom }, mascotShown && styles.besideMascot];
  const toCard = (
    <HeroButton
      testID="dashboard-to-card"
      role="dashboardToCardButton"
      paddingHorizontal={place.button.toCardPaddingHorizontal}
      label={strings.dashboard.toCard}
      sound="tap"
      onPress={onToCard}
    />
  );
  return (
    <AccentGround
      id="dashboard-hero"
      testID="dashboard-hero"
      letter={revealed ? '' : '?'}
      letterRole="dashboardQuestion"
      letterAt={place.question}
      letterOpacity={place.questionOpacity}
      points={wedges.dashboardHero}
      letterStopsAt={place.cutAt}
      style={styles.hero}
    >
      <Kicker hero={hero} />
      {revealed ? (
        <RevealedWord hero={hero} plays={plays} />
      ) : (
        <>
          {/* Always two lines, as the board: left to wrap, a narrow Word Font set both on one
              line, whose «!» the card cut on a large phone (owner, 29.12). */}
          <HeroText
            role="dashboardShout"
            style={styles.shout}
            accessibilityLabel={strings.wordOfTheDay.shout}
          >
            {strings.wordOfTheDay.shout.replace(/ (?=\S+$)/, '\n')}
          </HeroText>
          <HeroText role="dashboardSubtitle" style={styles.subtitle}>
            {strings.dashboard.subtitle}
          </HeroText>
        </>
      )}
      {sparks && <HeroSparks />}
      {mascotShown && (
        <View style={styles.mascot}>
          <Mascot state={mascot} ground="accent" width={place.mascot.width} />
        </View>
      )}
      {revealed ? (
        plays ? (
          <RisesIn at="button" style={[styles.button, ...toCardPlace]}>
            {toCard}
          </RisesIn>
        ) : (
          <View style={[styles.button, ...toCardPlace]}>{toCard}</View>
        )
      ) : (
        <View style={[styles.button, { bottom: place.button.revealBottom }]}>
          <HeroButton
            testID="dashboard-reveal"
            role="dashboardButton"
            paddingHorizontal={place.button.paddingHorizontal}
            label={strings.dashboard.reveal}
            sound="shout"
            onPress={onReveal}
          />
        </View>
      )}
    </AccentGround>
  );
}

/**
 * The open hero's Lemma, and under it the cream card: its Stress and part of
 * speech beside the rarity bars, the short Definition and «Рідкість N/5»,
 * which VoiceOver reads as «Рідкість N з 5». The card stands under the
 * Lemma's line as it is drawn, so a line taller than the board's never runs
 * under the cream (sim 01.12, «ПРИГЛАДЖУВАТИСЯ»). While `plays`, the Lemma flies in over itself and the card rises in.
 */
function RevealedWord({
  hero,
  plays,
}: {
  hero: Extract<WordOfTheDayHero, { state: 'revealed' }>;
  plays: boolean;
}) {
  const tokens = useTokens();
  const { ink: keyInk, background: cream, accentText } = useSchemeColors('light');
  const { strings, voice } = useEdition();
  // Measured, not '100%': Yoga sizes an absolute child's percent width by the
  // card's content box, so the cream ended `paddingHorizontal` short on the right.
  const [cardSize, setCardSize] = useState<{ width: number; height: number }>();
  const [lemmaHeight, setLemmaHeight] = useState<number>();
  const cardTop = Math.max(card.top, place.lemma.top + (lemmaHeight ?? 0) + LEMMA_GAP);
  const rarity = fill(strings.dashboard.rarity, { rarity: String(hero.rarity) });
  const rarityLabel = fill(strings.dashboard.rarityLabel, { rarity: String(hero.rarity) });
  const lemma = withoutStress(hero.lemmaWithStress);
  const lemmaStyle = [typeStyle('dashboardLemma', tokens), { color: tokens.colors.onAccent }];
  // Once its letters have landed, the flying Lemma gives way to the Lemma under it, which
  // VoiceOver reads: iOS skips a view drawn see-through (app pass 06.12).
  const [landed, setLanded] = useState(false);
  const lettersCount = Array.from(lemma).length;
  useEffect(() => {
    if (!plays) return undefined;
    const { letters } = place.reveal;
    const timer = setTimeout(
      () => {
        setLanded(true);
      },
      letters.delay + Math.max(lettersCount - 1, 0) * letters.stagger + letters.duration,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [plays, lettersCount]);
  const flies = plays && !landed;
  // Once the card has risen it stands in the hero as it does when the hero opens revealed: iOS
  // kept the card that rose from see-through out of VoiceOver, its Definition and rarity unread
  // (final recheck 07.12).
  const [risen, setRisen] = useState(false);
  useEffect(() => {
    if (!plays) return undefined;
    const timer = setTimeout(() => {
      setRisen(true);
    }, place.reveal.card.delay + place.reveal.card.duration);
    return () => {
      clearTimeout(timer);
    };
  }, [plays]);
  const content = (
    <View
      testID="dashboard-hero-card"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setCardSize({ width, height });
      }}
      style={[styles.card, { top: cardTop }]}
    >
      {cardSize === undefined ? null : (
        <Wedge
          testID="dashboard-hero-card-cream"
          points={[
            [0, card.cut / cardSize.height],
            [1, 0],
            [1, 1],
            [0, 1],
          ]}
          color={cream}
          width={cardSize.width}
          height={cardSize.height}
          style={styles.cream}
        />
      )}
      <View style={styles.cardRow}>
        <WordLine
          text={fill(strings.dashboard.wordLine, {
            stress: hero.lemmaWithStress,
            partOfSpeech: partOfSpeechText(strings.wordCard, hero, 'short'),
          })}
        />
        <View
          testID="dashboard-hero-rarity"
          accessible
          accessibilityLabel={rarityLabel}
          style={styles.bars}
        >
          {RARITY_BARS.map((bar) => (
            <View
              key={bar}
              testID={
                bar <= hero.rarity ? 'dashboard-hero-rarity-full' : 'dashboard-hero-rarity-empty'
              }
              style={[
                styles.bar,
                {
                  backgroundColor: bar <= hero.rarity ? keyInk : withAlpha(keyInk, place.emptyBar),
                },
              ]}
            />
          ))}
        </View>
      </View>
      {/* The hero keeps the board's height, so a long Definition draws smaller to fit its lines
          above «Ще про слово →», and at the largest text sizes keeps its size (audit 9.M1). */}
      <HeroText
        role="dashboardDefinition"
        color={keyInk}
        numberOfLines={card.definitionLines}
        adjustsFontSizeToFit
        minimumFontScale={card.definitionMinScale}
      >
        {hero.definition}
      </HeroText>
      <Text
        {...roleTextSize('dashboardRarity')}
        {...voice}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[typeStyle('dashboardRarity', tokens), { color: accentText }]}
      >
        {rarity}
      </Text>
    </View>
  );
  return (
    <>
      {/* Measured to fit the line: `adjustsFontSizeToFit` alone let a long Lemma such as «ВЕРБОЛІЗ» run past the edge on iOS. */}
      <View
        testID="dashboard-hero-lemma-line"
        style={styles.lemma}
        onLayout={(event) => {
          setLemmaHeight(event.nativeEvent.layout.height);
        }}
      >
        <View style={flies && styles.clear}>
          <WholeWordsText
            {...roleTextSize('dashboardLemma')}
            testID="dashboard-hero-lemma"
            {...voice}
            text={lemma}
            typeRole="dashboardLemma"
            numberOfLines={1}
            accessibilityLabel={stressLabel(
              strings.wordCard,
              hero.lemmaWithStress,
              hero.stressedVowels,
            )}
            style={lemmaStyle}
          />
        </View>
        {flies && (
          <FlyingLemma
            text={lemma.toLocaleUpperCase(voice.accessibilityLanguage)}
            style={[typeStyle('dashboardLemma', tokens), { color: tokens.colors.onAccent }]}
          />
        )}
      </View>
      {plays && !risen ? <RisesIn at="card">{content}</RisesIn> : content}
    </>
  );
}

/**
 * The card's Stress and part of speech on one line beside the rarity bars,
 * drawn smaller when it is wider than its room, so a long Lemma such as
 * «високопревосходи́тельство» neither wraps under the bars nor pushes the card
 * onto «Ще про слово →». Measured, as the Lemma is: the line is measured at
 * full size and hidden until it is.
 */
function WordLine({ text }: { text: string }) {
  const tokens = useTokens();
  const keyInk = useSchemeColors('light').ink;
  const { voice } = useEdition();
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(text);
  const full = roleSize('dashboardWordLine');
  const lineStyle = [typeStyle('dashboardWordLine', tokens), { color: keyInk }];
  return (
    <View style={styles.wordLine} onLayout={onRoomLayout}>
      <Text
        {...roleTextSize('dashboardWordLine')}
        {...voice}
        numberOfLines={1}
        style={[
          lineStyle,
          { fontSize: full.fontSize * (scale ?? 1), lineHeight: full.lineHeight * (scale ?? 1) },
          scale === undefined && styles.clear,
        ]}
      >
        {text}
      </Text>
      <UnseenMeasure>
        <Text
          {...roleTextSize('dashboardWordLine')}
          {...voice}
          onTextLayout={onMeasureLayout}
          style={lineStyle}
        >
          {text}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

/** At the hero's top left: «СЛОВО ДНЯ · №312» closed, «СЛОВО ДНЯ · 02.11» open. */
function Kicker({ hero }: { hero: WordOfTheDayHero }) {
  const { strings } = useEdition();
  const { day, month }: LocalDate = hero.date;
  return (
    // Bound on both sides and kept to one line, so the date never drops under «Слово дня».
    <HeroText role="dashboardKicker" style={styles.kicker} numberOfLines={1} adjustsFontSizeToFit>
      {hero.state === 'revealed'
        ? fill(strings.dashboard.kicker, dateParts(strings.dates, { day, month }, 'tight'))
        : fill(strings.dashboard.kickerNumber, { number: String(hero.number) })}
    </HeroText>
  );
}

/**
 * A text of the hero at its place, in `onAccent` on the red or, on the cream
 * card, in the `color` its caller gives. The hero keeps its height, so its
 * roles hold its text to the number cap, or, on its fixed board, to its size.
 */
function HeroText({
  role,
  color,
  style,
  children,
  ...fit
}: {
  role: TypeRole;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: string;
} & Pick<
  TextProps,
  'accessibilityLabel' | 'numberOfLines' | 'adjustsFontSizeToFit' | 'minimumFontScale'
>) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...voice}
      {...fit}
      {...roleTextSize(role)}
      style={[typeStyle(role, tokens), style, { color: color ?? tokens.colors.onAccent }]}
    >
      {children}
    </Text>
  );
}

/** The hero's ink button: «Розкрий слово», which shouts, or «Ще про слово →». */
function HeroButton({
  testID,
  role,
  paddingHorizontal,
  label,
  sound,
  onPress,
}: {
  testID: string;
  role: Extract<TypeRole, 'dashboardButton' | 'dashboardToCardButton'>;
  paddingHorizontal: number;
  label: string;
  sound: InterfaceSound;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const cream = useSchemeColors('light').background;
  const sounds = useInterfaceSounds();
  const { voice } = useEdition();
  return (
    <PressedTile
      tone="ink"
      radius={place.button.radius}
      accessibilityLabel={label}
      onPress={() => {
        sounds.play(sound);
        onPress();
      }}
      faceStyle={[styles.buttonFace, { paddingHorizontal }]}
      testID={testID}
    >
      <Text
        {...voice}
        {...roleTextSize(role)}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[typeStyle(role, tokens), { color: cream }]}
      >
        {label}
      </Text>
    </PressedTile>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: place.height,
    borderTopLeftRadius: place.radius,
    borderTopRightRadius: place.radius,
  },
  kicker: { position: 'absolute', ...place.kicker, right: place.kicker.left },
  shout: { position: 'absolute', ...place.shout },
  subtitle: { position: 'absolute', ...place.subtitle },
  lemma: { position: 'absolute', ...place.lemma },
  clear: { opacity: 0 },
  card: {
    position: 'absolute',
    left: card.left,
    right: card.right,
    paddingTop: card.paddingTop,
    paddingHorizontal: card.paddingHorizontal,
    paddingBottom: card.paddingBottom,
    gap: card.gap,
  },
  cream: { position: 'absolute', left: 0, top: 0 },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: card.rowGap,
  },
  wordLine: { flex: 1 },
  bars: { flexDirection: 'row', alignItems: 'center', gap: card.bars.gap },
  bar: {
    width: card.bars.width,
    height: card.bars.height,
    transform: [{ skewX: card.bars.skew }],
  },
  // The Mascot pads its figure by `space[4]`; the board places the figure itself.
  mascot: {
    position: 'absolute',
    left: place.mascot.left - space[4],
    top: place.mascot.top - space[4],
  },
  button: { position: 'absolute', right: place.button.right },
  besideMascot: { left: place.button.toCardLeft, alignItems: 'flex-end' },
  buttonFace: { height: place.button.height, justifyContent: 'center' },
});
