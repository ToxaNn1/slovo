import type { FeatureSwitch } from '@slovo/contracts';
import { useNavigate } from '@tanstack/react-router';

import { SilkSelect } from '../components/ui/silk-select';
import { RuleEditor } from './rule-editor';
import { rulesOf } from './switch-state';
import { SWITCH_TEXTS } from './switch-texts';
import { FEATURES, useSwitches } from './switches-data';

const selectClass =
  'h-11 rounded-[14px] border border-field-line bg-field px-3.5 text-sm font-normal';

/**
 * Правило: the Rules of one feature in the Edition the filter picks; the
 * feature is in the URL, so a cell's «Правила» opens it here.
 */
export function RuleTab({ feature }: { readonly feature: FeatureSwitch | undefined }) {
  const { picked, pickedAnswer, refetch } = useSwitches();
  const navigate = useNavigate();
  const open = (next: FeatureSwitch | undefined) =>
    navigate({
      to: '/switches/rule',
      search: (previous) => ({ ...previous, feature: next }),
    });

  return (
    <>
      <div className="flex w-full max-w-80 flex-col gap-1.5 self-start text-[13px] font-medium">
        <span aria-hidden>Світч</span>
        <SilkSelect
          label="Світч"
          value={feature}
          placeholder="Оберіть світч"
          options={FEATURES.map((name) => ({
            value: name,
            label: SWITCH_TEXTS[name].name,
            hint: name,
          }))}
          onChange={(next) => {
            void open(next);
          }}
          className={selectClass}
        />
      </div>

      {picked === undefined ? (
        <p className="text-sm text-muted-foreground">Оберіть одну Edition, щоб змінити правила.</p>
      ) : null}

      {picked !== undefined && feature !== undefined && pickedAnswer !== undefined ? (
        <RuleEditor
          // Keyed by the Rules too: a write made elsewhere (a matrix toggle, a
          // Kill switch) starts its drafts afresh, so saving never undoes it.
          key={`${picked.id}-${feature}-${JSON.stringify(rulesOf(pickedAnswer, feature))}`}
          edition={picked}
          feature={feature}
          rules={rulesOf(pickedAnswer, feature)}
          onSaved={refetch}
          onClose={() => {
            void open(undefined);
          }}
        />
      ) : null}
    </>
  );
}
