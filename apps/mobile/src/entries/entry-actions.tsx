import {
  buildShareCardContent,
  entryCardTitle,
  type AnyEntryCard,
  type KnowledgeMark,
} from '@slovo/core';
import {
  CollectionButton,
  CollectionSheet,
  CornerActions,
  DislikeButton,
  EntryMenuSheet,
  FavoriteButton,
  HideChoiceSheet,
  MistakeReportSheet,
  ShareSheet,
  type EntryCardSlots,
  type EntrySwipe,
  useUndoToast,
} from '@slovo/ui';
import { useState, type ReactNode } from 'react';

import { refusalText } from '../saved/collection-refusal';
import { deviceClock } from '../device/device-clock';
import { edition, editionStrings } from '../edition/edition';
import { useEntryCollections } from '../saved/collections';
import { useComposition } from '../composition';
import { useFavorite } from '../saved/favorites';
import { useKnowledgeMark } from '../knowledge/marks';
import { useHide } from '../mix/hiding';
import { useSendMistakeReport } from '../mistake-report-send';
import { useDevicePhotos } from '../share/device-photos';
import { sessionShareFormat, shareCardFileName } from '../share/share-card';
import { usePinnedWordItem } from '../widget/pinned-word-item';
import { useShell, type ShareCard } from '../shell-value';
import { useEditionInEffect } from '../edition/remote-switches';

/** The Knowledge Mark of an Entry's card, as state plus callbacks. */
type Knowledge = ReturnType<typeof useKnowledgeMark>;

/**
 * The marks of an Entry's card: its Knowledge Mark while the Knowledge
 * switch is on in effect, set by its side swipes.
 */
export interface EntryMarks {
  knowledge: Knowledge | undefined;
}

/** The marks of the card of an Entry: its Knowledge Mark read once. */
export function useEntryMarks(entryId: string): EntryMarks {
  const inEffect = useEditionInEffect();
  const knowledge = useKnowledgeMark(entryId);
  return {
    knowledge: inEffect.isFeatureEnabled('knowledge') ? knowledge : undefined,
  };
}

/**
 * The side swipes of an Entry's card that set its Knowledge Mark, with the
 * stamp and the undo toast: there only when the Knowledge switch is on in
 * effect. Feed Notices take none.
 */
export function entrySwipe({ knowledge }: EntryMarks): EntrySwipe | undefined {
  return knowledge !== undefined
    ? { mark: knowledge.mark, onMark: knowledge.set, onUndo: knowledge.undo }
    : undefined;
}

/**
 * Everything an Entry's card can do, each action read once: Favorite, its
 * Collections, share, hide, the Mistake Report and the marks, as state plus
 * callbacks, and the sheets the actions open. The corner lays them out.
 */
interface EntryCardActions {
  card: AnyEntryCard;
  title: string;
  marks: EntryMarks;
  favorite: ReactNode;
  collection: ReactNode;
  share: OpenedAction | undefined;
  report: OpenedAction | undefined;
  /** None on the Word of the Day, which can never be hidden (owner, 18.12). */
  onHide: (() => void) | undefined;
  /** The «Не подобається» button, which hides the Entry in one tap; none where `onHide` is none. */
  dislike: ReactNode;
  sheets: ReactNode;
}

/** The actions of the card of an Entry, wherever the card appears. */
function useEntryCardActions(card: AnyEntryCard, askedToShare?: AskedToShare): EntryCardActions {
  const { entryId } = card;
  const title = entryCardTitle(card);
  const marks = useEntryMarks(entryId);
  const favorite = useFavorite(entryId);
  const hide = useHide(card);
  const collection = useCollectionAction(entryId, title);
  const share = useShareAction(card, askedToShare);
  const report = useMistakeReportAction(entryId);
  const hideable = !(card.kind === 'word' && card.wordOfTheDay !== undefined);
  return {
    card,
    title,
    marks,
    favorite: <FavoriteButton inFavorites={favorite.inFavorites} onToggle={favorite.toggle} />,
    collection: collection.button,
    share,
    report,
    onHide: hideable ? hide.open : undefined,
    dislike: hideable ? <DislikeButton onPress={hide.dislike} /> : undefined,
    sheets: (
      <>
        <HideChoiceSheet {...hide.choice} />
        {collection.sheet}
        {share?.sheet}
        {report?.sheet}
      </>
    ),
  };
}

