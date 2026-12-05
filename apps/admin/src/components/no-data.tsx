/** What every Аналітика card says when its read has no data. */
export const NO_DATA = 'Немає даних';

/** The one way a card says it has no data: muted, and marked so the card around it quiets too. */
export function NoData() {
  return (
    <p data-empty className="text-[13px] text-subtle">
      {NO_DATA}
    </p>
  );
}
