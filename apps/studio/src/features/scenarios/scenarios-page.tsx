import {
  type Generation,
  MASCOT_MOODS,
  type MascotMood,
  type Scenario,
  scenarioSeconds,
  type Size,
} from '@slovo/contracts/studio';
import { Player } from '@remotion/player';
import { durationInFrames, FPS, FRAME_SIZES, ScenarioComposition } from '@slovo/studio-scenes';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ComponentType, useState } from 'react';

import { Button } from '../../components/ui/button';
import { fieldClass, problemOf, Writing } from '../generation/new-generation';
import type { GenerationApi } from '../generation/generation-api';
import { type MusicApi } from '../music/music-api';
import { MusicPicker } from '../music/music-page';
import type { BrowserRenderer } from '../render/browser-render';
import type { RenderApi } from '../render/render-api';
import { RenderPanel } from '../render/render-panel';
import { SPEND_KEY } from '../spend/spend-line';
import {
  editScene,
  moveScene,
  readHashtags,
  readSounds,
  sceneDuration,
  showHashtags,
} from './scenario-edit';

/** What the Scenarios and their editor talk to. */
export type ScenariosApi = GenerationApi & RenderApi & MusicApi;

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
  return (
    <Player
      component={PreviewComposition}
      inputProps={inputProps}
      durationInFrames={durationInFrames(scenario)}
      fps={FPS}
      compositionWidth={size.width}
      compositionHeight={size.height}
      style={{ width: '100%', aspectRatio: '9 / 16' }}
      controls
      loop
    />
  );
};

const seconds = (scenario: Scenario) =>
  `${String(Math.round(scenarioSeconds(scenario) * 10) / 10).replace('.', ',')} с`;

function ScenarioCard({
  scenario,
  index,
  preview: Show,
  onEdit,
}: {
  scenario: Scenario;
  index: number;
  preview: Preview;
  onEdit: () => void;
}) {
  return (
    <article
      aria-label={`Сценарій ${String(index + 1)}`}
      className="flex w-[78%] shrink-0 snap-center flex-col gap-3 rounded-2xl bg-surface p-3 shadow-[var(--panel-shadow)]"
    >
      <div className="mx-auto w-[min(100%,calc(50dvh*9/16))] overflow-hidden rounded-xl bg-sunk">
        <Show scenario={scenario} />
      </div>
      <h3 className="font-medium text-foreground">{scenario.title}</h3>
      <p className="text-sm text-muted-foreground">
        {seconds(scenario)} · сцен: {scenario.scenes.length}
      </p>
      {scenario.why !== '' && <p className="text-sm text-foreground">{scenario.why}</p>}
      {scenario.check !== '' && (
        <p className="rounded-lg bg-warn-soft p-2 text-sm text-warn">Перевір: {scenario.check}</p>
      )}
      <Button className="mt-auto h-11" onClick={onEdit}>
        Редагувати
      </Button>
    </article>
  );
}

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
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-medium text-foreground">
          Сцена {n} · {scene.type}
        </h4>
        <div className="flex gap-1">
          <Button
            variant="secondary"
            className="size-11"
            aria-label={`Сцену ${n} вище`}
            disabled={index === 0}
            onClick={() => {
              onChange(moveScene(draft, index, -1));
            }}
          >
            ↑
          </Button>
          <Button
            variant="secondary"
            className="size-11"
            aria-label={`Сцену ${n} нижче`}
            disabled={index === draft.scenes.length - 1}
            onClick={() => {
              onChange(moveScene(draft, index, 1));
            }}
          >
            ↓
          </Button>
        </div>
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        Текст сцени {n}
        <textarea
          className={fieldClass}
          rows={2}
          maxLength={220}
          value={scene.text}
          onChange={(event) => {
            onChange(editScene(draft, index, { text: event.target.value }));
          }}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Секунди сцени {n}
          <select
            className={fieldClass}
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
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          Емоція Рупора у сцені {n}
          <select
            className={fieldClass}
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
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        Звуки сцени {n}
        <input
          className={fieldClass}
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