/**
 * The widget's share button asked the screen of a card to share it. The screen
 * holds the ask until the reader closes the sheet: a return to the foreground
 * can open the composition again and mount the card anew, sheet and all.
 */
export interface AskedToShare {
  readonly asked: boolean;
  /** The reader closed the share sheet. */
  readonly done: () => void;
}

/**
 * The slots of an Entry card, wherever the card appears: its corner
 * (`EntryCorner`) and its side swipes. With `askedToShare` its share sheet
 * opens as the card shows.
 */
export function useEntrySlots(card: AnyEntryCard, askedToShare?: AskedToShare): EntryCardSlots {
  const actions = useEntryCardActions(card, askedToShare);
  return {
    corner: <EntryCorner actions={actions} />,
    swipe: entrySwipe(actions.marks),
  };
}

/**
 * The corner of an Entry card (XSwipe): the «Не подобається» thumbs-down,
 * the heart, the «До колекції» bookmark and the «⋯» button, whose sheet also
 * shares, hides and reports the Entry, each while it is on. The Word of the
 * Day has no hide and no thumbs-down.
 */
function EntryCorner({ actions }: { actions: EntryCardActions }) {
  return (
    <>
      <MenuCorner
        title={actions.title}
        entryId={actions.card.entryId}
        entryKind={actions.card.kind}
        knowledge={actions.marks.knowledge}
        dislike={actions.dislike}
        favorite={actions.favorite}
        collection={actions.collection}
        onShare={actions.share?.open}
        onHide={actions.onHide}
        onReport={actions.report?.open}
      />
      {actions.sheets}
    </>
  );
}

/**
 * The corner's buttons and the «⋯» sheet they open, titled with the Entry.
 * The sheet's mark items set or clear the Knowledge Mark, only while the
 * Knowledge switch is on in effect, and say so in a 2.2 s toast with no undo.
 * «Поділитися», «Сховати» and «Повідомити про помилку» open their own sheet
 * once the «⋯» sheet has slid away, as one modal at a time is presented.
 */
