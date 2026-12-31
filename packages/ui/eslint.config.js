import shared from '@slovo/config/eslint';
import { tokenScope, tokenSelectors } from '@slovo/config/token-lint';
import reactHooks from 'eslint-plugin-react-hooks';

const cyrillicBan = {
  selector:
    'Literal[value=/[\\u0400-\\u04FF]/], TemplateElement[value.raw=/[\\u0400-\\u04FF]/], JSXText[value=/[\\u0400-\\u04FF]/]',
  message: 'The UI must not contain language-specific text; read it from the Edition.',
};

const compilerRulesOff = Object.fromEntries(
  Object.keys(reactHooks.configs.flat['recommended-latest'].rules)
    .filter((rule) => !['react-hooks/rules-of-hooks', 'react-hooks/exhaustive-deps'].includes(rule))
    .map((rule) => [rule, 'off']),
);

export default [
  ...shared,
  {
    // Text and token values come from the Edition, never from the UI code.
    // Cyrillic text is the tripwire for the UA Edition leaking in.
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', cyrillicBan],
    },
  },
  {
    // The same array again with the token selectors, for every file the token
    // rule covers: a later declaration replaces the earlier one.
    ...tokenScope,
    rules: {
      'no-restricted-syntax': ['error', cyrillicBan, ...tokenSelectors],
    },
  },
  {
    // The rules of hooks, effect dependencies and the React Compiler's rules.
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat['recommended-latest'].rules,
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Modules with Reanimated or gesture code opt out of the compiler with
    // 'use no memo', so its rules do not apply to them.
    files: [
      'src/dashboard/HeroReveal.tsx',
      'src/dashboard/CorrectionTypeRow.tsx',
      'src/dashboard/HeroSparks.tsx',
      'src/dashboard/MoodCheckIn.tsx',
      'src/dashboard/PreviousWords.tsx',
      'src/dashboard/QuietScreenRow.tsx',
      'src/dashboard/RailScreenCard.tsx',
      'src/dashboard/RailScreenHero.tsx',
      'src/categories/CategoryGrid.tsx',
      'src/primitives/NameSheet.tsx',
      'src/entries/CardTabs.tsx',
      'src/entries/SwipeMarks.tsx',
      'src/entries/reveal.tsx',
      'src/entries/CardTurn.tsx',
      'src/entries/WordChipLine.tsx',
      'src/entries/WordChipTile.tsx',
      'src/primitives/card-rest.ts',
      'src/feed/CommunityWordCard.tsx',
      'src/feed/FeedLoading.tsx',
      'src/feed/GesturesHintSheet.tsx',
      'src/feed/GoalReachedCard.tsx',
      'src/feed/WeeklyRecapCard.tsx',
      'src/feed/YesterdayCard.tsx',
      'src/entries/swipe-demo.tsx',
      'src/game/AnswerBanner.tsx',
      'src/game/AnswerSheet.tsx',
      'src/game/QuickQuestionRound.tsx',
      'src/game/ChipsRound.tsx',
      'src/game/CrossingGrid.tsx',
      'src/game/Flashcards.tsx',
      'src/game/FlashcardsAnswers.tsx',
      'src/game/FlashcardsGuide.tsx',
      'src/game/FlashcardSwipe.tsx',
      'src/game/GameHeader.tsx',
      'src/game/GameHub.tsx',
      'src/game/GameRound.tsx',
      'src/game/GameRulePicture.tsx',
      'src/game/GameTimer.tsx',
      'src/game/LetterWheel.tsx',
      'src/game/OrderedChips.tsx',
      'src/game/PairsGrid.tsx',
      'src/game/PairsRound.tsx',
      'src/game/PickRound.tsx',
      'src/game/RoundCard.tsx',
      'src/game/TracedCrosswordGrid.tsx',
      'src/game/ToReviewLine.tsx',
      'src/game/TypedRound.tsx',
      'src/game/useAnswerMotion.ts',
      'src/game/useTraceDrag.ts',
      'src/game/VowelButtons.tsx',
      'src/game/VowelRound.tsx',
      'src/knowledge/MarkSwitch.tsx',
      'src/onboarding/OnboardingHero.tsx',
      'src/onboarding/OnboardingStep.tsx',
      'src/onboarding/OnboardingVoiceList.tsx',
      'src/onboarding/RarityTestMotion.tsx',
      'src/onboarding/SplashOverlay.tsx',
      'src/progress/ActiveDaysCalendar.tsx',
      'src/progress/BadgeStamp.tsx',
      'src/progress/BadgeToast.tsx',
      'src/progress/NewLevelScreen.tsx',
      'src/progress/LevelCard.tsx',
      'src/primitives/BottomSheet.tsx',
      'src/primitives/Chip.tsx',
      'src/primitives/EdgeSwipeBack.tsx',
      'src/primitives/FallingMarks.tsx',
      'src/primitives/FlyingText.tsx',
      'src/primitives/Mascot.tsx',
      'src/primitives/OfflinePlate.tsx',
      'src/primitives/ScreenEnter.tsx',
      'src/primitives/ScrollToTop.tsx',
      'src/primitives/ScrollToTop.test.tsx',
      'src/primitives/PressedTile.tsx',
      'src/primitives/QuizOption.tsx',
      'src/primitives/SwipeableRow.tsx',
      'src/primitives/Switch.tsx',
      'src/primitives/TabBarButton.tsx',
      'src/primitives/TakenOut.tsx',
      'src/primitives/UndoToast.tsx',
      'src/primitives/useCascade.tsx',
      'src/primitives/VerticalPager.tsx',
      'src/primitives/WedgeLoader.tsx',
      'src/saved/CollectionCover.tsx',
      'src/saved/DueQuizMotion.tsx',
      'src/saved/FavoriteButton.tsx',
      'src/saved/PlaceSwitch.tsx',
      'src/search/RecentQueries.tsx',
      'src/settings/NarratorVoicePicker.tsx',
      'src/settings/RarityRangePicker.tsx',
      'src/settings/WallpaperGuideMotion.tsx',
      'src/settings/WidgetGuide.tsx',
      'src/share/ShareSheet.tsx',
    ],
    rules: compilerRulesOff,
  },
];
