import { getReference } from './catalog.js';
import { sourceSnapshotFor } from './sources.js';
import { compatible, LOCAL, normalizeAssetRecord, ROLES } from './assetDomain.js';
import { DEVICES } from './deviceFrames.js';
import { assetById, latestPlanFor, pageById, slotById } from './selectors.js';
import { uuid } from './uuid.js';
import { expandJournalDocument, MAX_DOCUMENT_JSON_BYTES, MAX_REPLAY_ENTRIES, utf8ByteLength } from './documentCodec.js';

export const VERSION = 2;
export const MAX_JOURNAL_ENTRIES = MAX_REPLAY_ENTRIES;
export { MAX_REPLAY_ENTRIES };
export const MAX_LIBRARY_ASSETS = 12000;
export { DEVICES };
export { STAGES } from './workbenchConstants.js';
export { compatible, LOCAL, ROLES };
const own = (o, key) => Object.hasOwn(o, key);
const REPLAY_INDEX = Symbol('asset replay index');
const text = value => (typeof value === 'string' ? value.trim().slice(0, 120) : '');
const idOK = id => typeof id === 'string' && /^id-[\w-]{1,80}$/.test(id);
const addedPage = (state, action, hasPageId = id => state.pages.some(page => page.id === id)) => {
  if (state.stage !== 3 || !idOK(action.id) || !text(action.name) || hasPageId(action.id)) return null;
  return { id: action.id, name: text(action.name), slots: [] };
};
const pageAt = (state, id, index) => (index ? index.get(id) || null : pageById(state, id));
const slotAt = (state, id, index) => (index ? index.get(id) || null : slotById(state, id));
export const uid = () => `id-${uuid()}`;
export function initial(schemaVersion = VERSION) {
  return {
    schemaVersion,
    project: { name: '', type: '' },
    stage: 0,
    unlocked: 0,
    decisions: {},
    candidateSessions: { component: [], animation: [] },
    componentAssets: [],
    animationAssets: [],
    pages: [],
    layouts: {},
    bindings: {}
  };
}
export const getAssets = (s, kind) => (kind === 'animation' ? s.animationAssets : s.componentAssets);
export function resolve(s, slot, fits = compatible) {
  // The latest saved plan is what the final preview renders. The old field remains in the
  // schema only so existing journals can be replayed; it is never required or consulted.
  const plan = latestPlanFor(s, slot.id);
  if (!plan) return null;
  const component = assetById(s.componentAssets, plan.componentAssetId);
  const animations = plan.animationAssetIds.map(id => assetById(s.animationAssets, id));
  if (!fits(component, slot.role, 'component') || animations.some(a => !fits(a, slot.role, 'animation')))
    return null;
  return { component, animations };
}
const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)));
export function rect(input) {
  if (!input || !['x', 'y', 'w', 'h'].every(k => Number.isFinite(input[k]))) return null;
  const w = clamp(input.w, 12, 100),
    h = clamp(input.h, 8, 100);
  return { x: clamp(input.x, 0, 100 - w), y: clamp(input.y, 0, 100 - h), w, h };
}
export function update(s, a, options = {}) {
  if (!a || typeof a !== 'object') return s;
  const replaying = options?.replaying === true;
  const replayIndex = options?.[REPLAY_INDEX];
  const replayAssets = replayIndex?.assets;
  const replayPages = replayIndex?.pages;
  const replaySlots = replayIndex?.slots;
  const kind = s.stage === 1 ? 'component' : s.stage === 2 ? 'animation' : null;
  switch (a.type) {
    case 'start': {
      if (s.stage !== 0 || !text(a.name) || !text(a.projectType)) return s;
      return {
        ...s,
        project: { name: text(a.name), type: text(a.projectType) },
        stage: 1,
        unlocked: Math.max(s.unlocked, 1)
      };
    }
    case 'visit':
      return Number.isInteger(a.stage) && a.stage >= 0 && a.stage <= s.unlocked ? { ...s, stage: a.stage } : s;
    case 'continue': {
      if (!kind && !(s.stage === 3 && s.pages.length)) return s;
      const count = kind && (replayIndex ? replayIndex.assetCounts[kind] : getAssets(s, kind).length);
      if (kind && !count && a.skip !== true) return s;
      return {
        ...s,
        decisions: kind ? { ...s.decisions, [kind]: count ? 'saved' : 'skipped' } : s.decisions,
        stage: s.stage + 1,
        unlocked: Math.max(s.unlocked, s.stage + 1)
      };
    }
    case 'reference': {
      if (!kind || !getReference(a.sourceId) || (s.schemaVersion !== 1 && getReference(a.sourceId).kind !== kind))
        return s;
      const refs = s.candidateSessions[kind];
      return {
        ...s,
        candidateSessions: {
          ...s.candidateSessions,
          [kind]: refs.includes(a.sourceId) ? refs.filter(id => id !== a.sourceId) : [...refs, text(a.sourceId)]
        }
      };
    }
    case 'saveAsset':
    case 'saveReferenceAsset':
    case 'editAsset': {
      if (!kind || !idOK(a.id) || !text(a.name)) return s;
      const key = kind + 'Assets';
      const indexed = replayAssets?.get(a.id);
      const old =
        a.type === 'editAsset'
          ? replayAssets
            ? indexed?.kind === kind
              ? indexed.asset
              : null
            : s[key].find(x => x.assetId === a.id)
          : null;
      if (
        a.type === 'editAsset'
          ? !old
          : (!replaying && s.componentAssets.length + s.animationAssets.length >= MAX_LIBRARY_ASSETS) ||
            (replayAssets
              ? replayAssets.has(a.id)
              : s.componentAssets.some(x => x.assetId === a.id) || s.animationAssets.some(x => x.assetId === a.id))
      )
        return s;
      const sourceId = old?.sourceId || a.sourceId;
      if (!own(LOCAL, sourceId) && s.schemaVersion === 1) return s;
      if (old && a.sourceId !== undefined && a.sourceId !== old.sourceId) return s;
      if (old && a.variant !== undefined && a.variant !== old.sourceVariant) return s;
      const input = old ? { ...old.props, ...a.props } : a.props;
      const snapshot = old?.sourceSnapshot || a.sourceSnapshot;
      const asset = normalizeAssetRecord({
        kind,
        sourceId,
        variant: old?.sourceVariant || a.variant,
        input,
        value: a.value,
        sourceVersion: a.sourceVersion,
        integrity: a.integrity,
        snapshot,
        requestedRoles: a.roles ?? old?.roles
      });
      if (
        !asset ||
        (old &&
          Object.values(s.bindings).some(b =>
            b.plans.some(p => p.componentAssetId === a.id || p.animationAssetIds.includes(a.id))
          ) &&
          old.roles?.some(role => !asset.roles?.includes(role)))
      )
        return s;
      const next = { ...asset, assetId: a.id, name: text(a.name) };
      if (replayIndex) {
        if (old) {
          for (const property of Object.keys(old)) if (!own(next, property)) delete old[property];
          Object.assign(old, next);
        } else {
          s[key].push(next);
          replayAssets.set(a.id, { kind, asset: next, index: s[key].length - 1 });
          replayIndex.assetCounts[kind] += 1;
        }
        return { ...s };
      }
      return { ...s, [key]: old ? s[key].map(x => (x === old ? next : x)) : [...s[key], next] };
    }
    case 'deleteAsset': {
      const indexed = replayAssets?.get(a.id);
      if (
        !kind ||
        (replayAssets ? indexed?.kind !== kind : !getAssets(s, kind).some(x => x.assetId === a.id)) ||
        Object.values(s.bindings).some(b =>
          b.plans.some(p => p.componentAssetId === a.id || p.animationAssetIds.includes(a.id))
        )
      )
        return s;
      if (replayIndex) {
        // Replay keeps deleted entries as tombstones and compacts them before returning state.
        getAssets(s, kind)[indexed.index] = null;
        replayAssets.delete(a.id);
        replayIndex.assetCounts[kind] -= 1;
        return { ...s };
      }
      return { ...s, [`${kind}Assets`]: getAssets(s, kind).filter(x => x.assetId !== a.id) };
    }
    case 'addPage': {
      const page = addedPage(s, a, replayPages ? id => replayPages.has(id) : undefined);
      if (!page) return s;
      if (replayPages) {
        s.pages.push(page);
        replayPages.set(page.id, page);
        return { ...s };
      }
      return { ...s, pages: [...s.pages, page] };
    }
    case 'duplicatePage': {
      const page = pageAt(s, a.pageId, replayPages);
      if (
        s.stage !== 3 ||
        !page ||
        !idOK(a.id) ||
        (replayPages ? replayPages.has(a.id) : s.pages.some(p => p.id === a.id)) ||
        !Array.isArray(a.slotIds) ||
        a.slotIds.length !== page.slots.length ||
        new Set(a.slotIds).size !== a.slotIds.length
      )
        return s;
      if (a.slotIds.some(id => !idOK(id) || (replaySlots && replaySlots.has(id)))) return s;
      if (!replaySlots && a.slotIds.length) {
        const existingSlotIds = new Set();
        for (const existingPage of s.pages) {
          for (const slot of Array.isArray(existingPage?.slots) ? existingPage.slots : []) {
            existingSlotIds.add(slot?.id);
          }
        }
        if (a.slotIds.some(id => existingSlotIds.has(id))) return s;
      }
      const layouts = replayIndex ? s.layouts : { ...s.layouts };
      const bindings = replayIndex ? s.bindings : { ...s.bindings };
      const slots = page.slots.map((slot, i) => {
        const id = a.slotIds[i];
        layouts[id] = structuredClone(s.layouts[slot.id]);
        if (s.bindings[slot.id]) bindings[id] = structuredClone(s.bindings[slot.id]);
        return { ...slot, id };
      });
      const copy = { id: a.id, name: text(a.name) || text(page.name + ' 副本'), slots };
      if (replayIndex) {
        for (const slot of slots) replaySlots.set(slot.id, slot);
        s.pages.push(copy);
        replayPages.set(copy.id, copy);
        return { ...s };
      }
      return { ...s, layouts, bindings, pages: [...s.pages, copy] };
    }
    case 'deleteSlot': {
      const page = pageAt(s, a.pageId, replayPages);
      const slot = slotAt(s, a.slotId, replaySlots);
      if (s.stage !== 3 || !page || !slot || !page.slots.includes(slot)) return s;
      if (replayIndex) {
        page.slots.splice(page.slots.indexOf(slot), 1);
        delete s.layouts[slot.id];
        delete s.bindings[slot.id];
        replaySlots.delete(slot.id);
        return { ...s };
      }
      const layouts = { ...s.layouts },
        bindings = { ...s.bindings };
      delete layouts[slot.id];
      delete bindings[slot.id];
      return {
        ...s,
        layouts,
        bindings,
        pages: s.pages.map(p => (p === page ? { ...p, slots: p.slots.filter(x => x !== slot) } : p))
      };
    }
    case 'renamePage': {
      const page = pageAt(s, a.pageId, replayPages);
      if (s.stage !== 3 || !page || !text(a.name)) return s;
      if (replayIndex) {
        page.name = text(a.name);
        return { ...s };
      }
      return { ...s, pages: s.pages.map(p => (p !== page ? p : { ...p, name: text(a.name) })) };
    }
    case 'deletePage': {
      const page = pageAt(s, a.pageId, replayPages);
      if (s.stage !== 3 || !page) return s;
      if (replayIndex) {
        for (const { id } of page.slots) {
          delete s.layouts[id];
          delete s.bindings[id];
          replaySlots.delete(id);
        }
        s.pages.splice(s.pages.indexOf(page), 1);
        replayPages.delete(page.id);
        return { ...s, unlocked: s.pages.length === 0 ? 3 : s.unlocked };
      }
      const layouts = { ...s.layouts },
        bindings = { ...s.bindings };
      page.slots.forEach(({ id }) => {
        delete layouts[id];
        delete bindings[id];
      });
      return {
        ...s,
        pages: s.pages.filter(p => p !== page),
        layouts,
        bindings,
        unlocked: s.pages.length === 1 ? 3 : s.unlocked
      };
    }
    case 'addSlot': {
      const page = pageAt(s, a.pageId, replayPages);
      if (
        s.stage !== 3 ||
        !page ||
        !own(ROLES, a.role) ||
        !idOK(a.id) ||
        (replaySlots ? replaySlots.has(a.id) : slotById(s, a.id))
      )
        return s;
      const node = { id: a.id, role: a.role, name: text(a.name) || ROLES[a.role] };
      const boxes = Object.fromEntries(
        Object.keys(DEVICES).map(d => [
          d,
          { x: 5, y: 5 + (page.slots.length % 4) * 22, w: d === 'phone' ? 90 : 54, h: 16 }
        ])
      );
      if (replayIndex) {
        page.slots.push(node);
        s.layouts[node.id] = boxes;
        replaySlots.set(node.id, node);
        return { ...s };
      }
      return {
        ...s,
        pages: s.pages.map(p => (p === page ? { ...page, slots: [...page.slots, node] } : p)),
        layouts: { ...s.layouts, [node.id]: boxes }
      };
    }
    case 'layout': {
      const slot = slotAt(s, a.slotId, replaySlots);
      const box = rect(a.box);
      if (s.stage !== 3 || !slot || !own(DEVICES, a.device) || !box) return s;
      if (replayIndex) {
        s.layouts[slot.id] = { ...s.layouts[slot.id], [a.device]: box };
        return { ...s };
      }
      return { ...s, layouts: { ...s.layouts, [slot.id]: { ...s.layouts[slot.id], [a.device]: box } } };
    }
    case 'plan': {
      const slot = slotAt(s, a.slotId, replaySlots);
      if (s.stage !== 3 || !slot || !idOK(a.id) || !text(a.name) || !Array.isArray(a.animationIds)) return s;
      if (a.componentId !== null) {
        const indexed = replayAssets?.get(a.componentId);
        const component = replayAssets
          ? indexed?.kind === 'component'
            ? indexed.asset
            : null
          : s.componentAssets.find(x => x.assetId === a.componentId);
        if (!component || !compatible(component, slot.role, 'component')) return s;
      }
      if (
        a.animationIds.some(id => {
          const indexed = replayAssets?.get(id);
          const animation = replayAssets
            ? indexed?.kind === 'animation'
              ? indexed.asset
              : null
            : s.animationAssets.find(x => x.assetId === id);
          return !animation || !compatible(animation, slot.role, 'animation');
        })
      )
        return s;
      const old = s.bindings[slot.id] || { activeBindingPlanId: null, plans: [] };
      const plan = {
        bindingPlanId: a.id,
        name: text(a.name),
        componentAssetId: a.componentId,
        animationAssetIds: [...new Set(a.animationIds)]
      };
      if (replayIndex) {
        old.activeBindingPlanId = null;
        old.plans = [...old.plans.filter(p => p.bindingPlanId !== a.id), plan];
        s.bindings[slot.id] = old;
        return { ...s };
      }
      return {
        ...s,
        bindings: {
          ...s.bindings,
          [slot.id]: {
            ...old,
            activeBindingPlanId: null,
            plans: [...old.plans.filter(p => p.bindingPlanId !== a.id), plan]
          }
        }
      };
    }
    case 'activate': {
      const slot = slotAt(s, a.slotId, replaySlots);
      const layer = slot ? s.bindings[slot.id] : null;
      if (s.stage !== 3 || !slot || !layer || (a.id !== null && !layer.plans.some(p => p.bindingPlanId === a.id)))
        return s;
      // Legacy journal event: preserve replay compatibility but map to save-driven preview.
      if (replayIndex) {
        layer.activeBindingPlanId = null;
        return { ...s };
      }
      return { ...s, bindings: { ...s.bindings, [slot.id]: { ...layer, activeBindingPlanId: null } } };
    }
    default:
      return s;
  }
}
// 从命令重新生成状态，而非信任持久化数据中的许可、props 或可执行实现。
export function restore(raw, { enforceLibraryLimit = false } = {}) {
  if (typeof raw !== 'string' || utf8ByteLength(raw) > MAX_DOCUMENT_JSON_BYTES) throw Error('项目文件过大');
  const data = expandJournalDocument(JSON.parse(raw));
  const componentLibrary = data?.componentLibrary ?? [];
  const animationLibrary = data?.animationLibrary ?? [];
  if (
    ![1, VERSION].includes(data?.schemaVersion) ||
    !Array.isArray(data.journal) ||
    data.journal.length > MAX_REPLAY_ENTRIES ||
    !Array.isArray(componentLibrary) ||
    !Array.isArray(animationLibrary)
  )
    throw Error('无法识别项目版本或历史格式；原文件未更改');
  if (enforceLibraryLimit && componentLibrary.length + animationLibrary.length > MAX_LIBRARY_ASSETS) {
    throw Error(`素材库超过 ${MAX_LIBRARY_ASSETS.toLocaleString('zh-CN')} 项导入上限；原文件未更改`);
  }
  const library = new Map(
    [...componentLibrary, ...animationLibrary]
      .filter(asset => idOK(asset?.assetId))
      .map(asset => [asset.assetId, asset])
  );
  // Older v2 exports stored the pinned registry fingerprint only in the library manifest.
  // Rehydrate that immutable snapshot into replay commands without trusting props or code.
  const journal = data.journal.map(command => {
    if (
      !command ||
      !['saveAsset', 'saveReferenceAsset', 'editAsset'].includes(command.type) ||
      !command.sourceId ||
      Object.hasOwn(LOCAL, command.sourceId) ||
      command.sourceSnapshot
    )
      return command;
    const saved = library.get(command.id);
    return saved?.sourceId === command.sourceId ? { ...command, sourceSnapshot: sourceSnapshotFor(saved) } : command;
  });
  const state = replayJournal(journal, data.schemaVersion, {
    maxLibraryAssets: enforceLibraryLimit ? MAX_LIBRARY_ASSETS : Infinity
  });
  return { state, journal };
}

