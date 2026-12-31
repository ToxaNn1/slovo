import type { ColorTokens } from '@slovo/contracts';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { coreTokens, onPhotoColors, type ColorScheme, type DesignTokens } from '../tokens';

/** The design tokens in effect for the colour scheme the app is drawn in. */
export interface Tokens {
  readonly colorScheme: ColorScheme;
  readonly colors: ColorTokens;
  readonly fontFamilies: DesignTokens['fontFamilies'];
  readonly radii: DesignTokens['radii'];
}

function tokensFor(tokens: DesignTokens, colorScheme: ColorScheme): Tokens {
  return {
    colorScheme,
    colors: tokens.colors[colorScheme],
    fontFamilies: tokens.fontFamilies,
    radii: tokens.radii,
  };
}

const TokensContext = createContext<Tokens>(tokensFor(coreTokens, 'light'));

/** Both colour schemes, so a part of the screen can be drawn in the other one. */
const DesignTokensContext = createContext<DesignTokens>(coreTokens);

/** The app's own tokens and Theme under a part drawn as it stands over a Feed Background; undefined anywhere else. */
const OffPhotoContext = createContext<
  { readonly tokens: DesignTokens; readonly colorScheme: ColorScheme } | undefined
>(undefined);

/** Gives every component below the tokens for the colour scheme in effect. */
export function TokensProvider({
  tokens,
  colorScheme,
  children,
}: {
  tokens: DesignTokens;
  colorScheme: ColorScheme;
  children: ReactNode;
}) {
  const value = useMemo(() => tokensFor(tokens, colorScheme), [tokens, colorScheme]);
  return (
    <DesignTokensContext value={tokens}>
      <TokensContext value={value}>{children}</TokensContext>
    </DesignTokensContext>
  );
}

/**
 * Draws everything below in the other colour scheme's tokens, Decor included,
 * as the design's inverted surfaces have it: a card on the ink fill, a toast.
 */
export function InvertedTokens({ children }: { children: ReactNode }) {
  const tokens = useContext(DesignTokensContext);
  const { colorScheme } = useTokens();
  return (
    <TokensProvider tokens={tokens} colorScheme={colorScheme === 'light' ? 'dark' : 'light'}>
      {children}
    </TokensProvider>
  );
}

/**
 * Draws everything below in one colour scheme's tokens, whichever is in
 * effect, as the design's fixed surfaces have it: the cream panel on the red
 * card of the Word of the Day.
 */
export function SchemeTokens({
  colorScheme,
  children,
}: {
  colorScheme: ColorScheme;
  children: ReactNode;
}) {
  const tokens = useContext(DesignTokensContext);
  return (
    <TokensProvider tokens={tokens} colorScheme={colorScheme}>
      {children}
    </TokensProvider>
  );
}

/**
 * Draws everything below as it stands over a Feed Background as bright as
 * `brightest`: in the dark look of the Colour Set in both Themes, its texts
 * readable over that photo. With undefined it draws it as it is. The same tree
 * either way, so a change remounts nothing.
 */
export function PhotoTokens({
  brightest,
  children,
}: {
  brightest: number | undefined;
  children: ReactNode;
}) {
  const tokens = useContext(DesignTokensContext);
  const { colorScheme } = useTokens();
  const drawn = useMemo(
    () =>
      brightest === undefined
        ? tokens
        : {
            ...tokens,
            colors: { ...tokens.colors, dark: onPhotoColors(tokens.colors.dark, brightest) },
          },
    [brightest, tokens],
  );
  const own = useMemo(
    () => (brightest === undefined ? undefined : { tokens, colorScheme }),
    [brightest, tokens, colorScheme],
  );
  return (
    <OffPhotoContext value={own}>
      <TokensProvider tokens={drawn} colorScheme={brightest === undefined ? colorScheme : 'dark'}>
        {children}
      </TokensProvider>
    </OffPhotoContext>
  );
}

/**
 * Gives what a screen draws outside itself, such as on the `OverScreen` layer,
 * the tokens of the place it comes from.
 */
export function useTokensHere(): (children: ReactNode) => ReactNode {
  const tokens = useContext(DesignTokensContext);
  const { colorScheme } = useTokens();
  return useCallback(
    (children: ReactNode) => (
      <TokensProvider tokens={tokens} colorScheme={colorScheme}>
        {children}
      </TokensProvider>
    ),
    [tokens, colorScheme],
  );
}

/** The app's own tokens and Theme, not the dark look of what stands on a Feed Background. */
function useOffPhoto(): { readonly tokens: DesignTokens; readonly colorScheme: ColorScheme } {
  const tokens = useContext(DesignTokensContext);
  const { colorScheme } = useTokens();
  return useContext(OffPhotoContext) ?? { tokens, colorScheme };
}

/** The ground of a picture `BrandFonts` draws, for the frame that holds it. */
export function usePictureGround(): string {
  const { tokens, colorScheme } = useOffPhoto();
  return tokens.colors[colorScheme].background;
}

/**
 * Draws everything below in the Edition's own families, whichever Word Font
 * the reader chose: what carries the brand (the splash, the Share Cards and
 * wallpapers). A picture opened from a Feed over a Feed Background keeps the
 * app's own Theme, not the dark look of what stands on the photo. What
 * pictures the widget takes `WidgetLook`.
 */
export function BrandFonts({ children }: { children: ReactNode }) {
  const { tokens, colorScheme } = useOffPhoto();
  const brand = useMemo(() => ({ ...tokens, fontFamilies: tokens.brandFontFamilies }), [tokens]);
  return (
    <TokensProvider tokens={brand} colorScheme={colorScheme}>
      {children}
    </TokensProvider>
  );
}

/**
 * Draws everything below as the widget looks: in the Edition's own families
 * and colours, which it keeps in every Word Font and Colour Set (ADR 0240, 0246).
 */
export function WidgetLook({ children }: { children: ReactNode }) {
  const tokens = useContext(DesignTokensContext);
  const { colorScheme } = useTokens();
  const brand = useMemo(
    () => ({ ...tokens, colors: tokens.brandColors, fontFamilies: tokens.brandFontFamilies }),
    [tokens],
  );
  return (
    <TokensProvider tokens={brand} colorScheme={colorScheme}>
      {children}
    </TokensProvider>
  );
}

/**
 * The colours of one colour scheme, whichever is in effect, for what the
 * design draws alike in both Themes, such as the Game's answer fills.
 */
export function useSchemeColors(colorScheme: ColorScheme): ColorTokens {
  return useContext(DesignTokensContext).colors[colorScheme];
}

/**
 * The deep accent and the cream text and marks that read on it at 4.5:1 or
 * more in every Colour Set, the same in both Themes: on the bright accent the
 * owner could not read a text (28.12). The dark look's own edge is too light
 * for the cream in Вохра, so both come from the light look.
 */
export function useDeepAccent(): { readonly ground: string; readonly text: string } {
  const { accentEdge, background } = useSchemeColors('light');
  return { ground: accentEdge, text: background };
}

/** The design tokens in effect; the Core's light tokens outside a provider. */
export function useTokens(): Tokens {
  return useContext(TokensContext);
}
