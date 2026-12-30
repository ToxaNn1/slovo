import Svg, { Circle, Path } from 'react-native-svg';

/** The marks of the wallpaper guide's board, as strokes on a 24 × 24 box with the width of each. */
const marks = {
  plus: { path: 'M12 5v14M5 12h14', stroke: 3.8 },
  down: { path: 'M5 9l7 7 7-7', stroke: 3.4 },
  search: { path: 'M15 15l5 5', stroke: 2.8 },
  next: { path: 'M4 12h15M13 6l6 6-6 6', stroke: 3.2 },
  tick: { path: 'M5 12.5l4.5 4.5L19 7', stroke: 3.8 },
} as const;

/**
 * A round-ended mark of the wallpaper guide: a button of Shortcuts as iOS draws it, so not one
 * of the slanted icon set, the arrow of «Далі» or a tick. VoiceOver skips it.
 */
export function GuideMark({
  name,
  color,
  size,
}: {
  name: keyof typeof marks;
  color: string;
  size: number;
}) {
  const { path, stroke } = marks[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      {name === 'search' && (
        <Circle cx={10.5} cy={10.5} r={6} stroke={color} strokeWidth={stroke} />
      )}
      <Path
        d={path}
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
