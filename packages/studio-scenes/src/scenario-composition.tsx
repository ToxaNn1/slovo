import type { Scenario, Size } from '@slovo/contracts/studio';
import { AbsoluteFill } from 'remotion';

/** What the composition of a Scenario is rendered with, on the player and on the server alike. */
export interface ScenarioCompositionProps {
  readonly scenario: Scenario;
  readonly size: Size;
}

/**
 * The placeholder of the Scenario composition: the Scenario's title on a
 * plain ground. Ticket «studio-scenes» of spec #2242 draws the scenes.
 */
export function ScenarioComposition({ scenario }: ScenarioCompositionProps) {
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', background: '#fffaf2' }}>
      <h1 style={{ fontSize: 72, color: '#16132b' }}>{scenario.title}</h1>
    </AbsoluteFill>
  );
}
