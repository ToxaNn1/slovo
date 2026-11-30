import type { Rarity } from '@slovo/contracts';

import { Segments, type Gradient } from '../charts';
import { type FormValue, type KindEditor } from './kinds';

/** A Word's Recordings: live of every voice. */
export interface Voiced {
  readonly live: number;
  readonly of: number;
}

const isRarity = (value: number): value is Rarity =>
  Number.isInteger(value) && value >= 1 && value <= 5;

interface Tile {
  readonly label: string;
  readonly on: number;
  readonly of: number;
  readonly gradient: Gradient;
  readonly line: string;
}

/**
 * The open record at a glance, above its fields: its rarity, its Recordings
 * and the length of its short definition, each as a segmented meter. A kind
 * without the field has no tile; the tiles follow the form as it is edited.
 */
export function RecordMeters({
  editor,
  values,
  voiced,
}: {
  readonly editor: KindEditor;
  readonly values: Readonly<Record<string, FormValue>>;
  readonly voiced?: Voiced | undefined;
}) {
  let rarityTile: Tile | undefined;
  let shortTile: Tile | undefined;
  for (const { name, label, control } of editor.fields) {
    const value = values[name];
    if (control.type === 'rarity') {
      const rarity = typeof value === 'number' ? value : 0;
      rarityTile = {
        label,
        on: rarity,
        of: 5,
        gradient: 'spectrum',
        line: isRarity(rarity) ? control.lines[rarity] : 'не задано',
      };
    }
    if (name === 'shortDefinition' && control.type === 'long-text' && control.limit !== undefined) {
      const length = typeof value === 'string' ? value.length : 0;
      shortTile = {
        label,
        on: Math.min(10, Math.round((length / control.limit) * 10)),
        of: 10,
        gradient: 'sun',
        line: `${String(length)} / ${String(control.limit)} знаків`,
      };
    }
  }
  const voicedTile: Tile | undefined = voiced && {
    label: 'Озвучка',
    on: voiced.live,
    of: voiced.of,
    gradient: voiced.live === voiced.of ? 'mint' : 'peach',
    line: `${String(voiced.live)} з ${String(voiced.of)} голосів`,
  };
  // The design's order: rarity, Recordings, then the short definition.
  const tiles = [rarityTile, voicedTile, shortTile].filter((tile) => tile !== undefined);
  if (tiles.length === 0) return null;
  return (
    // A glance at what the fields below hold: screen readers read the fields themselves.
    <div aria-hidden className="grid grid-cols-3 gap-2.5">
      {tiles.map((tile) => (
        <div key={tile.label} className="flex flex-col gap-1.5 rounded-[18px] bg-row p-3">
          <span className="text-[11px] font-medium text-subtle">{tile.label}</span>
          <Segments on={tile.on} of={tile.of} gradient={tile.gradient} />
          <span className="text-[11px] font-medium">{tile.line}</span>
        </div>
      ))}
    </div>
  );
}
