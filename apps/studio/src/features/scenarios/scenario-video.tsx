import type { FreestyleItem } from '@slovo/contracts/studio';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Banner, BigButton } from '../../components/kit';
import type { FreestyleApi } from '../freestyle/freestyle-api';
import { Writing } from '../generation/new-generation';
import { SPEND_KEY } from '../spend/spend-line';

/**
 * «Зробити відео» of a Scenario: Claude draws it as a free-style video, the
 * Scenario, its word, Entry and Побажання the prompt, and it opens there to
 * watch, rewrite, rate and render.
 */
export function ScenarioVideo({
  api,
  generationId,
  scenario,
  onFreestyle,
}: {
  api: Pick<FreestyleApi, 'scenarioVideo'>;
  generationId: string;
  scenario: number;
  onFreestyle: (item: FreestyleItem) => void;
}) {
  const queryClient = useQueryClient();
  const make = useMutation({
    mutationFn: () => api.scenarioVideo(generationId, scenario),
    // Claude is paid even when the answer fails to arrive or to read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SPEND_KEY }),
    onSuccess: (result) => {
      if (result.kind === 'ready') onFreestyle(result.item);
    },
  });
  const problem = make.data !== undefined && make.data.kind !== 'ready' ? make.data.message : null;
  return (
    <section aria-label="Відео" className="flex flex-col gap-3">
      {make.isPending && <Writing text="Claude малює відео… це до 2 хвилин." />}
      {problem !== null && <Banner tone="destructive" title={problem} />}
      {make.isError && <Banner tone="destructive" title="Сервер не відповів. Спробуй ще раз." />}
      <BigButton
        disabled={make.isPending}
        onClick={() => {
          make.mutate();
        }}
      >
        Зробити відео
      </BigButton>
    </section>
  );
}
