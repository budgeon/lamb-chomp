const said = new Set<string>();

/**
 * Development only: says once for each drawing that it is laid out at a size its pictures
 * do not reach (`panelProblem`, `ruleProblem`). Call it from an `onLayout` that is only
 * there under `__DEV__`: iOS sends that event when a size changes, never for a scroll, and
 * nothing here sets state, so it draws nothing again.
 */
export function warnOfSize(drawing: string, problem: string | null): void {
  if (problem === null || said.has(drawing)) return;
  said.add(drawing);
  console.warn(`Drawing with a hole or a cut corner: ${problem}`);
}
