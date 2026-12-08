export function createRenderTargetScope(engine) {
  const targets = new Set();
  return {
    target(width, height, options) {
      const target = engine.target(width, height, options);
      targets.add(target);
      return target;
    },
    release(target) {
      if (!target) return;
      engine.release(target);
      targets.delete(target);
    },
    cleanup(retained = []) {
      const keep = new Set(retained.filter(Boolean));
      const errors = [];
      for (const target of targets) {
        if (keep.has(target)) continue;
        try {
          engine.release(target);
          targets.delete(target);
        } catch (error) {
          errors.push(error);
        }
      }
      return errors;
    }
  };
}
