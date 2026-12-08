import { useId, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/** The gradients of the design «Шовк», each from its light end to its deep end. */
export const GRADIENTS = {
  spectrum: ['#FF8A65', '#B061FF', '#4FA8FF'],
  violet: ['#C084FC', '#6A45E8'],
  peach: ['#FFB199', '#FF5DA2'],
  sky: ['#7DD3FC', '#3B82F6'],
  sun: ['#FDE68A', '#FF8A65'],
  mint: ['#6EE7B7', '#14B8A6'],
  rose: ['#FDA4AF', '#E11D48'],
  gray: ['#E4DEEF', '#CFC7E0'],
  dawn: ['#FFD0B5', '#FFFFFF'],
  ice: ['#C9F7FF', '#FFFFFF'],
} as const satisfies Record<string, readonly string[]>;
export type Gradient = keyof typeof GRADIENTS;

/** A CSS gradient of the design's colours, for legends, swatches and bars drawn in HTML. */
export const cssGradient = (gradient: Gradient, degrees = 90) =>
  `linear-gradient(${String(degrees)}deg,${GRADIENTS[gradient].join(',')})`;

/** Recharts reads no CSS variables in its own props: the motion follows the OS setting. */
const animate = () =>
  typeof window.matchMedia !== 'function' ||
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function LinearStops({
  id,
  gradient,
  vertical,
}: {
  id: string;
  gradient: Gradient;
  vertical?: boolean;
}) {
  const colors = GRADIENTS[gradient];
  return (
    <linearGradient id={id} x1="0" y1="0" x2={vertical ? '0' : '1'} y2={vertical ? '1' : '0'}>
      {colors.map((color, index) => (
        <stop
          key={color}
          offset={`${String((index / (colors.length - 1)) * 100)}%`}
          stopColor={color}
        />
      ))}
    </linearGradient>
  );
}

/** One line of an area chart: its key in the rows, its gradient and whether it is dashed. */
export interface AreaSeries {
  readonly key: string;
  readonly name: string;
  readonly gradient: Gradient;
  readonly dashed?: boolean;
  readonly fill?: boolean;
}

/** The box of the design's dark tooltip. */
function TooltipBox({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[14px] bg-[#1b1630] px-3 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-[0_10px_24px_#1b163040]">
      {children}
    </div>
  );
}

/**
 * The design's dark tooltip on a bar drawn in HTML: it shows above the bar
 * while the pointer is on it or it has focus, and Escape hides it.
 */
export function ChartTip({
  head,
  lines,
  className = '',
  children,
}: {
  /** The muted first line, e.g. the bar's name. */
  readonly head?: string | undefined;
  readonly lines: readonly string[];
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const show = () => {
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
  };
  return (
    <span
      tabIndex={0}
      {...(open ? { 'aria-describedby': id } : {})}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === 'Escape') hide();
      }}
      className={`relative block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${className}`}
    >
      {children}
      {open ? (
        <span
          id={id}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2"
        >
          <TooltipBox>
            {head === undefined ? null : <span className="text-white/70">{head}</span>}
            {lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </TooltipBox>
        </span>
      ) : null}
    </span>
  );
}

/** What Recharts hands a tooltip: the hovered label and each series at it. */
interface TooltipProps {
  readonly active?: boolean;
  readonly label?: string | number;
  readonly payload?: readonly {
    name?: string | number;
    value?: unknown;
    dataKey?: unknown;
    payload?: unknown;
  }[];
}

/** A number the Ukrainian way, a fraction to a tenth with a comma: «5,7». */
export const numberText = (value: number) =>
  new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(value);

/** The dark tooltip of the design: the day, then each series by its name. */
function DarkTooltip({
  active,
  label,
  payload,
  format,
}: TooltipProps & {
  format?: (label: string, values: Readonly<Record<string, number>>) => ReactNode;
}) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  const values = Object.fromEntries(
    payload.map((item) => [String(item.dataKey), Number(item.value)]),
  );
  if (format !== undefined) return <TooltipBox>{format(String(label), values)}</TooltipBox>;
  return (
    <TooltipBox>
      <span className="text-white/70">{String(label)}</span>
      {payload.map((item) => (
        <span key={String(item.dataKey)}>
          {payload.length > 1 ? `${String(item.name ?? item.dataKey)}: ` : ''}
          {numberText(Number(item.value))}
        </span>
      ))}
    </TooltipBox>
  );
}

