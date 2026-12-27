import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useEdition } from '../providers/EditionProvider';

/**
 * Keeps a name (a Collection's, the reader's) through `keep`, which resolves to the reason the
 * name is refused, in the Edition's words, or to nothing once it is kept. A
 * second submit while the first is being kept does nothing; a refusal is
 * announced and stays until `clearRefusal`, and one that comes after it, for a name
 * changed meanwhile, is passed over; a failure keeps nothing, is
 * logged as `failure` and shown and announced as the Edition's `nameFailed`,
 * so the reader can try again.
 */
export function useNameSubmit(
  keep: (name: string) => Promise<string | undefined>,
  failure: string,
) {
  const { nameFailed } = useEdition().strings.collections.sheet;
  const [problem, setProblem] = useState<{ text: string; refused: boolean }>();
  const submitting = useRef(false);
  /** Counts the changes of the name, so an answer about an older one is told apart. */
  const changes = useRef(0);

  /** Resolves to whether the name was kept. */
  async function submit(name: string): Promise<boolean> {
    if (submitting.current) return false;
    submitting.current = true;
    const asked = changes.current;
    try {
      const reason = await keep(name);
      if (reason !== undefined && asked !== changes.current) return false;
      setProblem(reason === undefined ? undefined : { text: reason, refused: true });
      if (reason !== undefined) AccessibilityInfo.announceForAccessibility(reason);
      return reason === undefined;
    } catch (error) {
      // Nothing was kept: the field stays as the reader typed it, to try again.
      console.error(failure, error);
      if (asked !== changes.current) return false;
      setProblem({ text: nameFailed, refused: false });
      AccessibilityInfo.announceForAccessibility(nameFailed);
      return false;
    } finally {
      submitting.current = false;
    }
  }

  return {
    refusal: problem?.text,
    /** Whether the name itself is refused, so the same one is no use trying again. */
    refused: problem?.refused ?? false,
    clearRefusal: () => {
      changes.current += 1;
      setProblem(undefined);
    },
    submit,
    /** Whether a name is being kept now. */
    isSubmitting: () => submitting.current,
  };
}
