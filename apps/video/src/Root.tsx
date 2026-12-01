import { Composition, Still } from 'remotion';

import { Board, boardLength } from './board/Board';
import { Card } from './card/Card';
import { IntroSlide, IntroStory, introStoryLength } from './card/Intro';
import { FindMistake, findMistakeLength } from './fix/FindMistake';
import { GuessCompositions } from './guess/GuessRoot';
import { HideWord, hideWordLength } from './hide/HideWord';
import { HeroLoop, heroLoopLength } from './hero/HeroLoop';
import './look';
import { SayNicerCompositions } from './nicer/SayNicerRoot';
import { OneWordCompositions } from './oneword/OneWordRoot';
import { WordPost } from './post/WordPost';
import { Promo, promoLength } from './promo/Promo';
import { PromoSocial, promoSocialLength } from './promo/PromoSocial';
import { Bundiuchnyi } from './series/Bundiuchnyi';
import { beats } from './series/Missing';
import { StopFrameCompositions } from './stopframe/StopFrameRoot';
import { Stress, stressLength } from './stress/Stress';
import { StressSukhorebryi, stressSukhorebryiLength } from './stress/StressSukhorebryi';
import { WeekCompositions } from './week/WeekRoot';

export function Root() {
  return (
    <>
      <Composition
        id="Promo"
        component={Promo}
        durationInFrames={promoLength}
        fps={30}
        width={1920}
        height={1080}
      />
      {/* The same promo for Reels and TikTok: every scene lays itself out for 9:16. */}
      <Composition
        id="PromoVertical"
        component={Promo}
        durationInFrames={promoLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* The 15 s cut for Reels and TikTok: it starts with Рупор's shout. */}
      <Composition
        id="PromoSocial"
        component={PromoSocial}
        durationInFrames={promoSocialLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* The landing Hero's silent 4:5 loop: Рупор shouts ГРИЗОТА into its tiles. */}
      <Composition
        id="HeroLoop"
        component={HeroLoop}
        durationInFrames={heroLoopLength}
        fps={30}
        width={1080}
        height={1350}
      />
      {/* «Тобі бракувало слова», one Composition per episode. */}
      <Composition
        id="MissingBundiuchnyi"
        component={Bundiuchnyi}
        durationInFrames={beats.length}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* «Де наголос?»: the Stress mark finds its vowel. */}
      <Composition
        id="Stress"
        component={Stress}
        durationInFrames={stressLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* Week 1, Wednesday: «Де наголос?» for сухоребрий. */}
      <Composition
        id="StressSukhorebryi"
        component={StressSukhorebryi}
        durationInFrames={stressSukhorebryiLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* «Слово дня»: the split-flap board, for 16:9 and 9:16. */}
      <Composition
        id="Board"
        component={Board}
        durationInFrames={boardLength}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="BoardVertical"
        component={Board}
        durationInFrames={boardLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* «Знайди помилку»: a common calque, Рупор knocks it out. One Composition per episode. */}
      <Composition
        id="FindMistake"
        component={FindMistake}
        defaultProps={{ episode: 0 }}
        durationInFrames={findMistakeLength}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="FindMistake2"
        component={FindMistake}
        defaultProps={{ episode: 1 }}
        durationInFrames={findMistakeLength}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="FindMistake3"
        component={FindMistake}
        defaultProps={{ episode: 2 }}
        durationInFrames={findMistakeLength}
        fps={30}
        width={1080}
        height={1920}
      />
      {/* «Одним словом», «Стоп-кадр», «Скажи гарніше», «7 днів — 7 слів»: 9:16 only. */}
      {/* The 1080×1080 word card for Threads and Telegram: props come from --props. */}
      <Still
        id="WordCard"
        component={Card}
        defaultProps={{ kicker: 'Слово дня', foot: 'Тримай слово.' }}
        width={1080}
        height={1080}
      />
      {/* The main post design for our words: a 1080×1350 carousel, one slide per render, props from --props. */}
      <Still
        id="WordPost"
        component={WordPost}
        defaultProps={{
          slide: 'word',
          band: 'Слово 1 / 3',
          fitTo: 'пустослівʼя',
          entry: {
            word: 'нехлюй',
            stress: 4,
            pos: 'іменник, чоловічий рід',
            meaning: 'Незібрана, недбала у своїх справах людина; недбайло.',
            example: '«А ти, Підгайко? Ти ледар, нехлюй і сачок».',
            author: 'Всеволод Нестайко',
          },
        }}
        width={1080}
        height={1350}
      />
      {/* Day 0: the intro carousel (6 slides, 1080×1350) and the story. */}
      <Still
        id="IntroSlide"
        component={IntroSlide}
        defaultProps={{ slide: 1 }}
        width={1080}
        height={1350}
      />
      <Composition
        id="IntroStory"
        component={IntroStory}
        durationInFrames={introStoryLength}
        fps={30}
        width={1080}
        height={1920}
      />
      <OneWordCompositions />
      <GuessCompositions />
      <StopFrameCompositions />
      <SayNicerCompositions />
      <WeekCompositions />
      {/* «Сховай слово», level 5: the owner's game recording cut for 9:16, the word дримба. */}
      <Composition
        id="HideWordDrymba"
        component={HideWord}
        durationInFrames={hideWordLength}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
}
