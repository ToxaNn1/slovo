import { RARITIES } from '@slovo/contracts';

import { Button } from '../ui/button';
import { Input, Textarea } from '../ui/input';
import { EntryPicker } from './entry-picker';
import {
  type CategoryOptions,
  type EditorField,
  type FieldControl,
  type FormObject,
  type FormValue,
  formValueOf,
  isList,
  isObject,
  isVowel,
  subcategoryOptionsOf,
  withFieldValue,
} from './kinds';

/** The size of every field of a Record; `.silk-field` draws the rest. */
const FIELD_SIZE = 'min-h-11 py-2.5 text-[15px]';
const PILL =
  'rounded-full bg-sunk px-3.5 py-[7px] text-[13px] font-medium aria-pressed:bg-[linear-gradient(135deg,#b061ff,#6a45e8)] aria-pressed:font-semibold aria-pressed:text-white';
const SMALL_BUTTON =
  'self-start rounded-lg px-2 py-1 text-sm text-muted-foreground hover:text-foreground';

/** A control whose value is one text or choice, labelled by a `<label>` beside it. */
const isLeaf = (control: FieldControl) =>
  control.type === 'text' ||
  control.type === 'publish-date' ||
  control.type === 'long-text' ||
  control.type === 'number' ||
  control.type === 'choice' ||
  control.type === 'category' ||
  control.type === 'subcategory' ||
  control.type === 'pictogram';

interface ControlProps {
  readonly id: string;
  readonly label: string;
  readonly control: FieldControl;
  readonly value: FormValue;
  /** The values of the fields beside this one, which a Stress control reads its text from and a Subcategory its Category. */
  readonly siblings: FormObject;
  readonly categories: CategoryOptions;
  /** The Edition's lowercase vowels: the letters a Stress control offers. */
  readonly vowels: readonly string[];
  /** The Edition whose records an Entry picker lists. */
  readonly editionId: string;
  readonly onChange: (value: FormValue) => void;
  /** Whether the value is shown and kept, not edited: a publish date once its collection appeared. */
  readonly fixed?: boolean;
}

/**
 * One field of a record with its label: a text, number or choice under a
 * `<label>`, every other control as a labelled group. The error, if any, is
 * the field's own.
 */
export function FieldRow({
  error,
  ...props
}: ControlProps & { readonly error?: string | undefined }) {
  const { id, label, control, fixed = false } = props;
  const describedBy = error === undefined ? undefined : `${id}-error`;
  const message =
    error === undefined ? null : (
      <p id={describedBy} className="text-destructive">
        {error}
      </p>
    );
  if (control.type === 'toggle') {
    return (
      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <label htmlFor={id} className="flex items-center gap-2">
          <input
            id={id}
            type="checkbox"
            className="size-4"
            checked={props.value === true}
            aria-invalid={error !== undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              props.onChange(event.target.checked);
            }}
          />
          {label}
        </label>
        {message}
      </div>
    );
  }
  if (isLeaf(control)) {
    const hint =
      control.type === 'long-text' && control.limit !== undefined
        ? `${String(Array.from(typeof props.value === 'string' ? props.value : '').length)} / ${String(control.limit)} знаків`
        : control.type !== 'publish-date'
          ? undefined
          : fixed
            ? 'Добірка вже зʼявилася: дату не змінити'
            : 'Порожньо — одразу';
    const described = [hint === undefined ? undefined : `${id}-hint`, describedBy]
      .filter((part) => part !== undefined)
      .join(' ');
    return (
      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <label htmlFor={id}>{label}</label>
        <Leaf
          {...props}
          invalid={error !== undefined}
          describedBy={described === '' ? undefined : described}
        />
        {hint !== undefined && (
          <p id={`${id}-hint`} className="text-muted-foreground">
            {hint}
          </p>
        )}
        {message}
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-invalid={error !== undefined}
      aria-describedby={describedBy}
      className="flex flex-col gap-1.5 text-[13px] font-medium"
    >
      <span id={`${id}-label`}>{label}</span>
      <Composite {...props} />
      {message}
    </div>
  );
}

