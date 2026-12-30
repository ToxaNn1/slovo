import { fill, type Category, type Register, type Word } from '@slovo/contracts';
import {
  buildEntryRow,
  chipWords,
  partOfSpeechText,
  withoutStress,
  type ChipWordsLike,
  type Composition,
  type WordCardModel,
} from '@slovo/core';
import {
  CategoryPicture,
  useEdition,
  WordChipBack,
  type CardBackCalls,
  type WordChip,
} from '@slovo/ui';
import { useCallback, type ComponentProps } from 'react';

import { isQuiet, useBlockCategories, useSubcategories } from '../categories/categories';
import { subcategoryIdOf, useCategoryScreen } from '../categories/category-screen';
import { useComposition, useCompositionRead } from '../composition';
import { edition, editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { useOwnWordForm } from '../saved/own-word-form';
import { useOpenScreen } from '../use-open-screen';

const { wordCard, dashboard } = editionStrings;
const { chips: strings } = wordCard;

type BackProps = Omit<ComponentProps<typeof WordChipBack>, 'word' | 'onBack'>;

interface CardBackProps extends CardBackCalls {
  readonly card: WordCardModel;
}

/** The Card back a Word Chip of the card turns it to, from what the phone holds. */
export function CardBackOf({ chip, ...props }: CardBackProps & { chip: WordChip }) {
  switch (chip.kind) {
    case 'category':
      return <CategoryBack {...props} />;
    case 'partOfSpeech':
      return <PartOfSpeechBack {...props} />;
    case 'register':
      return <RegisterBack {...props} register={chip.register} />;
    case 'synonym':
      return chip.wordId === undefined ? (
        <AbsentSynonymBack {...props} text={chip.text} />
      ) : (
        <SynonymBack {...props} text={chip.text} wordId={chip.wordId} />
      );
  }
}

/** A Card back with the way back every one has. */
function Back({ card, onBack, ...back }: BackProps & Pick<CardBackProps, 'card' | 'onBack'>) {
  return <WordChipBack {...back} word={withoutStress(card.lemma)} onBack={onBack} />;
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(edition.locale) + text.slice(1);

/** The live Words of the card's Category in the Language Pack's order; none till they are read. */
function useCategoryWords({ categoryId }: WordCardModel): readonly Word[] {
  const read = useCallback(
    (open: Composition) => open.categoryEntries('word', categoryId),
    [categoryId],
  );
  const reading = useCompositionRead(read, 'Could not read the Words of a Card back');
  return reading.status === 'ready' ? reading.value : [];
}

/** Up to 3 Words like the card's as the Card back lists them. */
function wordsOf(
  words: readonly Word[],
  { card, onOpenWord }: CardBackProps,
  like: ChipWordsLike,
  heading?: string,
): NonNullable<BackProps['words']> {
  return {
    ...(heading !== undefined && { heading }),
    rows: chipWords(words, card, like).map(buildEntryRow),
    onOpen: onOpenWord,
  };
}

function CategoryBack(props: CardBackProps) {
  const { card } = props;
  const category = useBlockCategories('word').find(({ id }) => id === card.categoryId);
  // With the Category screens off the phone has its name and Words alone to show.
  return category === undefined ? (
    <BareCategoryBack {...props} />
  ) : (
    <FullCategoryBack {...props} category={category} />
  );
}

function BareCategoryBack(props: CardBackProps) {
  const { card } = props;
  const words = useCategoryWords(card);
  return (
    <Back
      {...props}
      kind={strings.kinds.category}
      title={card.categoryName ?? strings.kinds.category}
      picture={<CategoryPicture categoryId={card.categoryId} idPrefix="word-chip-back" />}
      texts={[]}
      words={wordsOf(words, props, 'category')}
    />
  );
}

/** The Category: its picture, description, counts, some Words, its screen and its place in the Mix. */
function FullCategoryBack({ category, ...props }: CardBackProps & { category: Category }) {
  const { card } = props;
  const { feed } = useComposition();
  // In the Feed the card stays with its back up, though its Category leaves the Mix.
  const { cards, share, toggleMix } = useCategoryScreen('word', category, undefined, (change) =>
    feed.holdCard(card.wordId, change),
  );
  const words = useCategoryWords(card);
  const subcategories = useSubcategories(category);
  const knowledge = useEditionInEffect().isFeatureEnabled('knowledge');
  const openScreen = useOpenScreen();
  const { count: plural } = useEdition();
  const quiet = isQuiet(category);
  const own = words.find(({ id }) => id === card.wordId);
  const subcategoryId = own && subcategoryIdOf(own);
  const subcategory = subcategories.find(({ id }) => id === subcategoryId);
  const texts: BackProps['texts'][number][] = [{ look: 'body', text: category.description }];
  if (!quiet && cards !== undefined) {
    const count = plural(dashboard.categories.count, cards.length);
    const known = String(cards.filter((one) => one.known).length);
    texts.push({
      look: 'strong',
      text: knowledge ? fill(strings.category.count, { count, known }) : count,
    });
  }
  if (subcategory !== undefined)
    texts.push({
      look: 'quiet',
      text: fill(strings.category.subcategory, { name: subcategory.displayName }),
    });
  const mix = { all: 'inMix', part: 'partlyInMix', none: 'add' } as const;
  return (
    <Back
      {...props}
      kind={strings.kinds.category}
      title={category.displayName}
      picture={<CategoryPicture categoryId={category.id} idPrefix="word-chip-back" />}
      texts={texts}
      words={wordsOf(words, props, 'category')}
      buttons={[
        {
          label: strings.category.words,
          testID: 'word-chip-back-category',
          onPress: () => {
            openScreen(`/card/category/${category.id}`);
          },
        },
        ...(quiet
          ? []
          : [
              {
                label: dashboard.category[mix[share]],
                labels: Object.values(mix).map((state) => dashboard.category[state]),
                testID: 'word-chip-back-mix',
                onPress: toggleMix,
              },
            ]),
      ]}
    />
  );
}

/** The part of speech in full, and a noun's gender with how it is said. */
function PartOfSpeechBack(props: CardBackProps) {
  const { card } = props;
  const { gender, categoryName } = card;
  const words = useCategoryWords(card);
  const { partOfSpeech: texts } = strings;
  return (
    <Back
      {...props}
      kind={strings.kinds[gender === undefined ? 'partOfSpeech' : 'partOfSpeechWithGender']}
      title={capital(wordCard.partsOfSpeech[card.partOfSpeech].full)}
      texts={
        gender === undefined
          ? []
          : [
              {
                look: 'body',
                text: fill(texts.gender, { gender: capital(wordCard.genders[gender].full) }),
              },
              { look: 'body', text: sayingOf(card.lemma, texts.demonstratives[gender]) },
            ]
      }
      words={
        categoryName === undefined
          ? undefined
          : wordsOf(words, props, 'partOfSpeech', fill(texts.more, { category: categoryName }))
      }
    />
  );
}

/** «Кажемо: цей скат.» with its demonstrative in bold. */
function sayingOf(lemma: string, demonstrative: string) {
  const [before = '', after = ''] = strings.partOfSpeech.say.split('{demonstrative}');
  const word = withoutStress(lemma);
  return [
    { text: fill(before, { word }) },
    { text: demonstrative, bold: true },
    { text: fill(after, { word }) },
  ];
}

/** A register label: where a dialect Word is said or how an archaic one left, and more such Words. */
function RegisterBack({ register, ...props }: CardBackProps & { register: Register }) {
  const { card } = props;
  const words = useCategoryWords(card);
  const region = register === 'dialectal' ? card.region : undefined;
  const fromRegion =
    region !== undefined && wordsOf(words, props, 'region', strings.register.moreFromRegion);
  const text =
    region !== undefined
      ? fill(strings.register.region, { region })
      : register === 'archaic'
        ? card.history
        : undefined;
  return (
    <Back
      {...props}
      kind={strings.kinds.register}
      title={strings.register.titles[register]}
      texts={text === undefined ? [] : [{ look: 'body', text }]}
      words={
        fromRegion !== false && fromRegion.rows.length > 0
          ? fromRegion
          : wordsOf(words, props, register, strings.register.more)
      }
    />
  );
}

/** A Synonym SLOVO has: its Word's meaning, read without making it Seen, and the way to its card. */
function SynonymBack({ text, wordId, ...props }: CardBackProps & { text: string; wordId: string }) {
  const { onOpenWord } = props;
  const read = useCallback((open: Composition) => open.entryCard(wordId), [wordId]);
  const reading = useCompositionRead(read, 'Could not read the Word of a Synonym');
  const word = reading.status === 'ready' && reading.value?.kind === 'word' ? reading.value : null;
  return (
    <Back
      {...props}
      kind={strings.kinds.synonym}
      title={capital(text)}
      texts={
        word === null
          ? []
          : [
              { look: 'quiet', text: capital(partOfSpeechText(wordCard, word.model, 'full')) },
              { look: 'meaning', text: word.model.primaryDefinition },
            ]
      }
      buttons={
        onOpenWord === undefined
          ? []
          : [
              {
                label: strings.synonym.open,
                testID: 'word-chip-back-open',
                onPress: () => {
                  onOpenWord(wordId);
                },
              },
            ]
      }
    />
  );
}

/** A Synonym SLOVO has no Word for: the reader may write it down as an Own Word. */
function AbsentSynonymBack({ text, ...props }: CardBackProps & { text: string }) {
  const form = useOwnWordForm((entryId) => `/entry/${entryId}`);
  return (
    <>
      <Back
        {...props}
        kind={strings.kinds.synonym}
        title={capital(text)}
        texts={[{ look: 'body', text: strings.synonym.absent }]}
        buttons={[
          {
            label: strings.synonym.addToOwnWords,
            testID: 'word-chip-back-own-word',
            onPress: () => {
              form.add(withoutStress(text));
            },
          },
        ]}
      />
      {form.sheet}
    </>
  );
}
