/** A downloaded file, pinned by its SHA-256. */
export interface PinnedFile {
  readonly url: string;
  readonly sha256: string;
}
