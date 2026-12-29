import Svg, { Path } from 'react-native-svg';

/** The marks of the calendar's days (`Userie`), each a stroke of its own width in a box of 24. */
const glyphs = {
  check: { d: 'M5 12.5l4.5 4.5L19 7', width: 4 },
  pause: { d: 'M9 6v12M15 6v12', width: 3.8 },
  snow: { d: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9', width: 3 },
  dash: { d: 'M6 12h12', width: 3.4 },
} as const;

export type DayGlyphName = keyof typeof glyphs;

/** One mark of a day in `color`, for the eye alone: the day's own label says what it means. */
export function DayGlyph({
  name,
  size,
  color,
}: {
  name: DayGlyphName;
  size: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={glyphs[name].d}
        stroke={color}
        strokeWidth={glyphs[name].width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
