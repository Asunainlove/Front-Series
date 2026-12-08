const lostContextError = () => new Error('The graphics context was lost. Try again.');

export const assertRenderContext = engine => {
  if (!engine || engine.lost || engine.parent?.lost) throw lostContextError();
};

export function renderWithContext(engine, render) {
  assertRenderContext(engine);
  const result = render();
  assertRenderContext(engine);
  return result;
}
