'use no memo';
// Reanimated code: the React Compiler skips this module.

import { StyleSheet } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';

import { goalReachedCard as card } from '../tokens';
import { useShardEntrance, type ShardFlight } from './use-goal-reached-entrance';

const { enter } = card;

/** The shards the entrance throws out from the card's middle, in `color`. */
export function GoalReachedCardShards({
  clock,
  color,
}: {
  clock: SharedValue<number>;
  color: string;
}) {
  return enter.shards.flights.map((flight, index) => (
    <Shard key={index} index={index} flight={flight} clock={clock} color={color} />
  ));
}

/** A shard thrown out from the card's middle, one after the one before, that fades away (`fgShard`). */
function Shard({
  index,
  flight,
  clock,
  color,
}: {
  index: number;
  flight: ShardFlight;
  clock: SharedValue<number>;
  color: string;
}) {
  const { origin, shape } = enter.shards;
  const style = useShardEntrance(clock, index, flight);
  return (
    <Animated.View
      testID={`goal-reached-shard-${String(index)}`}
      pointerEvents="none"
      style={[
        styles.shard,
        { left: `${String(origin.x * 100)}%`, top: `${String(origin.y * 100)}%` },
        style,
      ]}
    >
      <Svg width={flight.width} height={flight.height} accessible={false}>
        <Polygon
          points={shape
            .map(([x, y]) => `${String(x * flight.width)},${String(y * flight.height)}`)
            .join(' ')}
          fill={color}
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shard: { position: 'absolute' },
});
