import type { ColorTokens } from '@slovo/contracts';
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { badgeDrawn } from '../tokens';
import { badgeDots, badgeRays, type BadgeDrawing, type BadgePaint } from './badge-drawings';
import type { BadgeMarkState } from './badge-mark-state';

/** Two `#RRGGBB` colours mixed, `share` of it `over`; with another kind of colour, `base` as it is. */
function mixed(base: string, over: string, share: number): string {
  const channels = (color: string) =>
    /^#[0-9a-f]{6}$/i.test(color)
      ? [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
      : undefined;
  const [from, to] = [channels(base), channels(over)];
  if (from === undefined || to === undefined) return base;
  const pair = (value: number, index: number) =>
    Math.round(value + ((to[index] ?? value) - value) * share)
      .toString(16)
      .padStart(2, '0');
  return `#${from.map(pair).join('')}`;
}

/**
 * The colours of a card in one Colour Set. On a dark ground the outline is
 * cream, every shadow the accent, and an ink card the panel's lighter ink.
 */
function lookOf(isDark: boolean, light: ColorTokens, dark: ColorTokens, face: BadgePaint) {
  const own = isDark ? dark : light;
  const ink = isDark && face === 'ink' ? dark.panel : light.ink;
  const { mix } = badgeDrawn;
  return {
    paint: { paper: light.tile, sand: light.highlight, accent: own.accent, ink },
    edge: own.ink,
    shadow: isDark || face === 'sand' || face === 'ink' ? own.accent : light.ink,
    /** The line inside a double shadow. */
    shadowLine: isDark ? dark.background : light.ink,
    rays: mixed(ink, own.accent, mix.rays),
    /** The card and the figure of a Badge not yet earned. */
    ground: isDark ? dark.surfaceSunken : mixed(light.tileEdge, light.background, mix.ground),
    figure: isDark ? dark.highlight : mixed(light.tileEdge, light.ink, mix.figure),
  };
}

/** The drawing's parts, each in its own colour, or all in `figure`. */
function Parts({
  drawing,
  paint,
}: {
  drawing: BadgeDrawing;
  paint: Readonly<Record<BadgePaint, string>> | string;
}) {
  return (
    <G {...(drawing.transform === undefined ? {} : { transform: drawing.transform })}>
      {drawing.parts.map((part, index) => {
        const color = typeof paint === 'string' ? paint : paint[part.paint];
        return (
          <Path
            // The parts of a drawing never change their order.
            key={index}
            d={part.d}
            {...(part.transform === undefined ? {} : { transform: part.transform })}
            {...(part.line === undefined
              ? { fill: color }
              : { fill: 'none', stroke: color, strokeWidth: part.line })}
          />
        );
      })}
    </G>
  );
}

/** The slanted edge of the colour risen to `fraction` of the card, and the area under it. */
function risen(fraction: number) {
  const { empty, height, slant, left, right, bottom } = badgeDrawn.progress;
  const middle = empty - height * fraction;
  const edge = `M${String(left)} ${String(middle + slant)}L${String(right)} ${String(middle - slant)}`;
  return { edge, area: `${edge}V${String(bottom)}H${String(left)}Z` };
}

/**
 * A Badge as a small card (`Usheet`): one drawing in its family's `outline`
 * over a hard shadow, the vector `size` wide with the shadow. Earned (test ID
 * `${testID}-drawing`): in its colours, an ink card with a rim. Not yet: a dotted card with the
 * drawing in one tone; in progress its colours rise from the bottom under a
 * slanted line (`${testID}-progress`), locked they show in a slanted gleam
 * alone, in a dashed outline (`${testID}-locked`).
 */
export function DrawnBadge({
  outline,
  drawing,
  state,
  size,
  onPanel,
  testID,
}: {
  outline: string;
  drawing: BadgeDrawing;
  state: BadgeMarkState;
  size: number;
  onPanel: boolean;
  testID: string | undefined;
}) {
  const { colorScheme } = useTokens();
  const look = lookOf(
    onPanel || colorScheme === 'dark',
    useSchemeColors('light'),
    useSchemeColors('dark'),
    drawing.face,
  );
  const id = useId();
  const named = (name: string) => (testID === undefined ? {} : { testID: `${testID}-${name}` });
  const { box, rim, unearned, dots, gleam } = badgeDrawn;
  const side = box.side + box.bleed;
  const drawnSide = (size * side) / box.side;
  const shape = `${id}-shape`;
  const shown = `${id}-shown`;
  const colours = (
    <>
      <Path d={outline} fill={look.paint[drawing.face]} />
      {state.kind === 'earned' && drawing.rays === true && (
        <G clipPath={`url(#${shape})`}>
          <Path d={badgeRays} fill={look.rays} />
        </G>
      )}
      {state.kind === 'earned' && drawing.face === 'ink' && (
        <Path
          d={outline}
          fill="none"
          stroke={look.paint.accent}
          strokeWidth={rim.line}
          strokeLinejoin="round"
          transform={rim.transform}
        />
      )}
      <Parts drawing={drawing} paint={look.paint} />
    </>
  );
  const rise = risen(state.kind === 'progress' ? state.fraction : 0);
  const offset = `translate(${String(badgeDrawn.shadow)} ${String(badgeDrawn.shadow)})`;
  return (
    <View style={styles.drawing} pointerEvents="none">
      <Svg width={drawnSide} height={drawnSide} viewBox={[box.left, box.top, side, side].join(' ')}>
        <Defs>
          <ClipPath id={shape}>
            <Path d={outline} />
          </ClipPath>
          <ClipPath id={shown}>
            <Path d={state.kind === 'progress' ? rise.area : gleam} />
          </ClipPath>
        </Defs>
        {state.kind === 'earned' ? (
          <G>
            <Path
              {...named('drawing')}
              d={outline}
              fill={look.shadow}
              stroke={look.shadow}
              strokeWidth={badgeDrawn.outline}
              strokeLinejoin="round"
              transform={offset}
            />
            {drawing.rays === true && (
              <Path
                d={outline}
                fill="none"
                stroke={look.shadowLine}
                strokeWidth={badgeDrawn.outline}
                strokeLinejoin="round"
                transform={offset}
              />
            )}
            {colours}
            <Path
              d={outline}
              fill="none"
              stroke={look.edge}
              strokeWidth={badgeDrawn.outline}
              strokeLinejoin="round"
            />
          </G>
        ) : (
          <G>
            <Path {...named(state.kind)} d={outline} fill={look.ground} />
            <G clipPath={`url(#${shape})`}>
              <Path
                d={badgeDots}
                fill="none"
                stroke={look.edge}
                strokeOpacity={dots.opacity}
                strokeWidth={dots.line}
                strokeLinecap="round"
                strokeDasharray={[...dots.dash]}
              />
            </G>
            <Parts drawing={drawing} paint={look.figure} />
            <G clipPath={`url(#${shape})`}>
              <G clipPath={`url(#${shown})`}>{colours}</G>
              {state.kind === 'progress' && (
                <Path d={rise.edge} fill="none" stroke={look.edge} strokeWidth={unearned.line} />
              )}
            </G>
            <Path
              d={outline}
              fill="none"
              stroke={look.edge}
              strokeWidth={unearned.line}
              strokeLinejoin="round"
              {...(state.kind === 'locked' ? { strokeDasharray: [...unearned.dash] } : {})}
            />
          </G>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  drawing: { position: 'absolute', left: 0, top: 0 },
});
