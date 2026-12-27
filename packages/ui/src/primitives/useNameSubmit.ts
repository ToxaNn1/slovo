import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useEdition } from '../providers/EditionProvider';

/**
 * Keeps a name (a Collection's, the reader's) through `keep`, which resolves to the reason the
 * name is refused, in the Edition's words, or to nothing once it is kept. A
 * second submit while the first is being kept does nothing; a refusal is
 * announced and stays until `clearRefusal`; a failure keeps nothing, is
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

  /** Resolves to whether the name was kept. */
  async function submit(name: string): Promise<boolean> {
    if (submitting.current) return false;
    submitting.current = true;
    try {
      const reason = await keep(name);
      setProblem(reason === undefined ? undefined : { text: reason, refused: true });
      if (reason !== undefined) AccessibilityInfo.announceForAccessibility(reason);
      return reason === undefined;
    } catch (error) {
      // Nothing was kept: the field stays as the reader typed it, to try again.
      console.error(failure, error);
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
      setProblem(undefined);
    },
    submit,
    /** Whether a name is being kept now. */
    isSubmitting: () => submitting.current,
  };
}
