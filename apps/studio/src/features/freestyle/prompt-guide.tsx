import type { ReactNode } from 'react';

import { Screen } from '../../components/kit';

/** A block of the guide: a heading and its text on the surface. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-[18px] bg-surface px-4 py-3.5">
      <h2 className="font-display text-[17px] font-semibold">{title}</h2>
      <div className="flex flex-col gap-2 text-[15px] leading-[1.45] text-pretty text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

function Points({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

const EXAMPLES = [
  {
    weak: 'Відео про слово шамотіти, атмосферне.',
    strong:
      'Їжачок уперше бачить сніг: виходить із нори, обнюхує білу землю, ловить носом сніжинки. Згори падає слово «пороша», під ним значення: «свіжий пухкий сніг». Їжачок радіє й підстрибує.',
    why: 'Маленька історія з подіями, а слово приходить тоді, коли сніг уже на екрані.',
  },
  {
    weak: 'Гарно покажи слово кебета.',
    strong:
      'Кінетична типографіка: слово «кебета» великими літерами вилітає на екран, під ним значення «кмітливість, тямущість». Далі по словах з’являється приклад: «Мав хлопець кебету — усе сам полагодив».',
    why: 'Слово, значення і приклад дано готові: вигадувати нічого не треба.',
  },
  {
    weak: 'Інфографіка про те, як мало слів ми знаємо.',
    strong:
      'Інфографіка: у мові сотні тисяч слів, а в щоденній мові ми вживаємо лише кілька тисяч. 1 квадратик = 500 слів. Спершу вся сітка квадратиків, потім підсвічується наша мала частина.',
    why: 'Числа й масштаб дано: сама модель їх не вигадає.',
  },
] as const;

function Example({ weak, strong, why }: { weak: string; strong: string; why: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-[18px] bg-surface px-4 py-3.5">
      <p className="text-xs font-semibold tracking-wide text-destructive uppercase">Слабко</p>
      <p className="text-[15px] leading-[1.45] text-muted-foreground">{weak}</p>
      <p className="mt-1 text-xs font-semibold tracking-wide text-primary uppercase">Сильно</p>
      <p className="text-[15px] leading-[1.45]">{strong}</p>
      <p className="text-[13px] text-pretty text-subtle">Чому: {why}</p>
    </div>
  );
}

/** «Як писати промпт»: how to write the free-style video's prompt, with examples. */
export function PromptGuide({ onBack }: { onBack: () => void }) {
  return (
    <Screen title="Як писати промпт" onBack={onBack}>
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
        <Part title="Що працює найкраще">
          <p>
            Маленька історія з 3–4 подій: хто, що робить, що змінюється. Потім — слово і його
            значення.
          </p>
          <Points
            items={[
              'Пиши слово в лапках «»: «пороша».',
              'Значення дай сам, своїми словами.',
              'Числа теж дай сам: їх ніхто не вигадає за тебе.',
            ]}
          />
        </Part>
        <Part title="Що виходить слабше">
          <Points
            items={[
              'Руки, люди й тварини в складному русі: їх малюють із простих фігур.',
              'Розмиті «атмосферні» промпти: відео вийде охайне, але нудне.',
            ]}
          />
        </Part>
        <Part title="Налаштування">
          <Points
            items={[
              '«Стиль SLOVO» — Рупор і наші шрифти. Без нього — чисте полотно.',
              'Розмір 9:16 — для Reels і TikTok.',
              '«Логотип SLOVO в кінці» — вмикай для постів.',
              'Довжина — 10–15 с.',
            ]}
          />
        </Part>
        <Part title="Кожне відео інше">
          <p>
            Приблизно одне з трьох-чотирьох виходить слабким. Тоді намалюй ще раз або виправ
            коротким побажанням у полі «Що змінити».
          </p>
          <p>Позначай гарні відео як «Вдале»: вони стають прикладами для наступних.</p>
        </Part>
        <h2 className="mt-2 px-0.5 font-display text-[17px] font-semibold">Приклади</h2>
        {EXAMPLES.map((example) => (
          <Example key={example.strong} {...example} />
        ))}
      </div>
    </Screen>
  );
}
