import {getAdapter,getReference,normalizeAdapterProps,normalizeRegistryProps} from './catalog.js';
import {sourceRecord,sourceSnapshotFor} from './sources.js';
import {restore,VERSION,LOCAL} from './model.js';
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
const stable=v=>JSON.stringify(canonical(v));
const assetProps=asset=>asset?.props && typeof asset.props==='object' && !Array.isArray(asset.props) ? asset.props : {};
const schemaFields=schema=>Array.isArray(schema?.fields) ? schema.fields.map(field=>field.key).sort() : null;
const sourceValue=(snapshot,asset,key)=>snapshot?.[key] ?? asset?.[key];
export function compareAsset(asset){
  if(!asset || typeof asset.sourceId!=='string' || Object.hasOwn(LOCAL,asset.sourceId))return [];
  const snapshot=asset.sourceSnapshot&&typeof asset.sourceSnapshot==='object'?asset.sourceSnapshot:null;
  const variant=sourceValue(snapshot,asset,'sourceVariant')||'JS-CSS';
  const row=sourceRecord(asset.sourceId,variant),changes=[];
  if(!row){
    changes.push({item:asset.sourceId+' · 组件/变体',from:{registryId:sourceValue(snapshot,asset,'registryId')||null,sourceVariant:variant,entry:sourceValue(snapshot,asset,'entry')||null},to:'当前公开目录中不存在此组件或变体'});
    return changes;
  }
  const componentBefore={sourceId:sourceValue(snapshot,asset,'sourceId')??asset.sourceId,registryId:sourceValue(snapshot,asset,'registryId')||null,sourceVariant:variant,entry:sourceValue(snapshot,asset,'entry')||null};
  const componentAfter={sourceId:row.sourceId,registryId:row.registryId,sourceVariant:row.sourceVariant,entry:row.entry};
  if(stable(componentBefore)!==stable(componentAfter))changes.push({item:asset.sourceId+' · 组件/变体',from:componentBefore,to:componentAfter});
  for(const [key,label] of [['sourceVersion','sourceVersion'],['integrity','fingerprint'],['dependencies','dependencies'],['registryDependencies','registryDependencies']]){
    const before=sourceValue(snapshot,asset,key)??(key.endsWith('Dependencies')?[]:null),after=row[key]??[];
    if(stable(before)!==stable(after))changes.push({item:asset.sourceId+' · '+label,from:before,to:after});
  }
  const previousSchema=snapshot ? snapshot.schema ?? null : asset.schema ?? null;
  const previousFields=schemaFields(previousSchema),currentFields=schemaFields(row.schema);
  if(previousSchema&&row.schema){
    if(stable(previousSchema)!==stable(row.schema))changes.push({item:asset.sourceId+' · props schema',from:previousSchema,to:row.schema});
  }else if(previousSchema){
    changes.push({item:asset.sourceId+' · props schema',from:previousSchema,to:'当前公开目录未提供可比较的 props schema'});
  }else if(currentFields){
    const savedFields=Object.keys(assetProps(asset)).sort();
    if(previousFields&&stable(previousFields)!==stable(currentFields))changes.push({item:asset.sourceId+' · props',from:previousFields,to:currentFields});
    if(!previousSchema&&changes.length)changes.push({item:asset.sourceId+' · props schema',from:'旧版本未保存完整 schema；仅能确认已保存参数字段：'+JSON.stringify(savedFields),to:row.schema});
  }
  const adapter=getAdapter(asset.sourceId);
  const normalized=adapter&&variant==='JS-CSS'?normalizeAdapterProps(asset.sourceId,assetProps(asset)):normalizeRegistryProps(asset.sourceId,variant,assetProps(asset),row);
  if(!normalized)changes.push({item:asset.sourceId+' · 参数校验',from:assetProps(asset),to:'当前 props contract 不接受全部已保存参数；需人工检查'});
  return changes;
}
export function compareProject(doc){
  const changes=[];
  if(doc.schemaVersion!==VERSION)changes.push({item:'项目格式',from:doc.schemaVersion,to:VERSION});
  for(const asset of [...(doc.componentLibrary||[]),...(doc.animationLibrary||[])]){
    changes.push(...compareAsset(asset));
  }
  return changes;
}
export function migrateDocument(doc){
  const ids=new Map();
  const journal=doc.journal.map(original=>{
    const a={...original};
    if(!['saveAsset','saveReferenceAsset','editAsset'].includes(a.type))return a;
    const id=a.sourceId||ids.get(a.id)?.sourceId,variant=a.variant||ids.get(a.id)?.variant||'JS-CSS';
    if(Object.hasOwn(LOCAL,id)){ids.set(a.id,{sourceId:id,variant:'workbench-native'});return a}
    const row=sourceRecord(id,variant);if(!row || !getReference(id))throw Error('当前公开目录缺少 '+id+' / '+variant);
    ids.set(a.id,{sourceId:id,variant});
    a.sourceVersion=row.sourceVersion;a.integrity=row.integrity;
    a.sourceSnapshot=sourceSnapshotFor(row);
    if(a.type==='saveReferenceAsset')a.roles=a.roles||[];
    return a;
  });
  return restore(JSON.stringify({schemaVersion:VERSION,journal}));
}
