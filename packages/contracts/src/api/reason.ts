import { z } from 'zod';

import { keepsAsText } from '../sync';

/** Every admin write names why: the Action log keeps it (ADR 0088). */
export const ReasonSchema = z.string().trim().min(1).max(500).refine(keepsAsText);
