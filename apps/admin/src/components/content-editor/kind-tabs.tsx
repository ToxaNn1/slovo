import { cn } from '../../lib/utils';
import { CONTENT_KINDS, type KindEditor } from './kinds';
import { Button } from '../ui/button';

/** The kinds of record as a row of pill tabs on the glass, shared by Записи and Перегляд. */
export function KindTabs({
  kind,
  onPick,
}: {
  readonly kind: KindEditor['kind'];
  readonly onPick: (editor: KindEditor) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Види записів"
      className="flex flex-wrap gap-1 self-start rounded-[18px] border border-surface-line bg-surface p-[5px] text-[13px] font-medium backdrop-blur-[18px] max-[760px]:max-w-full max-[760px]:flex-nowrap max-[760px]:overflow-x-auto"
    >
      {CONTENT_KINDS.map((each) => (
        <Button
          variant="bare"
          key={each.kind}
          type="button"
          role="tab"
          aria-selected={each.kind === kind}
          className={cn(
            'rounded-[13px] px-[15px] py-[9px] whitespace-nowrap',
            each.kind === kind
              ? 'bg-surface-solid font-semibold shadow-[0_6px_16px_rgb(106_69_232/0.12)]'
              : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => {
            onPick(each);
          }}
        >
          {each.name}
        </Button>
      ))}
    </div>
  );
}
