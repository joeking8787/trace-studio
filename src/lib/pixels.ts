/** Picture pixels shared by the image code: RGBA rows, as canvas ImageData holds them. */

export type Bytes = Uint8ClampedArray<ArrayBuffer>;

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}
