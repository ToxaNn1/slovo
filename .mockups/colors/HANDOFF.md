# Handoff: colours, variant Г

The owner chose variant Г on 28.12.2026. Nothing is built in the app yet.

- Mock-up: `index.html`, sections «Г» and «Набори». Exact colours of all six sets: `variant-g.json`.
- File list and measured contrast: body of the commit `chore: DONE colors` on `claude/1228-colors`.

## The rule

- Action and first look (primary button, hero, kind plate): `fill` with `cream` text, edge `fillEdge`.
- State and information (chosen tile, «сьогодні», the «Перевір себе» card): `tint` with `onTint`. The chosen tile has a 2 pt ring: `fill` in light, `accentText` in dark. «Почати» on the card is `fill` with `cream`.
- The bright accent (`mark`, #FF3B2F in Кіновар) stays in the logo, lines and card shadows, never under text.
- The hero's «?» turns from cream to `fillEdge`, or it hides the cream text; its button is `cream` with `keyInk`.
- All text at 4.5:1 or more, in both Themes.

## Next steps

1. Heavy mode (token schema, ADR). Branch from `origin/staging/new-ideas`.
2. New roles in `edition-tokens.ts`, `tokens.json` and `base.ts`; change the contrast tests first.
3. Short ADR replacing the contrast point of ADR 0240.
4. Components from the file list, then every touched screen on the smallest and largest phone, both Themes.

## Open

- The owner has not said whether the native splash, the widgets and the site change too. Leave them until he does. A test ties the splash to `accent`, so keep `accent` as the bright red.
- The six rebuilt sets follow rule Г; he chose Г but gave no separate word on them.
