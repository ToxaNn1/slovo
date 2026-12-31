import { z } from 'zod';

import {
  CategorySchema,
  EditionIdSchema,
  FeatureSwitchesSchema,
  LevelsSchema,
  OnboardingNotificationTimesSchema,
  QuestionnaireSchema,
  WordCategorySchema,
} from '../../edition';
import { ForceUpdateMinimumsSchema, RuleSchema } from '../../feature-switch-rules';
import { ADMIN_ERRORS } from '../admin-errors';

/** Why the backend refuses a write of the switches, with the name it refuses. */
export const SwitchRefusalSchema = z.object({
  refusal: z.enum(['unknown-edition', 'unknown-feature', 'unavailable-feature', 'dependency-off']),
  /** The feature refused: the one written, or the switch it depends on that is off for everyone. */
  feature: z.string(),
});

/** The errors of a write of the switches. */
export const SWITCH_WRITE_ERRORS = {
  ...ADMIN_ERRORS,
  BAD_REQUEST: { message: 'The switch is refused', data: SwitchRefusalSchema },
} as const;

/**
 * What an Edition declares of each feature, its Rules and its force-update
 * minimums. An output, so `states` is a plain object that stays open to a new
 * Feature Switch (ADR 0031).
 */
export const SwitchesOfEditionSchema = z.object({
  states: z.object(FeatureSwitchesSchema.shape),
  rules: z.array(RuleSchema),
  minimums: ForceUpdateMinimumsSchema,
});

/** The Edition card: what the Edition registry holds of an Edition, shown read-only (story 44). */
export const EditionCardSchema = z.object({
  id: EditionIdSchema,
  displayName: z.string().min(1),
  locale: z.string(),
  /** The Categories of Words with their Subcategories (ADR 0239), which the Word editor offers. */
  categories: z.array(WordCategorySchema),
  correctionCategories: z.array(CategorySchema),
  levels: LevelsSchema,
  /** The onboarding questions and their options, which name the counted answers in Аналітика. */
  questionnaire: QuestionnaireSchema,
  /** The Notification times «Коли нагадати?» offers, which name its counted buckets. */
  onboardingNotificationTimes: OnboardingNotificationTimesSchema,
  /** The Badges the Edition chooses, which name an Account's earned Badges. */
  badges: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The Moods the Edition offers, which name an Account's chosen Moods. */
  moods: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The Narrator Voices the Edition offers, which name an Account's chosen voice. */
  narratorVoices: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The lowercase vowels a Stress may fall on; none for a language that marks no Stress. */
  stressVowels: z.array(z.string()),
  /** The Game Modes' titles in the Edition's strings, which name the Games in Аналітика. */
  gameModes: z.array(z.object({ id: z.string(), name: z.string() })),
});