/** The row Recharts hovers, read back as the chart's own row. */
const hoveredRow = (payload: TooltipProps['payload']): unknown => payload?.[0]?.payload;

/** A column's tooltip: its label and its value as the chart writes it. */
function ColumnTooltip({ active, payload }: TooltipProps) {
  const row = hoveredRow(payload);
  if (active !== true || typeof row !== 'object' || row === null) return null;
  const label = 'label' in row ? row.label : '';
  const shown = 'shown' in row ? row.shown : '';
  return (
    <TooltipBox>
      <span className="text-white/70">{String(label)}</span>
      <span>{typeof shown === 'number' ? numberText(shown) : String(shown)}</span>
    </TooltipBox>
  );
}

/** A slice's tooltip: its name and its value. */
function SliceTooltip({ active, payload }: TooltipProps) {
  const item = payload?.[0];
  if (active !== true || item === undefined) return null;
  return (
    <TooltipBox>
      <span className="text-white/70">{String(item.name)}</span>
      <span>{numberText(Number(item.value))}</span>
    </TooltipBox>
  );
}

/** Smooth gradient lines over soft fills, with a dashed grid and the days below. */
export function SilkArea({
  rows,
  series,
  labelKey = 'label',
  height = 250,
  axis = true,
  tooltip,
}: {
  readonly rows: readonly Record<string, string | number>[];
  readonly series: readonly AreaSeries[];
  readonly labelKey?: string;
  readonly height?: number;
  /** Whether the days show below; a sparkline goes without them. */
  readonly axis?: boolean;
  readonly tooltip?: (label: string, values: Readonly<Record<string, number>>) => ReactNode;
}) {
  const id = useId();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={[...rows]} margin={{ top: 8, right: 18, bottom: 0, left: 18 }}>
          <defs>
            {series.map((line, index) => (
              <g key={line.key}>
                <LinearStops id={`${id}s${String(index)}`} gradient={line.gradient} />
                <linearGradient id={`${id}f${String(index)}`} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={
                      GRADIENTS[line.gradient][Math.floor(GRADIENTS[line.gradient].length / 2)]
                    }
                    stopOpacity={0.3}
                  />
                  <stop offset="100%" stopColor={GRADIENTS[line.gradient][0]} stopOpacity={0} />
                </linearGradient>
              </g>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--grid-line)" strokeDasharray="4 6" />
          <XAxis
            dataKey={labelKey}
            hide={!axis}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--subtle)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis hide domain={[0, (max: number) => Math.max(1, max * 1.15)]} />
          <Tooltip
            cursor={{ stroke: 'var(--subtle)', strokeDasharray: '3 4' }}
            content={<DarkTooltip {...(tooltip === undefined ? {} : { format: tooltip })} />}
          />
          {series.map((line, index) => (
            <Area
              key={line.key}
              type="monotone"
              dataKey={line.key}
              name={line.name}
              stroke={`url(#${id}s${String(index)})`}
              strokeWidth={line.dashed ? 2 : 3}
              strokeLinecap="round"
              {...(line.dashed ? { strokeDasharray: '5 6' } : {})}
              fill={line.fill === false ? 'transparent' : `url(#${id}f${String(index)})`}
              activeDot={{ r: 4, strokeWidth: 0 }}
              isAnimationActive={animate()}
              animationDuration={1300}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** The health gauge: an arc of 240° filled to `percent`, with ticks around it. */
export function Gauge({
  percent,
  size = 260,
}: {
  readonly percent: number;
  readonly size?: number;
}) {
  const id = useId();
  const ticks = Array.from({ length: 25 }, (_, index) => -120 + index * 10);
  return (
    <div
      aria-hidden
      className="relative overflow-hidden"
      style={{ width: size, height: size * 0.74 }}
    >
      <svg className="absolute inset-x-0 top-0" viewBox="0 0 100 100" width={size} height={size}>
        {ticks.map((angle) => (
          <line
            key={angle}
            x1="50"
            y1="1"
            x2="50"
            y2={angle % 30 === 0 ? 4.5 : 3.5}
            stroke="rgb(255 255 255 / 0.4)"
            strokeWidth="0.5"
            transform={`rotate(${String(angle)} 50 50)`}
          />
        ))}
      </svg>
      <RadialBarChart
        width={size}
        height={size}
        data={[{ value: Math.max(0, Math.min(100, percent)) }]}
        startAngle={210}
        endAngle={-30}
        innerRadius="72%"
        outerRadius="88%"
        margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <defs>
          <LinearStops id={`${id}g`} gradient="sun" />
        </defs>
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
        <RadialBar
          dataKey="value"
          cornerRadius={20}
          fill={`url(#${id}g)`}
          background={{ fill: 'rgb(255 255 255 / 0.16)' }}
          isAnimationActive={animate()}
          animationDuration={1300}
        />
      </RadialBarChart>
    </div>
  );
}

/** A small ring filled to `percent` in a gradient, over a faint track. */
export function Ring({
  percent,
  gradient = 'violet',
  size = 64,
  track = 'var(--grid-line)',
}: {
  readonly percent: number;
  readonly gradient?: Gradient;
  readonly size?: number;
  /** The colour under the ring; a deep card wants a faint white. */
  readonly track?: string;
}) {
  const id = useId();
  return (
    <div aria-hidden style={{ width: size, height: size }} className="flex-none">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart
          data={[{ value: Math.max(0, Math.min(100, percent)) }]}
          startAngle={90}
          endAngle={-270}
          innerRadius="78%"
          outerRadius="100%"
        >
          <defs>
            <LinearStops id={`${id}r`} gradient={gradient} vertical />
          </defs>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar
            dataKey="value"
            cornerRadius={10}
            fill={`url(#${id}r)`}
            background={{ fill: track }}
            isAnimationActive={animate()}
            animationDuration={1300}
          />
        </RadialBarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A column of a column chart; `accent` draws it in another gradient, `hatched` as still running. */
export interface Column {
  readonly label: string;
  readonly value: number;
  readonly display?: string;
  readonly accent?: Gradient;
  readonly hatched?: boolean;
}

/** Above this many columns the values above them would overlap: the tooltip alone tells them. */
const MOST_LABELLED_COLUMNS = 14;

/** Rounded gradient columns with their values above, the design's bar chart. */
export function Columns({
  columns,
  gradient = 'violet',
  height = 150,
  values = true,
  labels = false,
}: {
  readonly columns: readonly Column[];
  readonly gradient?: Gradient;
  readonly height?: number;
  readonly values?: boolean;
  readonly labels?: boolean;
}) {
  const id = useId();
  const labelled = values && columns.length <= MOST_LABELLED_COLUMNS;
  const accents = [...new Set(columns.flatMap((column) => (column.accent ? [column.accent] : [])))];
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={columns.map((column) => ({
            ...column,
            shown: column.display ?? column.value,
            fill: column.hatched
              ? `url(#${id}h)`
              : column.accent
                ? `url(#${id}${column.accent})`
                : `url(#${id}c)`,
          }))}
          margin={{ top: labelled ? 18 : 0, right: 0, bottom: 0, left: 0 }}
          barCategoryGap="14%"
        >
          <defs>
            <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GRADIENTS[gradient][0]} />
              <stop offset="100%" stopColor={GRADIENTS[gradient][0]} stopOpacity={0.35} />
            </linearGradient>
            {accents.map((accent) => (
              <LinearStops key={accent} id={`${id}${accent}`} gradient={accent} vertical />
            ))}
            <pattern
              id={`${id}h`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill="#FDE68A" />
              <rect width="4" height="8" fill="#FBBF24" />
            </pattern>
          </defs>
          <XAxis
            dataKey="label"
            hide={!labels}
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={{ fill: 'var(--subtle)', fontSize: 10 }}
          />
          <YAxis hide domain={[0, 'dataMax']} />
          <Tooltip cursor={{ fill: 'var(--grid-line)', radius: 10 }} content={<ColumnTooltip />} />
          <Bar
            dataKey="value"
            radius={[10, 10, 4, 4]}
            maxBarSize={64}
            minPointSize={4}
            isAnimationActive={animate()}
            animationDuration={900}
          >
            {labelled ? (
              <LabelList
                dataKey="shown"
                position="top"
                style={{ fill: 'var(--subtle)', fontSize: 10, fontFamily: 'var(--font-mono)' }}
              />
            ) : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A slice of a donut. */
export interface Slice {
  readonly name: string;
  readonly value: number;
  readonly color: string;
}

/** A donut of slices around its centre text. */
export function Donut({
  slices,
  size = 160,
  children,
}: {
  readonly slices: readonly Slice[];
  readonly size?: number;
  readonly children?: ReactNode;
}) {
  return (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices.map((slice) => ({ ...slice, fill: slice.color }))}
            dataKey="value"
            nameKey="name"
            innerRadius="72%"
            outerRadius="100%"
            paddingAngle={2}
            cornerRadius={6}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            isAnimationActive={animate()}
            animationDuration={1100}
          ></Pie>
          <Tooltip content={<SliceTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      {children === undefined ? null : (
        <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
      )}
    </div>
  );
}

/** A thin bar filled to `percent` in a gradient, the design's meter; its tooltip tells the share. */
export function Meter({
  percent,
  gradient = 'violet',
  label,
  className = '',
}: {
  readonly percent: number;
  readonly gradient?: Gradient;
  /** What the bar measures, the tooltip's first line. */
  readonly label?: string;
  readonly className?: string;
}) {
  const shown = Math.max(0, Math.min(100, percent));
  return (
    <ChartTip head={label} lines={[`${numberText(Math.round(percent))} %`]}>
      <span
        aria-hidden
        className={`block h-2 overflow-hidden rounded-full bg-grid-line ${className}`}
      >
        <span
          className="usage-fill block h-full rounded-full"
          style={{ width: `${String(shown)}%`, background: cssGradient(gradient) }}
        />
      </span>
    </ChartTip>
  );
}

/** A bar of `of` segments, the first `on` lit in a gradient: the design's segmented meter. */
export function Segments({
  on,
  of,
  gradient = 'violet',
  label,
}: {
  readonly on: number;
  readonly of: number;
  readonly gradient?: Gradient;
  /** What the segments count, the tooltip's first line. */
  readonly label?: string;
}) {
  return (
    <ChartTip
      head={label}
      lines={[`${numberText(on)} з ${numberText(of)}`]}
      className="rounded-[3px]"
    >
      <span aria-hidden className="flex h-2 gap-[3px]">
        {Array.from({ length: of }, (_, index) => (
          <span
            key={index}
            className="flex-1 rounded-[3px]"
            style={{ background: index < on ? cssGradient(gradient) : 'var(--grid-line)' }}
          />
        ))}
      </span>
    </ChartTip>
  );
}

export interface StackPart {
  readonly label: string;
  readonly value: number;
  readonly gradient: Gradient;
}

/** One bar split into parts by their values, the design's stack; its tooltip tells each part. */
export function Stack({
  parts,
  label,
}: {
  readonly parts: readonly StackPart[];
  /** What the stack splits, the tooltip's first line. */
  readonly label?: string;
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <ChartTip head={label} lines={parts.map((part) => `${part.label}: ${numberText(part.value)}`)}>
      <span aria-hidden className="flex h-3 gap-[3px] overflow-hidden rounded-full bg-grid-line">
        {total > 0 &&
          parts
            .filter((part) => part.value > 0)
            .map((part) => (
              <span
                key={part.label}
                className="h-full rounded-full"
                style={{
                  width: `${String((part.value / total) * 100)}%`,
                  background: cssGradient(part.gradient),
                }}
              />
            ))}
      </span>
    </ChartTip>
  );
}

/** A half ring filled to `percent` in a gradient, the value written in its middle. */
export function HalfGauge({
  percent,
  gradient,
  children,
}: {
  readonly percent: number;
  readonly gradient: Gradient;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="relative mx-auto h-[86px] w-[156px] overflow-hidden">
      <div aria-hidden className="absolute inset-x-0 top-0 h-[156px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            data={[{ value: Math.max(0, Math.min(100, percent)) }]}
            startAngle={180}
            endAngle={0}
            innerRadius="80%"
            outerRadius="100%"
            margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          >
            <defs>
              <LinearStops id={`${id}h`} gradient={gradient} />
            </defs>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar
              dataKey="value"
              cornerRadius={10}
              fill={`url(#${id}h)`}
              background={{ fill: 'var(--grid-line)' }}
              isAnimationActive={animate()}
              animationDuration={1300}
            />
          </RadialBarChart>
        </ResponsiveContainer>
      </div>
      <span className="absolute inset-x-0 bottom-0 text-center font-display text-[26px] leading-none font-bold">
        {children}
      </span>
    </div>
  );
}
