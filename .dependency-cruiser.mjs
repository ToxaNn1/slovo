// The package boundaries the ADRs set, checked by `pnpm deps` and in CI.
// Every `forbidden` rule names the ADR it comes from. The Core's own ESLint
// bans (React, Expo, Node) stay in packages/core/eslint.config.js and are not
// repeated here.
//
// A rule is only written when `main` satisfies it. The paths below are the
// real folders of the workspace: a `@slovo/*` import resolves to its folder
// under packages/, not to node_modules.

const WORKSPACE_PART = '^(apps|packages|tools|editions)/';
// packages/config holds the shared lint, TypeScript and Prettier settings that
// every part's own config file imports. It is build tooling, not a layer.
const SHARED_CONFIG = '^packages/config/';

/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'contracts-import-nothing-internal',
      comment:
        'ADR 0065, 0006: contracts is the shared vocabulary between the Core and the ' +
        'Editions, so it sits below everything and imports no other part of the workspace.',
      severity: 'error',
      from: { path: '^packages/contracts/' },
      to: { path: WORKSPACE_PART, pathNot: ['^packages/contracts/', SHARED_CONFIG] },
    },
    {
      name: 'core-imports-only-contracts',
      comment:
        'ADR 0065, 0006: the Core is a reusable, language-agnostic product that an Edition ' +
        'extends only through its Extension Points. It reaches content, UI and platform ' +
        'through ports it defines, so it imports no workspace part but contracts.',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: WORKSPACE_PART, pathNot: ['^packages/(core|contracts)/', SHARED_CONFIG] },
    },
    {
      name: 'server-core-imports-only-contracts-and-zod',
      comment:
        'ADR 0030: the server Core holds the rules of the backend and reaches HTTP, SQL, ' +
        'better-auth and the Editions through ports it defines, so it imports no workspace ' +
        'part but contracts and no package but Zod (and Vitest in its tests).',
      severity: 'error',
      from: { path: '^packages/server-core/' },
      to: {
        pathNot: [
          '^packages/(server-core|contracts)/',
          SHARED_CONFIG,
          '(^|/)node_modules/(zod|vitest)/',
        ],
      },
    },
    {
      name: 'content-rules-import-only-contracts-and-zod',
      comment:
        'ADR 0090: the content rules run in the Language Pack build and on the backend at ' +
        'every save, so their source imports no workspace part but contracts, no package ' +
        'but Zod and no Node module but crypto for the checksum.',
      severity: 'error',
      from: { path: '^packages/content-rules/', pathNot: '\\.test\\.ts$' },
      to: {
        pathNot: [
          '^packages/(content-rules|contracts)/',
          SHARED_CONFIG,
          '(^|/)node_modules/zod/',
          '^(node:)?crypto$',
        ],
      },
    },
    {
      name: 'backend-imports-no-app-core-ui-or-react',
      comment:
        "ADR 0030: the backend is the server Core's shell. The app's Core, the UI and React " +
        'belong to the mobile app; what both sides share lives in contracts.',
      severity: 'error',
      from: { path: '^apps/backend/' },
      // The bare names catch an import of a package the backend doesn't list, which
      // stays unresolved.
      to: {
        path: [
          '^packages/(core|ui)/',
          '^@slovo/(core|ui)(/|$)',
          '(^|/)node_modules/(react|react-dom|react-native)/',
          '^(react|react-dom|react-native)(/|$)',
        ],
      },
    },
    {
      name: 'site-reaches-no-app-or-ui-components',
      comment:
        'The site is a static web build. Nothing it imports, directly or through a ' +
        'package, may reach the mobile app, and of the UI it takes the tokens alone, as the ' +
        'rest of packages/ui is React Native components.',
      severity: 'error',
      from: { path: '^apps/site/' },
      // Reachable, so a package between the site and the code counts too. The
      // cruiser leaves node_modules out of the graph, so React Native itself is
      // caught only when imported directly: the next rule.
      to: {
        reachable: true,
        path: ['^apps/mobile/', '^packages/ui/src/'],
        pathNot: '^packages/ui/src/tokens/',
      },
    },
    {
      name: 'site-imports-no-react-native',
      comment: 'The site is a static web build, with no React Native or Expo in it.',
      severity: 'error',
      from: { path: '^apps/site/' },
      // A prefix: react-native-*, expo-* and their scopes match too. The bare
      // names catch an import of a package the site doesn't list.
      to: {
        path: [
          '(^|/)node_modules/(react-native|expo|@expo/|@react-native/)',
          '^(react-native|expo|@expo/|@react-native/)',
          '^@slovo/mobile(/|$)',
        ],
      },
    },
    {
      name: 'admin-imports-only-contracts',
      comment:
        'ADR 0088: the owner admin is a web app that talks to the backend over HTTP through ' +
        "the contracts' admin API, so of the workspace it imports the contracts alone: no " +
        'backend, server-core, UI or mobile code. ADR 0222: of the Core, only its pure ' +
        'progress derivations, so the Account page reads Level and Streak as the app does; ' +
        "ADR 0222: the same entry holds the record readers and the XP log's fold.",
      severity: 'error',
      from: { path: '^apps/admin/' },
      to: {
        path: WORKSPACE_PART,
        pathNot: [
          '^apps/admin/',
          '^packages/contracts/',
          SHARED_CONFIG,
          '^packages/core/src/progress/derivations\\.ts$',
        ],
      },
    },
    {
      name: 'studio-imports-only-contracts-and-scenes',
      comment:
        'ADR 0219: Студія Рупора is a web app that talks to the backend over HTTP through ' +
        "the contracts' studio API and previews a Render (an overlay or a free-style video, ADR 0219) with " +
        'studio-scenes: no backend, server-core, Core, UI or mobile code.',
      severity: 'error',
      from: { path: '^apps/studio/' },
      to: {
        path: WORKSPACE_PART,
        pathNot: [
          '^apps/studio/',
          '^packages/contracts/',
          '^packages/studio-scenes/',
          SHARED_CONFIG,
        ],
      },
    },
    {
      name: 'mobile-imports-no-server-code',
      comment:
        'ADR 0030: the app talks to the backend over HTTP only, through the contract in ' +
        'contracts, so it imports neither the server Core nor the backend.',
      severity: 'error',
      from: { path: '^apps/mobile/' },
      to: { path: ['^(packages/server-core|apps/backend)/', '^@slovo/(server-core|backend)(/|$)'] },
    },
    {
      name: 'only-tests-serve-the-api-in-process',
      comment:
        'ADR 0064: the API contract served in process is a test backend, so only a test ' +
        'or a test-support module imports it, and no app or backend module ships oRPC server code.',
      severity: 'error',
      from: {
        pathNot: ['\\.test\\.tsx?$', '(^|/)test-support\\.tsx?$', '^packages/core/src/fakes/'],
      },
      to: { path: '^packages/contracts/src/api/test-support\\.ts$' },
    },
    {
      name: 'only-tests-import-the-core-testing-entry',
      comment:
        "The fakes of the Core's ports are test doubles, so only a test or a " +
        'test-support module imports `@slovo/core/testing`, and no app or package ships them.',
      severity: 'error',
      from: { pathNot: ['\\.test\\.tsx?$', '(^|/)test-support\\.tsx?$'] },
      to: { path: '^packages/core/src/testing\\.ts$' },
    },
    {
      name: 'ui-does-not-reach-up-or-sideways',
      comment:
        'ADR 0065: the UI draws what the Core models, so it may import ' +
        'core and contracts, but not the Language Pack, an app, a tool or an Edition: ' +
        'the app hands it content.',
      severity: 'error',
      from: { path: '^packages/ui/' },
      to: { path: WORKSPACE_PART, pathNot: ['^packages/(ui|core|contracts)/', SHARED_CONFIG] },
    },
    {
      name: 'ui-layers-import-no-domain-folder',
      comment:
        "The UI's providers/, decor/ and primitives/ sit below its domain " +
        'folders, so a button or a sheet never depends on the Entries, the Game or ' +
        'any other domain it is used in. index.ts counts too, as it re-exports them all. ' +
        'The tokens/ folder is the shared base below every layer, not a domain folder. ' +
        'A test is not part of the layer: it renders through index.ts, the public seam.',
      severity: 'error',
      from: { path: '^packages/ui/src/(providers|decor|primitives)/', pathNot: '\\.test\\.tsx?$' },
      to: {
        path: ['^packages/ui/src/[^/]+/', '^packages/ui/src/index\\.ts$'],
        pathNot: '^packages/ui/src/(providers|decor|primitives|tokens)/',
      },
    },
    {
      name: 'packages-do-not-import-apps-tools-or-editions',
      comment:
        'ADR 0065, 0006: an Edition is configuration plus content, and an app is one ' +
        "Edition's shell. A shared package depends on neither, or the Core stops being " +
        'reusable by the next Edition. ADR 0219: studio-scenes, which draws only the UA ' +
        "Edition's videos, reads that Edition's tokens, decor and fonts in its edition module.",
      severity: 'error',
      from: { path: '^packages/', pathNot: '^packages/studio-scenes/src/edition/' },
      to: { path: '^(apps|tools|editions)/' },
    },
    {
      name: 'studio-scenes-reads-only-the-editions-look',
      comment:
        "ADR 0219: studio-scenes' edition module is the one place a package reads an " +
        "Edition, and only the UA Edition's tokens, decor and fonts; no app or tool.",
      severity: 'error',
      from: { path: '^packages/studio-scenes/' },
      to: {
        path: '^(apps|tools|editions)/',
        pathNot: '^editions/uk/(tokens\\.json|decor/decor\\.json|assets/fonts/[^/]+\\.ttf)$',
      },
    },
    {
      name: 'apps-do-not-import-tools',
      comment:
        'ADR 0065: tools (content sourcing) are dev-only and never shipped, so no app ' +
        'depends on them.',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: '^tools/' },
    },
    {
      name: 'tools-do-not-import-apps',
      comment: 'ADR 0065: an app is the shipped shell; build and sourcing tools do not use it.',
      severity: 'error',
      from: { path: '^tools/' },
      to: { path: '^apps/' },
    },
    {
      name: 'editions-import-no-code',
      comment:
        'ADR 0006: an Edition is configuration, content and assets. It carries no code ' +
        'that could replace Core files or screens.',
      severity: 'error',
      from: { path: '^editions/' },
      to: { path: '^(apps|packages|tools)/' },
    },
    {
      name: 'workspace-parts-import-through-the-entry-point',
      comment:
        'ADR 0013: a part reaches another through its package entry points ' +
        '(package.json "exports"), so the Core owns what is public: the user-state schema ' +
        'stays behind its port (ADR 0013) and the shell uses the composition, ' +
        'not the modules inside it.',
      severity: 'error',
      from: { path: '^(apps|packages|tools)/([^/]+)/' },
      to: {
        path: '^packages/([^/]+)/',
        pathNot: [
          '^packages/$2/',
          SHARED_CONFIG,
          '^packages/[^/]+/package\\.json$',
          '^packages/[^/]+/src/(index|testing|tokens/index|fonts|entries/part-of-speech|entries/entry-row-text|progress/known-line|text-scale|progress/derivations|pack-reader|edition-folder|api|admin-api|studio-index|api-description|api/test-support)\\.ts$',
          // The studio's free-style frame entry: the sandboxed frame loads it alone, not the whole package.
          '^packages/studio-scenes/src/freestyle/freestyle-frame\\.tsx$',
          // The studio's asset-free timeline entry: studio-render's plain Node process cannot load the scenes' fonts and sounds.
          '^packages/studio-scenes/src/timeline\\.ts$',
          // The asset-free slide builder of the «Пост» carousel, for the same plain Node process and the studio page.
          '^packages/studio-scenes/src/post/post-slides\\.ts$',
          // The UA Edition written from the seed snapshot, for the tests of other parts (ADR 0090).
          '^packages/language-pack/src/test-support\\.ts$',
        ],
      },
    },
    {
      name: 'tools-import-tools-through-the-entry-point',
      comment:
        'ADR 0065: a dev tool may use another (the Content CLI fetches pages through the ' +
        "sourcing tool's polite client), but only through its entry point, so each tool owns " +
        'what is public. Neither is shipped.',
      severity: 'error',
      from: { path: '^tools/([^/]+)/' },
      to: {
        path: '^tools/([^/]+)/',
        pathNot: ['^tools/$1/', '^tools/[^/]+/package\\.json$', '^tools/[^/]+/src/index\\.ts$'],
      },
    },
    {
      name: 'no-circular',
      comment:
        'The modules of the Core depend on each other in one direction (the ' +
        'composition on top), and a cycle hides which one decides. Type-only imports ' +
        'count, so a cycle is cut by moving the shared type out.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      comment:
        'A module that imports nothing and is imported by nothing is dead. Tool ' +
        "configuration files, Jest's and Vitest's setup, resolver and stand-in files, the Expo Router routes and " +
        "the Maestro flows' scripts (found by their place, not by an import) are entry points, and so " +
        "are the site's React islands and client scripts, imported from Astro components the cruiser doesn't read, " +
        "and Android's files, which Metro takes by their name (`x.android.ts` in place of `x.ts`).",
      severity: 'error',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.c?ts$',
          '(^|/)[^/]+\\.config\\.(js|cjs|mjs|ts)$',
          '(^|/)jest\\.(setup|resolver|glass-effect|language-pack|feed-backgrounds|feed-music|(word-)?fonts)\\.(js|cjs)$',
          '(^|/)src/test-setup\\.ts$',
          '^tools/jest-resolver/index\\.cjs$',
          '^apps/mobile/src/app/',
          '^apps/mobile/maestro/',
          '^(apps/mobile|packages/ui)/src/.+\\.android\\.tsx?$',
          '^apps/site/src/components/[^/]+\\.tsx$',
          '^apps/site/src/(sky|rise)\\.ts$',
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['/node_modules/', '/dist/', '/\\.expo/', '/\\.astro/', '^apps/video/'] },
    // Count `import type` too: a type-only cycle is still a cycle.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
