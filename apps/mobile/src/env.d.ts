/** The public environment variables the app reads; Expo writes their values into the bundle it builds. */
declare namespace NodeJS {
  interface ProcessEnv {
    /** The backend's address, such as `http://localhost:8787` (spec #333). */
    readonly EXPO_PUBLIC_SLOVO_API_URL?: string;
    /** The app's OAuth client id for iOS at Google; without it «Увійти через Google» stays hidden (ADR 0047). */
    readonly EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?: string;
    /** The app's OAuth web client id at Google, which Android asks for tokens with; without it «Увійти через Google» stays hidden on Android (ADR 0047). */
    readonly EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?: string;
    /** The DSN of the app's project at Sentry; unset, the app reports no crashes. */
    readonly EXPO_PUBLIC_SENTRY_DSN?: string;
    /** The project API key of the app's PostHog project in the EU; unset, the app sends no Analytics (ADR 0068). */
    readonly EXPO_PUBLIC_POSTHOG_KEY?: string;
  }
}