function MenuCorner({
  title,
  entryId,
  entryKind,
  knowledge,
  dislike,
  favorite,
  collection,
  onShare,
  onHide,
  onReport,
}: {
  title: string;
  entryId: string;
  entryKind: AnyEntryCard['kind'];
  knowledge: Knowledge | undefined;
  dislike?: ReactNode;
  favorite?: ReactNode;
  collection?: ReactNode;
  onShare?: (() => void) | undefined;
  onHide?: (() => void) | undefined;
  onReport?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [followUp, setFollowUp] = useState<{ open: () => void }>();
  const pin = usePinnedWordItem(entryId, open);
  const showToast = useUndoToast();
  const toasts = editionStrings.knowledge.swipe.menu.toasts;
  /** The mark just set, which the toast names once the sheet is gone and no longer covers it. */
  const [marked, setMarked] = useState<KnowledgeMark>();
  const close = () => {
    setOpen(false);
  };
  const after = (next: (() => void) | undefined) =>
    next === undefined
      ? undefined
      : () => {
          setFollowUp({ open: next });
          close();
        };
  return (
    <>
      <CornerActions
        dislike={dislike}
        favorite={favorite}
        collection={collection}
        onMore={() => {
          // A sheet whose tab was hidden as it closed never said it was gone.
          setMarked(undefined);
          setOpen(true);
        }}
      />
      <EntryMenuSheet
        visible={open}
        entryTitle={title}
        entryKind={entryKind}
        marks={
          knowledge && {
            mark: knowledge.mark,
            // The sheet asks to close itself once the switch is seen over.
            onSet: (mark) => {
              knowledge.set(mark);
              setMarked(mark);
            },
            onClear: () => {
              close();
              knowledge.clear();
              showToast({ message: toasts.cleared, brief: true });
            },
          }
        }
        onShare={after(onShare)}
        pin={
          pin && {
            pinned: pin.pinned,
            onPress: () => {
              close();
              pin.onPress();
            },
          }
        }
        onHide={after(onHide)}
        onReport={after(onReport)}
        onClose={close}
        onDismissed={() => {
          if (marked !== undefined) showToast({ message: toasts[marked], brief: true });
          setMarked(undefined);
          followUp?.open();
          setFollowUp(undefined);
        }}
      />
    </>
  );
}

/** An action that opens a sheet from the «⋯» sheet; none while it is off. */
interface OpenedAction {
  open: () => void;
  sheet: ReactNode;
}

/**
 * The share item of an Entry's «⋯» sheet, and the share sheet it opens:
 * there only when the binary can capture the Share Card and the Share Cards
 * switch is on in effect.
 */
function useShareAction(
  card: AnyEntryCard,
  askedToShare: AskedToShare | undefined,
): OpenedAction | undefined {
  const [open, setOpen] = useState(askedToShare?.asked === true);
  const { shareCard } = useShell();
  const share = useEditionInEffect().isFeatureEnabled('shareCards') ? shareCard : undefined;
  if (share === undefined) return undefined;
  return {
    open: () => {
      setOpen(true);
    },
    sheet: (
      <EntryShareSheet
        card={card}
        share={share}
        visible={open}
        onClose={() => {
          setOpen(false);
          askedToShare?.done();
        }}
      />
    ),
  };
}

/**
 * The share sheet of an Entry's card, over its Share Card, in the format
 * chosen last this session. Sharing writes no user state.
 */
function EntryShareSheet({
  card,
  share,
  visible,
  onClose,
}: {
  card: AnyEntryCard;
  share: ShareCard;
  visible: boolean;
  onClose: () => void;
}) {
  const composition = useComposition();
  const content = buildShareCardContent({ card }, editionStrings, edition.locale, deviceClock);
  const photos = useDevicePhotos((format) => {
    void composition.analytics.shareCardSaved('entry', format);
  });
  return (
    <ShareSheet
      visible={visible}
      content={content}
      watermark={edition.displayName}
      initialFormat={sessionShareFormat.format}
      onFormatChange={(format) => {
        sessionShareFormat.choose(format);
      }}
      onShare={(view, format) =>
        share(view, shareCardFileName(edition.displayName, content), format, () => {
          void composition.analytics.shareCardShared('entry', card.entryId);
        })
      }
      onClose={onClose}
      photos={photos}
    />
  );
}

/**
 * The «Повідомити про помилку» item of an Entry's «⋯» sheet, and the sheet
 * it opens: there only while Mistake Reports are on in effect.
 * «Надіслати» closes the sheet and sends the report (`useSendMistakeReport`).
 */
function useMistakeReportAction(entryId: string): OpenedAction | undefined {
  const [open, setOpen] = useState(false);
  const send = useSendMistakeReport();
  if (send === undefined) return undefined;
  const close = () => {
    setOpen(false);
  };
  return {
    open: () => {
      setOpen(true);
    },
    sheet: (
      <MistakeReportSheet
        visible={open}
        onClose={close}
        onSend={({ type, comment }) => {
          close();
          send({ entryId, type, comment });
        }}
      />
    ),
  };
}

/**
 * The «До колекції» button of an Entry's corner, filled once the Entry is
 * in a Collection, and the sheet it opens, titled with the Entry.
 */
function useCollectionAction(
  entryId: string,
  title: string,
): {
  button: ReactNode;
  sheet: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const filing = useEntryCollections(entryId);
  const filedNames = filing.collections
    .filter(({ id }) => filing.isFiled(id))
    .map(({ name }) => name);
  return {
    button: (
      <CollectionButton
        filed={filedNames.length > 0}
        onPress={() => {
          setOpen(true);
        }}
      />
    ),
    sheet: (
      <CollectionSheet
        visible={open}
        entryTitle={title}
        collections={filing.collections}
        isFiled={filing.isFiled}
        onToggle={filing.setFiled}
        onClose={() => {
          setOpen(false);
        }}
        onCreate={async (name) => {
          const result = await filing.create(name);
          return result.ok
            ? undefined
            : refusalText(editionStrings.collections.sheet.refusal, result.reason);
        }}
      />
    ),
  };
}
