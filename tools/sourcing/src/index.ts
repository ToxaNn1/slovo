/**
 * The content sourcing tool: dev-only, never shipped. It drafts Entries from
 * dictionary sources for a human to review before they enter an Edition.
 */
export { sourceCorrections, type CorrectionSourcingOptions } from './corrections';
export {
  fetchGoroh,
  gorohUrl,
  readArticleBlocks,
  type ArticleBlock,
  type GorohSection,
} from './goroh';
export {
  entriesByText,
  REPORT_FILE,
  runSourcing,
  type DraftContext,
  type KindDraft,
  type KindOutcome,
  type ParsedLine,
  type PipelineOptions,
  type SourcingKind,
  type SourcingResult,
} from './pipeline';
export { defaultCacheDir, fetchBytes, fetchPage, systemClock } from './node-ports';
export {
  POLITE_INTERVAL_ENV,
  POLITE_INTERVAL_MS,
  PoliteClient,
  politeInterval,
  type Clock,
  type Fetch,
  type FetchResponse,
  type RequestStats,
} from './polite-client';
export { formatReviewReport } from './report';
export type {
  DraftOutcome,
  DraftSummary,
  Flag,
  FlagKind,
  LemmaOutcome,
  ReviewReport,
} from './review-report';
export { sourceIdioms, type IdiomSourcingOptions } from './idioms';
export { sourceSynonyms, type SynonymSourcingOptions } from './synonyms';
export { sourceWords, type SourcingOptions } from './source-words';
export { matchKey, withoutHomonymIndexes } from './text';
export type { SumAccess } from './sum';
export { contentSnapshot, type SnapshotResult } from './snapshot';
export { formSuggester, type FormSuggestion } from './word-forms';
export { loadHeadwords, loadSumArticles } from './lemma-sources';
export {
  parseSumDumpArticles,
  SUM_11_SOURCE,
  sumArticleIndex,
  sumCrossReference,
  type SumArticle,
} from './sum-dump';
export {
  conveyorSources,
  type ConveyorSourceOptions,
  type ConveyorSources,
  type LemmaPick,
} from './conveyor-sources';
