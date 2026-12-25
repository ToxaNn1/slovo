import { useReadersOffHint } from '../readers-filter';

/**
 * The line under a card read from the backend's own tables while Аналітика's
 * readers or platform filter is not «Усі»: those tables count every reader of
 * both platforms. Nothing while both are «Усі».
 */
export function ReadersOffNote({ className = '' }: { readonly className?: string }) {
  const hint = useReadersOffHint();
  if (hint === undefined) return null;
  return <p className={`text-xs text-subtle ${className}`}>{hint}</p>;
}
