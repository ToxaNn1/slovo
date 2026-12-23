/**
 * What a module of the composition that keeps user-state records in memory
 * adds for `changedOutside` (ADR 0237). Internal: `index.ts` does not export
 * it, and the composition's interface hides it behind each module's own.
 */
export interface ReadsAgain {
  /**
   * Reads the module's records again from its ports, in place, in the
   * module's own queue, so a change of the module never races the read: one
   * asked for meanwhile runs after it, over what it read. Tells the
   * subscribers only when what the module shows changed, and resolves to
   * whether it did.
   */
  readAgain(): Promise<boolean>;
}