function ScenarioEditor({
  api,
  generation,
  index,
  browserRenderer,
  onGeneration,
  onClose,
}: {
  api: ScenariosApi;
  generation: Generation;
  index: number;
  browserRenderer: BrowserRenderer;
  onGeneration: (generation: Generation) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const saved = generation.scenarios[index];
  const [draft, setDraft] = useState<Scenario | undefined>(saved);
  const [instruction, setInstruction] = useState('');
  const save = useMutation({
    mutationFn: (edited: Scenario) => api.saveScenario(generation.id, index, edited),
    onSuccess: onGeneration,
  });
  const rewrite = useMutation({
    mutationFn: () => api.rewrite(generation.id, index, { instruction: instruction.trim() }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: SPEND_KEY });
      if (result.kind !== 'ready') return;
      onGeneration(result.generation);
      setDraft(result.generation.scenarios[index]);
      setInstruction('');
    },
  });
  if (saved === undefined || draft === undefined) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const problem = problemOf(rewrite.data);
  return (
    <section aria-label="Редактор" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">
          Сценарій {index + 1}: {seconds(draft)}
        </h2>
        <Button variant="ghost" className="h-11" onClick={onClose}>
          До сценаріїв
        </Button>
      </div>
      <ol className="flex flex-col gap-3">
        {draft.scenes.map((_, at) => (
          <SceneEditor key={at} draft={draft} index={at} onChange={setDraft} />
        ))}
      </ol>
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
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
      <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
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
      <div className="flex flex-col gap-2 rounded-xl bg-agent-soft p-3">
        <label className="flex flex-col gap-1.5 text-sm text-agent">
          Що змінити
          <textarea
            className={fieldClass}
            rows={2}
            maxLength={1000}
            placeholder="Зроби смішніше і коротше"
            value={instruction}
            onChange={(event) => {
              setInstruction(event.target.value);
            }}
          />
        </label>
        {rewrite.isPending && <Writing text="Claude переписує сценарій…" />}
        {problem !== null && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <Button
          variant="secondary"
          className="h-11"
          disabled={instruction.trim() === '' || rewrite.isPending}
          onClick={() => {
            rewrite.mutate();
          }}
        >
          Попросити Claude
        </Button>
      </div>
      <MusicPicker
        api={api}
        generationId={generation.id}
        scenarioIndex={index}
        value={saved.music}
      />
      {dirty ? (
        <p className="text-sm text-warn">Збережи зміни, щоб рендерити нову версію.</p>
      ) : (
        <RenderPanel
          api={api}
          generationId={generation.id}
          scenarioIndex={index}
          scenario={saved}
          browserRenderer={browserRenderer}
        />
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося зберегти. Спробуй ще раз.
        </p>
      )}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] -mx-4 bg-background/90 px-4 py-3 backdrop-blur">
        <Button
          className="h-12 w-full text-base"
          disabled={!dirty || save.isPending}
          onClick={() => {
            save.mutate(draft);
          }}
        >
          {save.isPending ? 'Зберігаю…' : dirty ? 'Зберегти' : 'Збережено'}
        </Button>
      </div>
    </section>
  );
}

/** The Generation's 3 Scenarios side by side (a swipe on the phone) and the editor of one. */
export function ScenariosPage({
  api,
  generation,
  onGeneration,
  preview = PlayerPreview,
  browserRenderer,
}: {
  api: ScenariosApi;
  generation: Generation;
  onGeneration: (generation: Generation) => void;
  preview?: Preview;
  browserRenderer: BrowserRenderer;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  if (generation.status === 'failed') {
    return (
      <p role="alert" className="rounded-[10px] bg-destructive-soft p-3 text-sm text-destructive">
        {generation.error ?? 'Claude не написав сценаріїв.'}
      </p>
    );
  }
  if (editing !== null) {
    return (
      <ScenarioEditor
        key={editing}
        api={api}
        generation={generation}
        index={editing}
        browserRenderer={browserRenderer}
        onGeneration={onGeneration}
        onClose={() => {
          setEditing(null);
        }}
      />
    );
  }
  return (
    <section aria-label="Сценарії" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">3 сценарії</h2>
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
        {generation.scenarios.map((scenario, at) => (
          <ScenarioCard
            key={`${String(at)}-${scenario.title}`}
            scenario={scenario}
            index={at}
            preview={preview}
            onEdit={() => {
              setEditing(at);
            }}
          />
        ))}
      </div>
    </section>
  );
}
