import {
  type FreestyleItem,
  type IdeaGeneration,
  type Reading,
  readingFreestyle,
} from '@slovo/contracts/studio';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';

import { Screen, SoftButton } from '../../components/kit';
import type { FreestyleApi } from '../freestyle/freestyle-api';
import { alertClass, PostText } from '../freestyle/freestyle-page';
import { Writing } from '../generation/new-generation';
import { SPEND_KEY } from '../spend/spend-line';

/** One Reading: what the video shows, how long it runs, and the post that goes with it. */
function ReadingCard({
  reading,
  disabled,
  onMake,
}: {
  reading: Reading;
  disabled: boolean;
  onMake: () => void;
}) {
  const titleId = useId();
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 lg:p-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={titleId} className="min-w-0 font-display text-lg font-semibold break-words">
          {reading.title}
        </h2>
        <span className="flex-none font-mono text-xs text-subtle">{String(reading.seconds)} с</span>
      </div>
      {reading.look === 'slovo' && (
        <span className="w-fit rounded-full bg-sunk px-2.5 py-1 text-xs font-semibold text-primary">
          Стиль SLOVO
        </span>
      )}
      {reading.story !== '' && <p className="text-[15px] text-pretty">{reading.story}</p>}
      {(reading.caption !== '' || reading.hashtags.length > 0) && (
        <PostText
          post={{ caption: reading.caption, hashtags: reading.hashtags, emoji: reading.emoji }}
        />
      )}
      <SoftButton
        type="button"
        className="h-12 w-full font-semibold"
        disabled={disabled}
        onClick={onMake}
      >
        Зробити це відео
      </SoftButton>
    </article>
  );
}

/**
 * The three Readings of an idea Generation; «Зробити це відео» asks Claude
 * for the AI-відео of one, its caption kept with it, and opens it.
 */
export function ReadingsPage({
  api,
  generation,
  sub,
  onBack,
  onFreestyle,
}: {
  api: Pick<FreestyleApi, 'createFreestyle'>;
  generation: IdeaGeneration;
  sub: string;
  onBack: () => void;
  onFreestyle: (item: FreestyleItem) => void;
}) {
  const queryClient = useQueryClient();
  const make = useMutation({
    mutationFn: (reading: Reading) => api.createFreestyle(readingFreestyle(reading)),
    // Claude is paid even when the answer fails to arrive or to read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SPEND_KEY }),
    onSuccess: (result) => {
      if (result.kind === 'ready') onFreestyle(result.item);
    },
  });
  const problem = make.data !== undefined && make.data.kind !== 'ready' ? make.data.message : null;
  return (
    <Screen title="Прочитання" sub={sub} onBack={onBack}>
      <div className="flex flex-col gap-4">
        {generation.readings.length === 0 && (
          <p role="alert" className={alertClass}>
            {generation.error ?? 'Claude не написав прочитань. Спробуй ще раз.'}
          </p>
        )}
        {make.isPending && <Writing text="Claude малює відео… це до 2 хвилин." />}
        {problem !== null && (
          <p role="alert" className={alertClass}>
            {problem}
          </p>
        )}
        {make.isError && (
          <p role="alert" className={alertClass}>
            Сервер не відповів. Спробуй ще раз.
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          {generation.readings.map((reading, at) => (
            <ReadingCard
              key={at}
              reading={reading}
              disabled={make.isPending}
              onMake={() => {
                make.mutate(reading);
              }}
            />
          ))}
        </div>
      </div>
    </Screen>
  );
}
