import { createHash } from 'node:crypto';
import { getAdapter } from '../src/tools/asset-wizard/adapterRegistry.js';
import { assemblyRecipe } from '../src/tools/asset-wizard/assemblyRuntime.js';
import { DEVICES, initial, LOCAL, resolve, restore, update } from '../src/tools/asset-wizard/model.js';

const FINAL_STAGE = 4;
const SHARED_PLAN = 'id-shared'; // Plan IDs are scoped to a slot.

// Keep React keys stable across live revisions without publishing author-chosen identifiers.
function previewId(id) {
  return 'id-' + createHash('sha256').update(id).digest('base64url');
}

function saveVisibleAsset(asset, props) {
  const { sourceId } = asset;
  const command = { type: 'saveAsset', id: previewId(asset.assetId), name: asset.name, sourceId };
  if (Object.hasOwn(LOCAL, sourceId)) {
    command.value = props[LOCAL[sourceId].field];
    return command;
  }

  command.variant = asset.sourceVariant;
  command.sourceVersion = asset.sourceVersion;
  command.integrity = asset.integrity;
  // A TS/TW or registry-only recipe can have different fields/defaults from a curated JS-CSS adapter.
  const registryRecipe = asset.previewStatus === 'installable-link';
  const fields = registryRecipe ? asset.schema.fields : getAdapter(sourceId).fields;
  const overrides = fields.filter(({ key, initial }) => JSON.stringify(props[key]) !== JSON.stringify(initial));
  if (overrides.length) command.props = Object.fromEntries(overrides.map(({ key }) => [key, props[key]]));
  if (registryRecipe) command.roles = [];
  return command;
}

function appendLayoutChanges(journal, slotId, before, after) {
  for (const device of Object.keys(DEVICES)) {
    const { x, y, w, h } = after[device];
    const box = before[device];
    if (x !== box.x || y !== box.y || w !== box.w || h !== box.h) {
      journal.push({ type: 'layout', slotId, device, box: { x, y, w, h } });
    }
  }
}

function assembleDocument(state) {
  const components = new Map();
  const animations = new Map();
  const recipes = new Map();
  function visibleProps(asset, kind) {
    if (!recipes.has(asset)) {
      const recipe = assemblyRecipe(asset, kind);
      recipes.set(asset, recipe.ready ? recipe.props : null);
    }
    return recipes.get(asset);
  }
  function bind(asset, props, role, library) {
    let command = library.get(asset.assetId);
    if (!command) {
      command = saveVisibleAsset(asset, props);
      library.set(asset.assetId, command);
    }
    if (command.roles && !command.roles.includes(role)) command.roles.push(role);
    return command.id;
  }
  function visiblePlan(slot) {
    const match = resolve(state, slot);
    if (!match) return null;
    const componentProps = visibleProps(match.component, 'component');
    const motionProps = match.animations.map(asset => visibleProps(asset, 'animation'));
    // One unavailable layer prevents the entire slot from rendering. Keep its searchable placeholder.
    if (!componentProps || motionProps.includes(null)) return null;
    return {
      componentId: bind(match.component, componentProps, slot.role, components),
      animationIds: match.animations.map((asset, index) => bind(asset, motionProps[index], slot.role, animations))
    };
  }

  const layout = [];
  const templates = new Map();
  for (const page of state.pages) {
    const pageId = previewId(page.id);
    const slots = page.slots.map(slot => ({
      id: previewId(slot.id), name: slot.name, role: slot.role, boxes: state.layouts[slot.id], plan: visiblePlan(slot)
    }));
    // Reuse only a previously emitted public page. Expanding copies can exceed restore's command limit.
    const shape = JSON.stringify(slots.map(({ name, role, plan }) => [name, role, plan]));
    const template = templates.get(shape);
    if (slots.length) templates.set(shape, { pageId, slots });
    if (template) {
      layout.push({ type: 'duplicatePage', pageId: template.pageId, id: pageId, name: page.name, slotIds: slots.map(slot => slot.id) });
      slots.forEach((slot, i) => appendLayoutChanges(layout, slot.id, template.slots[i].boxes, slot.boxes));
      continue;
    }

    const addPage = { type: 'addPage', id: pageId, name: page.name };
    layout.push(addPage);
    // Let the editor supply each new slot's three default boxes, including the offset for its position.
    let defaults = update({ ...initial(state.schemaVersion), stage: 3 }, addPage);
    for (const slot of slots) {
      const slotId = slot.id;
      const addSlot = { type: 'addSlot', id: slotId, pageId, role: slot.role, name: slot.name };
      layout.push(addSlot);
      defaults = update(defaults, addSlot);
      appendLayoutChanges(layout, slotId, defaults.layouts[slotId], slot.boxes);
      if (slot.plan) {
        layout.push({ type: 'plan', slotId, id: SHARED_PLAN, name: '装配', ...slot.plan });
      }
    }
  }

  const advance = library => library.size ? { type: 'continue' } : { type: 'continue', skip: true };
  return {
    schemaVersion: state.schemaVersion,
    journal: [
      { type: 'start', name: state.project.name, projectType: state.project.type },
      ...components.values(), advance(components),
      ...animations.values(), advance(animations),
      ...layout, { type: 'continue' }
    ]
  };
}

/** Public response allowlist. Always replay the stored document, including for pre-existing links. */
export function buildSharedProject({ id, revision, updatedAt, document }) {
  try {
    const { state } = restore(JSON.stringify(document));
    if (state.unlocked !== FINAL_STAGE || !state.pages.length) return null;
    const preview = assembleDocument(state);
    // The viewer applies the same replay, registry, size and command-count checks.
    restore(JSON.stringify(preview));
    return { id, name: state.project.name, stage: FINAL_STAGE, revision, updatedAt, document: preview };
  } catch {
    // Invalid or unsupported private records are unavailable. Replay errors can contain author data.
    return null;
  }
}
