import { sources, sourceRecord, sourceRecordAt } from './sources.js';
import { getAdapter, getAdapters, loadAdapter, normalizeAdapterProps } from './adapterRegistry.js';
export { getAdapter, getAdapters, loadAdapter, normalizeAdapterProps };
export const references=sources.map(source=>{
  const adapter=getAdapter(source.sourceId);
  const kind=adapter?.kind || (source.category==='Animations'?'animation':'component');
  return {...source,...sourceRecord(source.sourceId,'JS-CSS'),kind,previewStatus:adapter?'adapter-ready':'installable-link'};
});
const lookup=new Map(references.map(r=>[r.sourceId,r]));
export const getReference=id=>lookup.get(id);
export function normalizeRegistryProps(id, variant, input = {}, source = sourceRecord(id, variant)) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const schema = source?.schema;
  if (!schema) return Object.keys(input).length ? null : {};
  const fields = new Map((schema.fields || []).map(field => [field.key, field]));
  if (Object.keys(input).some(key => !fields.has(key))) return null;
  const result = {};
  for (const field of fields.values()) {
    const value = Object.hasOwn(input, field.key) ? input[field.key] : field.initial;
    let valid = false;
    if (field.type === 'text') valid = typeof value === 'string' && value.length <= 240;
    else if (field.type === 'color') valid = typeof value === 'string' && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value);
    else if (field.type === 'boolean') valid = typeof value === 'boolean';
    else if (field.type === 'select') valid = Array.isArray(field.options) && field.options.includes(value);
    else if (field.type === 'number') {
      valid = Number.isFinite(value) && value >= field.min && value <= field.max;
    }
    if (!valid) return null;
    result[field.key] = value;
  }
  return result;
}
const MAX_ARCHIVED_PROP_DEPTH = 2;

function archivedProps(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 80) return null;
  const safe=(value,depth=0)=>{
    if(depth>MAX_ARCHIVED_PROP_DEPTH)return false;
    if(typeof value==='string')return value.length<=500;
    if(typeof value==='boolean')return true;
    if(typeof value==='number')return Number.isFinite(value)&&Math.abs(value)<=1_000_000;
    if(Array.isArray(value))return value.length<=40&&value.every(item=>safe(item,depth+1));
    if(value&&typeof value==='object'&&depth<MAX_ARCHIVED_PROP_DEPTH&&Object.getPrototypeOf(value)===Object.prototype)return Object.keys(value).length<=40&&Object.keys(value).every(key=>/^[a-z][a-zA-Z0-9_-]{0,79}$/.test(key)&&!/^on/i.test(key)&&key!=='dangerouslySetInnerHTML'&&safe(value[key],depth+1));
    return false;
  };
  const keys=Object.keys(input);
  if(keys.some(key=>!/^[a-z][a-zA-Z0-9_-]{0,79}$/.test(key)||/^on/i.test(key)||key==='dangerouslySetInnerHTML')||!keys.every(key=>safe(input[key])))return null;
  return structuredClone(input);
}
export function makeRegistryAsset(id,variant,input={},snapshot){
  const source=sourceRecordAt(id,variant,snapshot);
  if(!source)return null;
  const adapter=getAdapter(id),live=variant==='JS-CSS' && adapter && !source.archived;
  const props=source.archived?archivedProps(input):adapter&&variant==='JS-CSS'?normalizeAdapterProps(id,input):normalizeRegistryProps(id,variant,input,source);
  if(!props)return null;
  return {...source,sourceSnapshot:source.sourceSnapshot,kind:getReference(id)?.kind,previewStatus:live?'adapter-ready':'installable-link',archiveOnly:Boolean(source.archived),props};
}
export const preloadPrimitives=()=>import('./Primitives.jsx');
export function warmCandidates(kind='component',offset=0){
  return Promise.allSettled(getAdapters(kind).slice(offset,offset+2).map(a=>loadAdapter(a.sourceId)));
}

export const catalogStats = Object.freeze({
  total: references.length,
  components: references.filter(reference => reference.kind === 'component').length,
  animations: references.filter(reference => reference.kind === 'animation').length,
  liveComponents: getAdapters('component').length,
  liveAnimations: getAdapters('animation').length
});