/** A text, number or choice control. */
function Leaf({
  id,
  control,
  value,
  siblings,
  categories,
  onChange,
  invalid,
  describedBy,
  ariaLabel,
  fixed = false,
}: ControlProps & {
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  /** The name of a control with no `<label>`, a row of a list. */
  readonly ariaLabel?: string;
}) {
  const text = typeof value === 'string' ? value : '';
  const common = {
    id,
    value: text,
    readOnly: fixed,
    'aria-label': ariaLabel,
    'aria-invalid': invalid,
    'aria-describedby': describedBy,
    className: FIELD_SIZE,
  };
  if (
    control.type === 'choice' ||
    control.type === 'category' ||
    control.type === 'subcategory' ||
    control.type === 'pictogram'
  ) {
    const options =
      control.type === 'choice'
        ? control.options
        : control.type === 'category'
          ? categories[control.of]
          : control.type === 'subcategory'
            ? subcategoryOptionsOf(categories, siblings[control.of])
            : [...categories.categories, ...categories.correctionCategories];
    const known = text === '' || options.some((option) => option.value === text);
    return (
      <select
        {...common}
        className={`silk-field ${FIELD_SIZE}`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">{control.type === 'pictogram' ? 'Типова піктограма Видання' : '—'}</option>
        {(known ? options : [...options, { value: text, label: text }]).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  if (control.type === 'long-text') {
    return (
      <Textarea
        {...common}
        className={`${FIELD_SIZE} min-h-20`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    );
  }
  return (
    <Input
      {...common}
      inputMode={control.type === 'number' ? 'numeric' : undefined}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

/** A Stress, chips, rarity, list or object control. */
function Composite(props: ControlProps) {
  const { id, label, control, value, siblings, categories, vowels, editionId, onChange } = props;
  switch (control.type) {
    case 'entries':
      return (
        <EntryPicker
          id={id}
          editionId={editionId}
          value={value}
          categories={categories}
          onChange={onChange}
        />
      );
    case 'stress': {
      const positions = isList(value) ? value : [];
      const text = siblings[control.of];
      const letters = Array.from(typeof text === 'string' ? text : '');
      if (letters.length === 0) {
        return <span className="text-muted-foreground">Спершу впишіть слово.</span>;
      }
      return (
        <div className="flex flex-wrap gap-1.5">
          {letters.map((letter, position) => {
            if (!isVowel(vowels, letter)) {
              return (
                <span
                  key={position}
                  className="grid h-11 w-10 place-items-center rounded-xl bg-row text-lg font-bold opacity-55"
                >
                  {letter}
                </span>
              );
            }
            const stressed = positions.includes(position);
            return (
              <Button
                variant="bare"
                key={position}
                type="button"
                aria-pressed={stressed}
                className="grid h-11 w-10 place-items-center rounded-xl border border-field-line bg-field text-lg font-bold hover:bg-row aria-pressed:border-transparent aria-pressed:bg-[linear-gradient(135deg,#b061ff,#6a45e8)] aria-pressed:text-white"
                onClick={() => {
                  onChange(
                    stressed
                      ? positions.filter((at) => at !== position)
                      : [...positions, position].sort((a, b) => Number(a) - Number(b)),
                  );
                }}
              >
                {letter}
              </Button>
            );
          })}
        </div>
      );
    }
    case 'chips': {
      const picked = isList(value) ? value : [];
      return (
        <div className="flex flex-wrap gap-1.5">
          {control.options.map((option) => {
            const on = picked.includes(option.value);
            return (
              <Button
                variant="bare"
                key={option.value}
                type="button"
                aria-pressed={on}
                className={PILL}
                onClick={() => {
                  onChange(
                    control.options
                      .map(({ value: each }) => each)
                      .filter((each) => (each === option.value ? !on : picked.includes(each))),
                  );
                }}
              >
                {option.label}
              </Button>
            );
          })}
        </div>
      );
    }
    case 'rarity':
      return (
        <div className="flex flex-wrap gap-1.5">
          {RARITIES.map((rarity) => (
            <Button
              variant="bare"
              key={rarity}
              type="button"
              aria-pressed={value === rarity}
              className={`${PILL} flex flex-col items-start rounded-lg`}
              onClick={() => {
                onChange(rarity);
              }}
            >
              <span className="font-semibold">{rarity}</span>{' '}
              <span className="text-xs">{control.lines[rarity]}</span>
            </Button>
          ))}
        </div>
      );
    case 'object':
      return (
        <SubFields
          id={id}
          editionId={editionId}
          fields={control.fields}
          value={isObject(value) ? value : {}}
          categories={categories}
          vowels={vowels}
          onChange={onChange}
        />
      );
    case 'list': {
      const items = isList(value) ? value : [];
      const item = control.item;
      const replaced = (index: number, next: FormValue) =>
        items.map((each, at) => (at === index ? next : each));
      return (
        <div className="flex flex-col gap-2">
          {items.map((each, index) => {
            const rowId = `${id}-${String(index)}`;
            const name = `${label} ${String(index + 1)}`;
            return (
              <div key={index} className="flex items-start gap-2">
                {isLeaf(item) ? (
                  <Leaf
                    id={rowId}
                    label={name}
                    ariaLabel={name}
                    control={item}
                    value={each}
                    siblings={{}}
                    categories={categories}
                    vowels={vowels}
                    editionId={editionId}
                    onChange={(next) => {
                      onChange(replaced(index, next));
                    }}
                  />
                ) : (
                  <div
                    role="group"
                    aria-label={name}
                    className="flex flex-1 flex-col gap-2 rounded-lg bg-sunk p-3"
                  >
                    {item.type === 'object' ? (
                      <SubFields
                        id={rowId}
                        editionId={editionId}
                        fields={item.fields}
                        value={isObject(each) ? each : {}}
                        categories={categories}
                        vowels={vowels}
                        onChange={(next) => {
                          onChange(replaced(index, next));
                        }}
                      />
                    ) : (
                      <Composite
                        {...props}
                        id={rowId}
                        label={name}
                        control={item}
                        value={each}
                        onChange={(next) => {
                          onChange(replaced(index, next));
                        }}
                      />
                    )}
                  </div>
                )}
                <Button
                  variant="bare"
                  type="button"
                  aria-label={`Прибрати ${String(index + 1)}`}
                  className={SMALL_BUTTON}
                  onClick={() => {
                    onChange(items.filter((_, at) => at !== index));
                  }}
                >
                  ×
                </Button>
              </div>
            );
          })}
          <Button
            variant="bare"
            type="button"
            className={SMALL_BUTTON}
            onClick={() => {
              onChange([...items, formValueOf(item, undefined)]);
            }}
          >
            + Додати
          </Button>
        </div>
      );
    }
    default:
      return null;
  }
}

/** The labelled sub-fields of an object. */
function SubFields({
  id,
  editionId,
  fields,
  value,
  categories,
  vowels,
  onChange,
}: {
  readonly id: string;
  readonly editionId: string;
  readonly fields: readonly EditorField[];
  readonly value: FormObject;
  readonly categories: CategoryOptions;
  readonly vowels: readonly string[];
  readonly onChange: (value: FormValue) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {fields.map((field) => (
        <FieldRow
          key={field.name}
          id={`${id}-${field.name}`}
          label={field.label}
          control={field.control}
          value={value[field.name]}
          siblings={value}
          categories={categories}
          vowels={vowels}
          editionId={editionId}
          onChange={(next) => {
            onChange(withFieldValue(fields, value, field.name, next, vowels));
          }}
        />
      ))}
    </div>
  );
}
