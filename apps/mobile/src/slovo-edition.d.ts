/**
 * The Editions the app bundles (ADR 0065). Metro writes this module from the
 * Edition folders (see metro.config.cjs); the app's Edition registry
 * validates what it reads.
 */
declare module 'slovo-editions' {
  /** The files of one bundled Edition, as Metro bundles them. */
  export interface BundledEditionFiles {
    readonly config: unknown;
    readonly strings: unknown;
    /** Undefined when the Edition supplies none: the Core's neutral tokens. */
    readonly tokens: unknown;
    /** Undefined when the Edition supplies none: the Core's neutral Decor. */
    readonly decor: unknown;
    /** The asset ids of the Interface sounds the Edition brings, by sound. */
    readonly sounds: Readonly<Partial<Record<'shout' | 'right' | 'wrong' | 'tap', number>>>;
    /** The asset ids of the Starter Media the Edition bundles, by Media Store path (ADR 0099). */
    readonly starterMedia: Readonly<Record<string, number>>;
    /** The ids of the Starter Words, whose media the Starter Media holds; the first Cycle opens with them. */
    readonly starterWords: readonly string[];
    /** The asset id of the compiled Language Pack. */
    readonly languagePack: number;
    /** The content version of that Language Pack, which the build reads from the pack itself. */
    readonly bundledContentVersion: number;
  }
  const bundled: {
    /** The Edition the build bundles as its default. */
    readonly defaultId: string;
    /** Every bundled Edition by its id. */
    readonly editions: Readonly<Record<string, BundledEditionFiles>>;
  };
  export default bundled;
}

/** The plural rules of every bundled Edition's language, added to the `Intl.PluralRules` polyfill. */
declare module 'slovo-editions/plural-rules';

/** The AppConfig of the one app (ADR 0065), from `app/app.json`. */
declare module 'slovo-app/config' {
  const config: unknown;
  export default config;
}

/** The native splash the AppConfig names. */
declare module 'slovo-app/splash' {
  const splash: unknown;
  export default splash;
}

/** The app icons the reader may choose: the default one's id and each icon's id with its preview picture. */
declare module 'slovo-app/icons' {
  const icons: {
    readonly default: string;
    readonly icons: readonly { readonly id: string; readonly preview: number | { uri: string } }[];
  };
  export default icons;
}

/** The asset id of every bundled Edition's font, by file name without the extension. */
declare module 'slovo-editions/fonts' {
  const fonts: Readonly<Record<string, number>>;
  export default fonts;
}

/** The asset id of every Word Font besides the default, by its family in `tokens.json`. */
declare module 'slovo-editions/word-fonts' {
  const wordFonts: Readonly<Record<string, number>>;
  export default wordFonts;
}

/** The asset ids of every Feed Background, by its id in `tokens.json`: the photo and its small preview. */
declare module 'slovo-editions/feed-backgrounds' {
  const feedBackgrounds: Readonly<
    Record<string, { readonly photo: number; readonly preview: number }>
  >;
  export default feedBackgrounds;
}

/** The asset id of every Feed Music, by its id in `tokens.json`. */
declare module 'slovo-editions/feed-music' {
  const feedMusic: Readonly<Record<string, number>>;
  export default feedMusic;
}