// Replay into a private state so growing page and asset collections can use indexes without cloning on every command.
export function replayJournal(journal, schemaVersion = VERSION, { maxLibraryAssets = Infinity } = {}) {
  if (!Array.isArray(journal) || journal.length > MAX_REPLAY_ENTRIES || ![1, VERSION].includes(schemaVersion))
    throw Error('无法识别项目版本或历史格式；原文件未更改');
  if (maxLibraryAssets !== Infinity && (!Number.isSafeInteger(maxLibraryAssets) || maxLibraryAssets < 0)) {
    throw new TypeError('项目素材库上限无效。');
  }
  let state = initial(schemaVersion);
  const replayIndex = {
    assets: new Map(),
    assetCounts: { component: 0, animation: 0 },
    pages: new Map(),
    slots: new Map()
  };
  for (let index = 0; index < journal.length; index++) {
    const a = journal[index];
    let next;
    let appendedPage = false;
    if (a?.type === 'addPage') {
      const page = addedPage(state, a, id => replayIndex.pages.has(id));
      if (page) {
        state.pages.push(page);
        replayIndex.pages.set(page.id, page);
        appendedPage = true;
      }
      next = state;
    } else {
      next = update(state, a, { replaying: true, [REPLAY_INDEX]: replayIndex });
      if (next !== state && replayIndex.assetCounts.component + replayIndex.assetCounts.animation > maxLibraryAssets) {
        throw Error(`素材库超过 ${maxLibraryAssets.toLocaleString('zh-CN')} 项导入上限；原文件未更改`);
      }
      // Page and slot indexes are maintained by the private replay context in update().
    }
    if (next === state && !appendedPage)
      throw Error(
        '项目记录无法通过当前 schema/registry 校验（第 ' +
          (index + 1) +
          ' 条：' +
          (a?.type || '未知操作') +
          '）；原文件未更改'
      );
    state = next;
  }
  if (replayIndex.assetCounts.component !== state.componentAssets.length) {
    state.componentAssets = state.componentAssets.filter(Boolean);
  }
  if (replayIndex.assetCounts.animation !== state.animationAssets.length) {
    state.animationAssets = state.animationAssets.filter(Boolean);
  }
  return state;
}
