import {
  type FreestyleItem,
  type Generation,
  MASCOT_MOODS,
  type MascotMood,
  type Scenario,
  ScenarioSchema,
  scenarioSeconds,
  type Size,
  type WordGeneration,
} from '@slovo/contracts/studio';
import { Player } from '@remotion/player';
import {
  durationInFrames,
  FPS,
  FRAME_SIZES,
  ScenarioComposition,
  soundCues,
} from '@slovo/studio-scenes';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ComponentType, useState } from 'react';

import { Banner, BigButton, Screen, Sheet, SoftButton } from '../../components/kit';
import { ClearDraft, type DraftParse, schema, text, useDraftState } from '../../lib/drafts';
import { cn } from '../../lib/utils';
import { fieldClass, problemOf, Writing } from '../generation/new-generation';
import type { GenerationApi } from '../generation/generation-api';
import type { FreestyleApi } from '../freestyle/freestyle-api';
import { SPEND_KEY } from '../spend/spend-line';
import { ScenarioVideo } from './scenario-video';
import {
  editScene,
  moveScene,
  readHashtags,
  readSounds,
  sceneDuration,
  showHashtags,
} from './scenario-edit';

/** What the Scenarios and their editor talk to. */
export type ScenariosApi = GenerationApi & Pick<FreestyleApi, 'scenarioVideo'>;

export const MOOD_NAMES: Record<MascotMood, string> = {
  '': 'Без Рупора',
  waits: 'Чекає',
  shouts: 'Кричить',
  happy: 'Радіє',
  surprised: 'Дивується',
  cringes: 'Ніяковіє',
  sad: 'Сумує',
  celebrates: 'Святкує',
  sleeps: 'Спить',
};

/** A scene's seconds to pick from: 1 to 9 by half a second. */
const DURATIONS = Array.from({ length: 17 }, (_, at) => 1 + at / 2);

/** A Scenario's moving preview: the studio-scenes composition on Remotion's player. */
export type Preview = ComponentType<{ scenario: Scenario }>;

/** The composition's props as a plain record, the shape Remotion's player takes. */
interface PreviewProps extends Record<string, unknown> {
  scenario: Scenario;
  size: Size;
}

function PreviewComposition(props: PreviewProps) {
  return <ScenarioComposition {...props} />;
}

export const PlayerPreview: Preview = ({ scenario }) => {
  const size = FRAME_SIZES['9:16'];
  const inputProps: PreviewProps = { scenario, size: '9:16' };
  // Every sound cue stays mounted, plus the bed and the music: past the
  // Player's shared audio tags it throws and shows nothing. The count is
  // fixed once the Player mounts, so a new count mounts a new Player.
  const audioTags = soundCues(scenario).length + 2;
  return (
    <Player
      key={audioTags}
      component={PreviewComposition}
      inputProps={inputProps}
      durationInFrames={durationInFrames(scenario)}
      fps={FPS}
      compositionWidth={size.width}
      compositionHeight={size.height}
      style={{ width: '100%', aspectRatio: '9 / 16' }}
      numberOfSharedAudioTags={audioTags}
      controls
      loop
    />
  );
};

const seconds = (scenario: Scenario) =>
  `${String(Math.round(scenarioSeconds(scenario) * 10) / 10).replace('.', ',')} с`;

/** «1 сцена», «3 сцени», «5 сцен». */
export function scenesCount(n: number): string {
  const ten = n % 10;
  const hundred = n % 100;
  const word =
    ten === 1 && hundred !== 11
      ? 'сцена'
      : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)
        ? 'сцени'
        : 'сцен';
  return `${String(n)} ${word}`;
}

const sceneMeta = (scene: Scenario['scenes'][number]) =>
  [
    `${String(scene.dur).replace('.', ',')} с`,
    MOOD_NAMES[scene.mascot].toLowerCase(),
    ...(scene.sounds.length > 0 ? [scene.sounds.join(', ')] : []),
  ].join(' · ');

