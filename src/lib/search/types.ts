/** One picture from any search source, shown as the source serves it. */
export interface WebPicture {
  id: string;
  title: string;
  /** Small picture for the results grid (URL or data: URL). */
  thumb: string;
  /** Full-size picture to save or trace (URL or data: URL). */
  full: string;
  /** Who made it and its license, shown on the result. */
  credit: string;
  source: SourceId;
}

export type SourceId = 'kawaii' | 'emoji' | 'doodles' | 'photos' | 'clipart';
