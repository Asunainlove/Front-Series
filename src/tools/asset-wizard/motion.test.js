import test from 'node:test';
import assert from 'node:assert/strict';
import { initial,update } from './model.js';
import { sourceRecord } from './sources.js';
import { getAdapter } from './adapterRegistry.js';

const start={type:'start',name:'动画绑定测试',projectType:'SaaS 产品'};
test('只允许经核验、真实支持 ReactNode children 的公开动效嵌套',()=>{
  let state=initial();
  for(const action of [start,
    {type:'continue',skip:true},
    {type:'saveReferenceAsset',id:'id-animation',sourceId:'Animations/AnimatedContent',name:'包裹动画',variant:'JS-CSS',sourceVersion:sourceRecord('Animations/AnimatedContent').sourceVersion,integrity:sourceRecord('Animations/AnimatedContent').integrity,roles:['heading']},
    {type:'continue'},
    {type:'addPage',id:'id-page',name:'首页'},
    {type:'addSlot',id:'id-slot',pageId:'id-page',role:'heading'}]) state=update(state,action);
  assert.equal(state.animationAssets.length,1);
  assert.equal(sourceRecord('Animations/AnimatedContent').schema.wraps,true);
  const accepted=update(state,{type:'plan',slotId:'id-slot',id:'id-plan',name:'已核验 wrapper',componentId:null,animationIds:['id-animation']});
  assert.notEqual(accepted,state);
});

test('不接受不能承接内容的效果作为槽位 wrapper',()=>{
  const adapter=getAdapter('Animations/Magnet');assert.ok(adapter);
  let state=initial();
  for(const action of [start,{type:'continue',skip:true},
    {type:'saveAsset',id:'id-motion',sourceId:'Animations/Magnet',name:'磁吸',props:{...adapter.defaultProps,children:'不应忽略'},roles:['heading']},
    {type:'continue'},{type:'addPage',id:'id-page',name:'首页'},{type:'addSlot',id:'id-slot',pageId:'id-page',role:'heading'}])state=update(state,action);
  assert.equal(state.animationAssets.length,0);
});

test('独立 overlay 动效仍可保存到动效库，但不会伪装成 wrapper',()=>{
  const sourceId='Animations/BlobCursor', source=sourceRecord(sourceId,'JS-CSS');
  let state=initial();
  for(const action of [
    start,
    {type:'continue',skip:true},
    {type:'saveReferenceAsset',id:'id-overlay',sourceId,name:'Blob cursor',variant:'JS-CSS',sourceVersion:source.sourceVersion,integrity:source.integrity,sourceSnapshot:source.sourceSnapshot,roles:['background']}
  ]) state=update(state,action);
  assert.equal(state.animationAssets.length,1);
  assert.equal(state.animationAssets[0].previewStatus,'installable-link');
  assert.equal(source.schema.wraps,false);
  assert.equal(update(state,{type:'continue'}).stage,3);
});