function ScenarioCard({
  scenario,
  index,
  picked,
  updated,
  onPick,
}: {
  scenario: Scenario;
  index: number;
  picked: boolean;
  updated: boolean;
  onPick: () => void;
}) {
  return (
    <article
      aria-label={`Сценарій ${String(index + 1)}`}
      className={cn(
        'flex flex-col gap-3 rounded-[20px] bg-surface px-4 pt-3.5 pb-4',
        picked ? 'shadow-[inset_0_0_0_2px_var(--primary)]' : 'opacity-[.86]',
      )}
    >
      <button
        type="button"
        aria-pressed={picked}
        onClick={onPick}
        className="-m-1 flex items-center gap-2.5 rounded-xl p-1 text-left"
      >
        <span
          className={cn(
            'grid size-6 flex-none place-items-center rounded-full',
            picked
              ? 'shadow-[inset_0_0_0_2px_var(--primary)]'
              : 'shadow-[inset_0_0_0_2px_var(--border-strong)]',
          )}
        >
          <span className={cn('size-3 rounded-full', picked && 'bg-primary')} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-base font-semibold break-words">
            {scenario.title}
          </span>
          <span className="block font-mono text-xs text-subtle">
            {scenesCount(scenario.scenes.length)} · {seconds(scenario)}
          </span>
        </span>
        {updated && (
          <span className="rounded-full bg-[color-mix(in_oklch,var(--info)_18%,transparent)] px-2 py-[3px] text-xs font-medium">
            оновлено
          </span>
        )}
      </button>
      <ol className="flex max-h-[168px] flex-col gap-2 overflow-y-auto">
        {scenario.scenes.map((scene, at) => (
          <li key={at} className="grid grid-cols-[28px_1fr] gap-2 text-sm">
            <span className="pt-0.5 font-mono text-xs font-semibold text-primary">
              {String(at + 1).padStart(2, '0')}
            </span>
            <span className="min-w-0 break-words">
              {scene.text}
              <span className="mt-0.5 block font-mono text-[11px] text-subtle">
                {sceneMeta(scene)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {(scenario.caption !== '' || scenario.hashtags.length > 0 || scenario.emoji.length > 0) && (
        <div className="flex flex-col gap-1.5 rounded-[14px] bg-sunk p-3 text-sm">
          {scenario.caption !== '' && (
            <p className="break-words whitespace-pre-line">{scenario.caption}</p>
          )}
          {scenario.hashtags.length > 0 && (
            <p className="text-primary [overflow-wrap:anywhere]">
              {showHashtags(scenario.hashtags)}
            </p>
          )}
          {scenario.emoji.length > 0 && (
            <p className="text-xl tracking-[2px]">{scenario.emoji.join('')}</p>
          )}
        </div>
      )}
      {scenario.why !== '' && <p className="text-sm text-muted-foreground">{scenario.why}</p>}
      {scenario.check !== '' && <Banner tone="warn" title={`Перевір: ${scenario.check}`} />}
    </article>
  );
}

/** Fields on a card sit sunk, as the boards draw them. */
const sunkField = cn(fieldClass, 'bg-sunk');

function SceneEditor({
  draft,
  index,
  onChange,
}: {
  draft: Scenario;
  index: number;
  onChange: (next: Scenario) => void;
}) {
  const scene = draft.scenes[index];
  if (scene === undefined) return null;
  const n = String(index + 1);
  return (
    <li className="flex flex-col gap-3 rounded-[18px] bg-surface p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-mono text-xs font-semibold text-primary">Сцена {n.padStart(2, '0')}</h3>
        <div className="flex gap-1">
          <SoftButton
            className="size-11 px-0"
            aria-label={`Сцену ${n} вище`}
            disabled={index === 0}
            onClick={() => {
              onChange(moveScene(draft, index, -1));
            }}
          >
            ↑
          </SoftButton>
          <SoftButton
            className="size-11 px-0"
            aria-label={`Сцену ${n} нижче`}
            disabled={index === draft.scenes.length - 1}
            onClick={() => {
              onChange(moveScene(draft, index, 1));
            }}
          >
            ↓
          </SoftButton>
        </div>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
        Текст
        <textarea
          aria-label={`Текст сцени ${n}`}
          className={sunkField}
          rows={2}
          maxLength={220}
          value={scene.text}
          onChange={(event) => {
            onChange(editScene(draft, index, { text: event.target.value }));
          }}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
          Секунди
          <select
            aria-label={`Секунди сцени ${n}`}
            className={sunkField}
            value={String(scene.dur)}
            onChange={(event) => {
              onChange(editScene(draft, index, { dur: sceneDuration(event.target.value) }));
            }}
          >
            {DURATIONS.map((option) => (
              <option key={option} value={String(option)}>
                {String(option).replace('.', ',')} с
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
          Емоція
          <select
            aria-label={`Емоція Рупора у сцені ${n}`}
            className={sunkField}
            value={scene.mascot}
            onChange={(event) => {
              const mood = MASCOT_MOODS.find((kept) => kept === event.target.value);
              if (mood !== undefined) onChange(editScene(draft, index, { mascot: mood }));
            }}
          >
            {MASCOT_MOODS.map((mood) => (
              <option key={mood} value={mood}>
                {MOOD_NAMES[mood]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
        Звуки
        <input
          aria-label={`Звуки сцени ${n}`}
          className={sunkField}
          placeholder="whoosh, pop"
          key={scene.sounds.join(',')}
          defaultValue={scene.sounds.join(', ')}
          onBlur={(event) => {
            onChange(editScene(draft, index, { sounds: readSounds(event.target.value) }));
          }}
        />
      </label>
    </li>
  );
}

/** An unsaved edit of a Scenario and the saved version it started from. */
interface Edit {
  base: Scenario;
  edited: Scenario;
}

const readScenario = schema(ScenarioSchema);

const readEdit: DraftParse<Edit | null> = (raw) => {
  if (raw === null) return null;
  if (typeof raw !== 'object' || !('base' in raw) || !('edited' in raw)) return undefined;
  const base = readScenario(raw.base);
  const edited = readScenario(raw.edited);
  return base === undefined || edited === undefined ? undefined : { base, edited };
};

const same = (a: Scenario, b: Scenario | undefined) => JSON.stringify(a) === JSON.stringify(b);

function ScenarioEditor({
  api,
  generation,
  index,
  preview: Show,
  onGeneration,
  onFreestyle,
  onClose,
}: {
  api: ScenariosApi;
  generation: WordGeneration;
  index: number;
  preview: Preview;
  onGeneration: (generation: Generation) => void;
  onFreestyle: (item: FreestyleItem) => void;
  onClose: () => void;
}) {
  const saved = generation.scenarios[index];
  const form = `edit-${String(index)}`;
  const [kept, setKept] = useDraftState<Edit | null>(form, 'scenario', null, readEdit);
  // An edit of an older version of the Scenario (Claude rewrote it since) is not restored.
  const draft = kept !== null && same(kept.base, saved) ? kept.edited : saved;
  const setDraft = (edited: Scenario) => {
    if (saved !== undefined) setKept({ base: saved, edited });
  };
  const save = useMutation({
    mutationFn: (edited: Scenario) => api.saveScenario(generation.id, index, edited),
    onSuccess: onGeneration,
  });
  if (saved === undefined || draft === undefined) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  return (
    <Screen
      title="Редактор"
      sub={`Сценарій ${String(index + 1)} · ${seconds(draft)}`}
      onBack={onClose}
      bar={
        <>
          {save.isError && (
            <p role="alert" className="text-center text-sm text-destructive">
              Не вдалося зберегти. Спробуй ще раз.
            </p>
          )}
          <BigButton
            disabled={!dirty || save.isPending}
            onClick={() => {
              save.mutate(draft);
            }}
          >
            {save.isPending ? 'Зберігаю…' : dirty ? 'Зберегти' : 'Збережено'}
          </BigButton>
          {dirty && <ClearDraft form={form} className="self-center" />}
        </>
      }
    >
      <section aria-label="Редактор" className="flex flex-col gap-5">
        <div className="mx-auto w-[min(100%,calc(46dvh*9/16))] overflow-hidden rounded-[18px] bg-sunk">
          <Show scenario={saved} />
        </div>
        <ol className="flex flex-col gap-3">
          {draft.scenes.map((_, at) => (
            <SceneEditor key={at} draft={draft} index={at} onChange={setDraft} />
          ))}
        </ol>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
          Підпис до відео
          <textarea
            className={fieldClass}
            rows={4}
            maxLength={2200}
            value={draft.caption}
            onChange={(event) => {
              setDraft({ ...draft, caption: event.target.value });
            }}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-muted-foreground">
          Хештеги
          <input
            className={fieldClass}
            defaultValue={showHashtags(draft.hashtags)}
            key={showHashtags(draft.hashtags)}
            onBlur={(event) => {
              setDraft({ ...draft, hashtags: readHashtags(event.target.value) });
            }}
          />
        </label>
        {dirty ? (
          <Banner tone="warn" title="Збережи зміни, щоб Claude зробив відео з нової версії." />
        ) : (
          <ScenarioVideo
            api={api}
            generationId={generation.id}
            scenario={index}
            onFreestyle={onFreestyle}
          />
        )}
      </section>
    </Screen>
  );
}

/** «Попросити Claude»: the owner's words, and Claude rewrites the picked Scenario. */
function AskSheet({
  generation,
  index,
  onAsked,
  onClose,
}: {
  generation: WordGeneration;
  index: number;
  onAsked: (instruction: string) => void;
  onClose: () => void;
}) {
  const form = `ask-${String(index)}`;
  const [instruction, setInstruction] = useDraftState(form, 'instruction', '', text);
  const ask = instruction.trim();
  return (
    <Sheet title="Попросити Claude" onClose={onClose}>
      <label className="flex flex-col gap-3 text-sm text-muted-foreground">
        Що змінити у {index + 1}-му варіанті?
        <textarea
          aria-label="Що змінити"
          rows={4}
          maxLength={1000}
          placeholder="Напр.: смішніше, менше тексту в 2-й сцені, Рупор більше дивується"
          value={instruction}
          onChange={(event) => {
            setInstruction(event.target.value);
          }}
          className="w-full rounded-[14px] bg-sunk px-3.5 py-3 text-base leading-[1.45] text-foreground outline-none placeholder:text-subtle"
        />
      </label>
      <BigButton
        disabled={ask === '' || generation.scenarios[index] === undefined}
        onClick={() => {
          onAsked(ask);
        }}
      >
        Надіслати
      </BigButton>
      <ClearDraft form={form} className="self-center" />
    </Sheet>
  );
}

/** The Generation's 3 Scenarios to pick from, Claude's rewrite of one, and its editor. */
export function ScenariosPage({
  api,
  generation,
  sub,
  onBack,
  onGeneration,
  onFreestyle,
  preview = PlayerPreview,
}: {
  api: ScenariosApi;
  generation: WordGeneration;
  sub: string;
  onBack: () => void;
  onGeneration: (generation: Generation) => void;
  onFreestyle: (item: FreestyleItem) => void;
  preview?: Preview;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState<{ index: number; instruction: string } | null>(null);
  const [updated, setUpdated] = useState<readonly number[]>([]);
  const rewrite = useMutation({
    mutationFn: (next: { index: number; instruction: string }) =>
      api.rewrite(generation.id, next.index, { instruction: next.instruction }),
    // Claude is paid even when the answer fails to arrive or to read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SPEND_KEY }),
    onSuccess: (result, next) => {
      if (result.kind !== 'ready') return;
      onGeneration(result.generation);
      setUpdated((was) => [...new Set([...was, next.index])]);
    },
  });
  if (generation.status === 'failed') {
    return (
      <Screen title="Сценарії" sub={sub} onBack={onBack}>
        <Banner tone="destructive" title="Сценаріїв немає">
          {generation.error ?? 'Claude не написав сценаріїв.'}
        </Banner>
      </Screen>
    );
  }
  if (editing !== null) {
    return (
      <ScenarioEditor
        key={editing}
        api={api}
        generation={generation}
        index={editing}
        preview={preview}
        onGeneration={onGeneration}
        onFreestyle={onFreestyle}
        onClose={() => {
          setEditing(null);
        }}
      />
    );
  }
  const problem = problemOf(rewrite.data);
  return (
    <Screen
      title="Сценарії"
      sub={sub}
      onBack={onBack}
      bar={
        <div className="grid grid-cols-[1fr_1.35fr] gap-2">
          <button
            type="button"
            disabled={rewrite.isPending}
            onClick={() => {
              setAsking(true);
            }}
            className="h-[52px] rounded-2xl bg-surface px-2 text-[15px] font-semibold whitespace-nowrap disabled:opacity-50"
          >
            Попросити Claude
          </button>
          <BigButton
            className="text-base"
            disabled={rewrite.isPending}
            onClick={() => {
              setEditing(picked);
            }}
          >
            Редагувати {picked + 1}-й
          </BigButton>
        </div>
      }
    >
      <section aria-label="Сценарії" className="flex flex-col gap-3">
        {rewrite.isPending && <Writing text="Claude переписує варіант…" />}
        {problem !== null && <Banner tone="destructive" title={problem} />}
        {rewrite.isError && (
          <Banner tone="destructive" title="Claude не відповів. Спробуй ще раз." />
        )}
        {asked !== null && (
          <p className="rounded-[14px] bg-sunk px-3.5 py-2.5 text-sm text-muted-foreground">
            Запит до Claude ({asked.index + 1}-й варіант): «{asked.instruction}»
          </p>
        )}
        {generation.scenarios.map((scenario, at) => (
          <ScenarioCard
            key={`${String(at)}-${scenario.title}`}
            scenario={scenario}
            index={at}
            picked={at === picked}
            updated={updated.includes(at)}
            onPick={() => {
              setPicked(at);
            }}
          />
        ))}
      </section>
      {asking && (
        <AskSheet
          generation={generation}
          index={picked}
          onClose={() => {
            setAsking(false);
          }}
          onAsked={(instruction) => {
            setAsking(false);
            setAsked({ index: picked, instruction });
            rewrite.mutate({ index: picked, instruction });
          }}
        />
      )}
    </Screen>
  );
}
