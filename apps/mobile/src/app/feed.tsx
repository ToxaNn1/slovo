import {
  CommunityWordCard,
  EnoughForTodayCard,
  GoalReachedCard,
  NotificationAskCard,
  LevelMilestoneCard,
  SaveProgressCard,
  EndOfCycleCard,
  EntryCard,
  FeedGround,
  FeedHeaderBar,
  FeedPageFrame,
  FirstWeekCard,
  GesturesHintSheet,
  RevealPace,
  SwipeDemoStage,
  Placeholder,
  OwnWordFeedCard,
  QuickQuestionRound,
  ClearOfToasts,
  UndoToastProvider,
  useFeedGround,
  VerticalPager,
  YesterdayCard,
  type VerticalPagerHandle,
  useGesturesDemo,
  type FeedHeaderRows,
  type FeedPageLayout,
} from '@slovo/ui';
import { type FeedCard, type FeedNoticeCard } from '@slovo/core';
import { memo, useCallback, useRef, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { nativeModules } from '@/device/device-native-modules';
import { edition, editionStrings } from '@/edition/edition';
import { useEntrySlots } from '@/entries/entry-actions';
import { useOpenScreen } from '@/use-open-screen';
import { useOpenEntry } from '@/entry-ahead';
import { deviceClock } from '@/device/device-clock';
import { useFeed } from '@/feed/feed';
import { FeedMusic } from '@/feed-music/feed-music';
import { LightStatusBar } from '@/shell/light-status-bar';
import { useShell } from '@/shell-value';
import { useFeedPhoto } from '@/settings/feed-background';
import { useSettings } from '@/settings/settings';
import { gameModeStrings } from '@/game/game-modes';
import { useFeedHeaderRows } from '@/feed/feed-page';
import { useTabBarHeight } from '@/shell/edition-tabs';
import { ShownCardFeatures } from '@/entries/card-features';
import { StatsPillAndSheet } from '@/progress/progress';
import { StreakReturnOffer } from '@/progress/streak-return';
import { useGesturesHint } from '@/feed/gestures-hint';
import { todayText } from '@/feed/today-text';
import { WeeklyRecapPage } from '@/feed/weekly-recap-notice';
import { useNotificationsChanges } from '@/notifications/notifications';
import { LaterQuestionNotice } from '@/feed/later-question-notice';
import { useEditionInEffect } from '@/edition/remote-switches';
import { mixPlaceOf } from '@/shown';
import { MascotAs } from '@/mascot-as';

const { feed: feedStrings } = editionStrings;
const turnActionLabels = { next: feedStrings.nextEntry, previous: feedStrings.previousEntry };

/**
 * The Feed, opened from the Dashboard. A vertical stream of Entry cards and Feed Notices, one per
 * screen. Its undo toasts outlive the card they came from, also when no card
 * is left.
 */
export default function FeedRoute() {
  const photo = useFeedPhoto();
  return (
    // The reader's photo lies under the tab bar too, which the screen keeps clear of.
    <FeedGround photo={photo} barUnder={useTabBarHeight()}>
      {photo !== undefined && <LightStatusBar />}
      <UndoToastProvider>
        <FeedScreen />
      </UndoToastProvider>
    </FeedGround>
  );
}

function FeedScreen() {
  const pager = useRef<VerticalPagerHandle>(null);
  const voice = useSettings().current.narratorVoice;
  const feed = useFeed(pager, {
    clock: deviceClock,
    place: useShell().readerPlace,
    voice,
  });
  const ground = useFeedGround();
  const inEffect = useEditionInEffect();
  const header = useFeedHeaderRows();
  // The pager's height before its layout: the window over the tabs' bar.
  const pagerHeight = useWindowDimensions().height - useTabBarHeight();
  const gesturesHint = useGesturesHint(inEffect.isFeatureEnabled('knowledge'));
  // While the hint is open the Feed's own card plays the gestures (board XSwipeV).
  const gesturesDemo = useGesturesDemo(
    gesturesHint.visible && inEffect.isFeatureEnabled('gesturesHintDemo'),
  );
  const openScreen = useOpenScreen();

  const {
    cards,
    onCardChange,
    openCorrection,
    answerQuickQuestion,
    answerYesterday,
    splitYesterday,
    foldWeeklyRecap,
    restoreWeeklyRecap,
  } = feed;
  // Kept from render to render: a swipe re-renders the pager, and its pages
  // re-render only when their card changes.
  const renderPage = useCallback(
    (card: FeedCard, position: number) => (
      <FeedPage
        // A card that takes the place of a hidden one starts afresh, scrolled to its top.
        key={pageKey(card)}
        card={card}
        position={position}
        header={header}
        onOpenCorrection={openCorrection}
        onAnswerQuickQuestion={answerQuickQuestion}
        onAnswerYesterday={answerYesterday}
        onSplitYesterday={splitYesterday}
        onFoldWeeklyRecap={foldWeeklyRecap}
        onRestoreWeeklyRecap={restoreWeeklyRecap}
      />
    ),
    [
      header,
      openCorrection,
      answerQuickQuestion,
      answerYesterday,
      splitYesterday,
      foldWeeklyRecap,
      restoreWeeklyRecap,
    ],
  );

  if (cards.length === 0)
    return <Placeholder message={editionStrings.noWords[mixPlaceOf(inEffect)]} />;

  return (
    <View testID="home" style={[styles.screen, { backgroundColor: ground }]}>
      {/* Each time the Feed comes back in sight, its first card plays the full reveal again. */}
      <SwipeDemoStage demo={gesturesDemo}>
        <RevealPace fast={inEffect.isFeatureEnabled('fastReveal')} visiting={feed.inSight}>
          <ShownCardFeatures place="feed">
            <VerticalPager
              ref={pager}
              testID="feed"
              items={cards}
              initialIndex={feed.startPosition}
              // Its first card is in the Feed's first frame, not only after the layout.
              expectedHeight={pagerHeight}
              renderPage={renderPage}
              // A card's page stays drawn as it is when a card before it leaves.
              pageKey={pageKey}
              // The reader's place hears of a turn once the page rests (27.11 pass).
              onIndexSettled={onCardChange}
              turnActionLabels={turnActionLabels}
            />
          </ShownCardFeatures>
        </RevealPace>
      </SwipeDemoStage>
      <FeedHeaderBar
        header={header}
        wordmark={edition.displayName}
        today={todayText(feed.today, editionStrings)}
        streak={
          <>
            <FeedMusic inSight={feed.inSight} />
            <StatsPillAndSheet />
          </>
        }
        // The Feed opened from the Dashboard leads back to it by its wordmark.
        onLogo={
          inEffect.isFeatureEnabled('dashboardWordmark')
            ? {
                label: editionStrings.dashboard.open,
                onPress: () => {
                  openScreen('/');
                },
              }
            : undefined
        }
        onSearch={() => {
          openScreen('/search');
        }}
      />
      <GesturesHintSheet
        visible={gesturesHint.visible}
        texts={editionStrings.knowledge.swipe.hint}
        demo={gesturesDemo}
        onShown={gesturesHint.markShown}
        onDismiss={gesturesHint.dismiss}
      />
      {/* «Повернути серію?» waits while the gestures sheet shows, so one sheet opens at a time. */}
      {!gesturesHint.visible && <StreakReturnOffer />}
    </View>
  );
}

/** The key of a card's page, by the Entry, Feed Notice, Quick Question or Own Word it shows. */
function pageKey(card: FeedCard): string {
  if (card.kind === 'notice') return `notice-${card.notice}`;
  // By what it asks, which a Quick Question holds before the pick, its Entry kept out with the right option.
  if (card.kind === 'quick-question')
    return `quick-question-${[card.round.prompt, ...card.round.options.map(({ text }) => text)].join('|')}`;
  if (card.kind === 'own-word') return `own-word-${card.word.ownWordId}`;
  return card.entryId ?? card.kind;
}

const FeedPage = memo(function FeedPage({
  card,
  position,
  header,
  onOpenCorrection,
  onAnswerQuickQuestion,
  onAnswerYesterday,
  onSplitYesterday,
  onFoldWeeklyRecap,
  onRestoreWeeklyRecap,
}: {
  card: FeedCard;
  position: number;
  header: FeedHeaderRows;
  /** Opens the Correction that the Word card at `position` links. */
  onOpenCorrection: (position: number, correctionId: string) => void;
  /** Keeps the option picked on the Quick Question at `position`. */
  onAnswerQuickQuestion: (position: number, option: number) => void;
  /** Keeps the meaning picked first on the Yesterday quiz at `position`. */
  onAnswerYesterday: (position: number, option: number) => void;
  /** Gives the Yesterday that does not fit under the Weekly Recap at `position` its own page. */
  onSplitYesterday: (position: number) => void;
  /** «Готово» on the Weekly Recap at `position`. */
  onFoldWeeklyRecap: (position: number) => void;
  /** «Повернути» of the Weekly Recap folded this session. */
  onRestoreWeeklyRecap: () => void;
}) {
  const openEntryScreen = useOpenEntry();
  const openScreen = useOpenScreen();
  if (card.kind === 'quick-question')
    return (
      // In the Word card's frame, so both cards are the same height (owner 16.11).
      <FeedPageFrame position={position} header={header} layout={{ style: 'hero', under: 'card' }}>
        {/* A side swipe's toast that lands on the card stays clear of its options. */}
        <QuickQuestionRound
          title={feedStrings.quickQuestion}
          round={card.round}
          label={
            card.source.kind === 'game-mode'
              ? gameModeStrings(editionStrings.game.modes, card.source.modeId).roundLabel
              : feedStrings.quickQuestion
          }
          answer={card.answer}
          onAnswer={(option) => {
            onAnswerQuickQuestion(position, option);
          }}
        />
      </FeedPageFrame>
    );
  if (card.kind === 'notice')
    return (
      <NoticePage
        card={card}
        position={position}
        header={header}
        onAnswerYesterday={(option) => {
          onAnswerYesterday(position, option);
        }}
        onSplitYesterday={() => {
          onSplitYesterday(position);
        }}
        onFoldWeeklyRecap={() => {
          onFoldWeeklyRecap(position);
        }}
        onRestoreWeeklyRecap={onRestoreWeeklyRecap}
      />
    );
  if (card.kind === 'own-word')
    return (
      <FeedPageFrame position={position} header={header} layout={{ style: 'hero', under: 'card' }}>
        <OwnWordFeedCard
          word={card.word}
          onOpen={() => {
            openScreen(`/own-word/${card.word.ownWordId}`);
          }}
        />
      </FeedPageFrame>
    );
  if (card.kind === 'end-of-cycle')
    return (
      <FeedPageFrame position={position} header={header} layout={CENTRED}>
        <EndOfCycleCard />
      </FeedPageFrame>
    );
  // The card lays out its own page, under the room its Feed page leaves it.
  const page = { testID: `feed-card-${String(position)}` };
  if (card.kind === 'tip')
    return (
      <FeedPageFrame position={position} header={header}>
        <SwipedEntryCard card={card} page={page} />
      </FeedPageFrame>
    );
  if (card.kind === 'synonymRow')
    return (
      <FeedPageFrame position={position} header={header}>
        <SwipedEntryCard
          card={card}
          // A member opens its Word over the Feed, Hidden or out of the Mix alike.
          onOpenWord={(wordId) => {
            openEntryScreen(wordId, `/entry/${wordId}`);
          }}
          page={page}
        />
      </FeedPageFrame>
    );
  return (
    <FeedPageFrame position={position} header={header}>
      <SwipedEntryCard
        card={card}
        onOpenCorrection={(correctionId) => {
          onOpenCorrection(position, correctionId);
        }}
        // A Synonym opens its Word over the Feed, as a Synonym Row's member does.
        onOpenWord={(wordId) => {
          openEntryScreen(wordId, `/entry/${wordId}`);
        }}
        // The row the Word is a member of opens over the Feed, as a member opens its Word.
        onOpenSynonymRow={(synonymRowId) => {
          openEntryScreen(synonymRowId, `/entry/${synonymRowId}`);
        }}
        page={page}
      />
    </FeedPageFrame>
  );
});

/** An Entry's card in the Feed, with its action row or its corner and side swipes, whose toasts sit over it. */
function SwipedEntryCard(props: Omit<ComponentProps<typeof EntryCard>, 'slots'>) {
  return <EntryCard {...props} slots={useEntrySlots(props.card)} />;
}

/** The frame of a card that sits in the middle of its page. */
const CENTRED: FeedPageLayout = { style: 'centred', under: 'row' };

/**
 * A Feed Notice's page: its frame and its card, chosen together by the
 * Notice. The Weekly Recap's week sits on top under the header with
 * Yesterday under it (board f5), and nothing around its cards scrolls:
 * Yesterday fills the rest down to the page's foot, and one that does not fit
 * there takes a page of its own, where it scrolls inside its card only as the
 * last resort (owner 28.12). A later question of the questionnaire is in the
 * Word card's frame, edge to edge and the same height (owner 15.11, 16.11,
 * 23.11). «Ціль дня виконано!» fills its page as Yesterday does, and the
 * Community Word stands in the Word card's frame; every other Notice sits in
 * the middle of its page.
 */
function NoticePage({
  card,
  position,
  header,
  onAnswerYesterday,
  onSplitYesterday,
  onFoldWeeklyRecap,
  onRestoreWeeklyRecap,
}: {
  card: FeedNoticeCard;
  position: number;
  header: FeedHeaderRows;
  onAnswerYesterday: (option: number) => void;
  onSplitYesterday: () => void;
  onFoldWeeklyRecap: () => void;
  onRestoreWeeklyRecap: () => void;
}) {
  const openScreen = useOpenScreen();
  const openEntryScreen = useOpenEntry();
  const { askPermission } = useNotificationsChanges();
  const page = (layout: FeedPageLayout, content: ReactNode) => (
    <FeedPageFrame position={position} header={header} layout={layout}>
      {/* A side swipe's toast that lands on a Notice keeps clear of it. */}
      <ClearOfToasts>{content}</ClearOfToasts>
    </FeedPageFrame>
  );
  switch (card.notice) {
    case 'weeklyRecap':
      return page(
        { style: 'whole', under: 'row' },
        <WeeklyRecapPage
          recap={card.recap}
          folded={card.folded}
          yesterday={
            card.yesterday === undefined ? undefined : (
              <YesterdayCard
                word={card.yesterday.word}
                quiz={card.yesterday.quiz}
                fill
                onAnswer={onAnswerYesterday}
                // Folded away, the week leaves the card the whole page: it only scrolls then.
                onOverrun={card.folded ? undefined : onSplitYesterday}
              />
            )
          }
          onFold={onFoldWeeklyRecap}
          onRestore={onRestoreWeeklyRecap}
        />,
      );
    case 'yesterday':
      return page(
        { style: 'whole', under: 'card' },
        <YesterdayCard word={card.word} quiz={card.quiz} fill onAnswer={onAnswerYesterday} />,
      );
    case 'wordGoalChoice':
    case 'interests':
    case 'selfRating':
    case 'rarityTest':
    case 'mixReview':
      return page({ style: 'hero', under: 'row' }, <LaterQuestionNotice question={card.notice} />);
    case 'goalReached':
      return page(
        { style: 'whole', under: 'row' },
        <GoalReachedCard
          goal={card.goal}
          words={card.words.map(({ lemma }) => lemma)}
          streak={card.streak}
          mascot={(width) => <MascotAs state="celebrates" ground="accent" width={width} />}
        />,
      );
    case 'communityWord':
      // A tap opens the Entry over the Feed, which, as from every Feed Notice, makes nothing Seen.
      return page(
        { style: 'hero', under: 'row' },
        <CommunityWordCard
          row={card.row}
          adds={card.adds}
          mascot={(width) => <MascotAs state="celebrates" ground="accent" width={width} />}
          onOpen={() => {
            openEntryScreen(card.row.entryId, `/entry/${card.row.entryId}`);
          }}
        />,
      );
    case 'firstWeek':
      return page(
        CENTRED,
        <FirstWeekCard
          day={card.firstWeekDay}
          streak={card.streak}
          widget={nativeModules.has('widget')}
        />,
      );
    case 'levelMilestone':
      return page(CENTRED, <LevelMilestoneCard level={card.level} name={card.name} />);
    case 'saveProgress':
      return page(
        CENTRED,
        <SaveProgressCard
          onSave={() => {
            openScreen('/settings/account');
          }}
        />,
      );
    case 'enoughForToday':
      return page(CENTRED, <EnoughForTodayCard />);
    case 'notificationExplainer':
    case 'notificationReask':
      return page(CENTRED, <NotificationAskCard notice={card.notice} onYes={askPermission} />);
  }
}

const styles = StyleSheet.create({
  // Cut at the tab bar, which is see-through over a Feed Background.
  screen: { flex: 1, overflow: 'hidden' },
});
