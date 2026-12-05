import { useReadersOffHint } from '../readers-filter';

/**
 * The line under a card read from the backend's own tables while Аналітика's
 * readers filter is not «Усі»: those tables count every reader. Nothing for «Усі».
 */
export function ReadersOffNote({ className = '' }: { readonly className?: string }) {
  const hint = useReadersOffHint();
  if (hint === undefined) return null;
  return <p className={`text-xs text-subtle ${className}`}>{hint}</p>;
}
