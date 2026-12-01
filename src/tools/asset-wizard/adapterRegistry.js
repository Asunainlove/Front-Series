import { modules } from './loaders.generated.js';
import { sourceRecord, sourceFor } from './sources.js';
import { curatedAdapters } from './curatedAdapters.js';

function recipe({ sourceId, kind, roles, description, fields, fixed = {} }) {
  const source = sourceFor(sourceId);
  const load = modules[sourceId];
  if (!source || !load) throw Error('公开预览目录缺少 ' + sourceId);
  return { sourceId, name: source.registryName, kind, roles, description, fields, fixed, load,
    docsUrl: source.docsUrl, sourceVariant: 'JS-CSS',
    defaultProps: Object.fromEntries(fields.map(field => [field.key, field.initial])),
    wraps: kind === 'animation' || fields.some(field => field.key === 'children') };
}
const entries = curatedAdapters.map(recipe);
const manual = new Set(entries.map(item=>item.sourceId));
for (const id of Object.keys(modules)) {
  if (manual.has(id)) continue;
  const source=sourceFor(id),schema=sourceRecord(id).schema;
  const role=({Backgrounds:'background',TextAnimations:'heading',Micro:'control'})[source.category]||'card';
  const fields=schema.fields.map(f=>f.key==='text' && f.initial==='' ? {...f,initial:'让想法成形'} : f);
  entries.push(recipe({sourceId:id, kind:'component', roles:[role], description:source.description, fields}));
}
const lookup = new Map(entries.map(item => [item.sourceId,item]));
export const getAdapter = id => lookup.get(id);
const compatibleMotion=entries.filter(a=>a.kind==='animation'&&a.sourceId!=='Animations/FadeContent');
export const getAdapters=kind=>kind==='animation'?[...compatibleMotion,...entries.filter(a=>a.kind==='animation'&&!compatibleMotion.includes(a))]:entries.filter(a=>a.kind===kind);
const colorOK = value => typeof value==='string' && /^#[a-f0-9]{6}$/i.test(value);
export function normalizeAdapterProps(id, input = {}) {
  const adapter=getAdapter(id);
  if (!adapter || !input || typeof input!=='object' || Array.isArray(input)) return null;
  const result={...adapter.fixed};
  if (Object.keys(input).some(k=>!Object.hasOwn(adapter.defaultProps,k) && !Object.hasOwn(adapter.fixed,k))) return null;
  for(const [key,v] of Object.entries(adapter.fixed)) if(Object.hasOwn(input,key) && input[key]!==v) return null;
  for(const f of adapter.fields){
    const v=Object.hasOwn(input,f.key)?input[f.key]:f.initial;
    const valid=f.type==='text'?typeof v==='string' && v.length<=240 : f.type==='color'?colorOK(v) : f.type==='palette'?Array.isArray(v) && v.length>=2 && v.length<=5 && v.every(colorOK) : f.type==='boolean'?typeof v==='boolean': f.type==='select'?f.options.includes(v):Number.isFinite(v)&&v>=f.min&&v<=f.max&&(f.step!==1||Number.isInteger(v));
    if(!valid)return null;
    result[f.key]=Array.isArray(v)?[...v]:v;
  }
  return result;
}
const pending = new Map();
const failures = new Map();
export function loadAdapter(id) {
  const adapter = lookup.get(id);
  if (!adapter) return Promise.reject(Error('未知组件'));
  if (pending.has(id)) return pending.get(id);
  const attempt = failures.get(id) || 0;
  const load = attempt
    ? import('./previewRecovery.js').then(module => module.recoverPreview(id, attempt))
    : adapter.load();
  const promise = load.then(module => {
    if (!module.default) throw Error('缺少组件入口');
    failures.delete(id);
    return module.default;
  }).catch(error => {
    pending.delete(id);
    failures.set(id, attempt + 1);
    throw error;
  });
  pending.set(id, promise);
  return promise;
}
