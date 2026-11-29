import type { ComponentProps } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useTokens } from '../providers/TokensProvider';
import { digitFace } from '../tokens';

/** A piece of a text: a run of digits or a run of anything else. */
export interface TextRun {
  readonly text: string;
  readonly digits: boolean;
}

/** The text in runs of digits and runs of the rest, in order; no run is empty. */
export function digitRuns(text: string): readonly TextRun[] {
  return text
    .split(/(\d+)/)
    .filter((run) => run !== '')
    .map((run) => ({ text: run, digits: /^\d/.test(run) }));
}

/**
 * A `Text` whose digits stand out from the letters: inside text set in the
 * word family, each run of digits is set in the UI family, whose «0» cannot
 * be taken for «О» (owner's answer of 29.11). Text in any other family, and
 * children that are not a string or a number, are drawn as they are.
 */
export function DigitText({ children, style, ...props }: ComponentProps<typeof Text>) {
  const tokens = useTokens();
  const text = typeof children === 'number' ? String(children) : children;
  const face =
    typeof text === 'string' ? digitFace(tokens, StyleSheet.flatten(style) ?? {}) : undefined;
  if (face === undefined || typeof text !== 'string') {
    return (
      <Text {...props} style={style}>
        {children}
      </Text>
    );
  }
  return (
    <Text {...props} style={style}>
      {digitRuns(text).map((run, index) =>
        run.digits ? (
          <Text key={index} style={face}>
            {run.text}
          </Text>
        ) : (
          run.text
        ),
      )}
    </Text>
  );
}
