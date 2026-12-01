/** The browser has no way to record a canvas. */
export class NoRecorderError extends Error {
  constructor() {
    super('this browser cannot record a canvas');
  }
}
