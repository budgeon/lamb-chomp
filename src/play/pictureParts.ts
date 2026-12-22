/**
 * Shapes shared by the drawn fence and page: the canvas each picture is exported
 * on, and where a layout puts a picture on the screen.
 *
 * Pure: the export script, the layouts and the tests use this module.
 */

export type Edge = 'left' | 'top' | 'right' | 'bottom';

/** The canvas of one exported picture, in points. */
export interface PartCanvas {
  /** Whole points, so the picture is a whole number of pixels at every scale. */
  readonly width: number;
  readonly height: number;
  /** Top-left corner of the canvas in the drawing's own coordinates. */
  readonly x: number;
  readonly y: number;
  /** Edges the drawing runs off, because the picture is cropped or continued there. */
  readonly bleed: readonly Edge[];
}

/**
 * A window onto a picture drawn at its exported size, in points. The window
 * clips; the picture is never scaled.
 */
export interface Placed<N extends string> {
  part: N;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Top-left corner of the picture inside the window, 0 or less. */
  dx: number;
  dy: number;
  /**
   * Mirrors the picture about its own middle, not the window's. It still lies at
   * `dx`, `dy`, as with an `Image` transform inside a clipping `View`.
   */
  flipX?: boolean;
  flipY?: boolean;
}
