import test from 'node:test';
import assert from 'node:assert/strict';
import { compactSchema, expandSchema } from './registrySchema.js';

test('compact registry schema preserves labels and field contracts',()=>{
  const schema={complete:true,wraps:true,fields:[
    {key:'text',label:'Display text',type:'text',initial:'Default'},
    {key:'speed',label:'Speed',type:'number',initial:1,min:0,max:4,step:.1},
    {key:'mode',label:'Mode',type:'select',initial:'flow',options:['flow','linear']},
    {key:'enabled',label:'enabled',type:'boolean',initial:true},
    {key:'color',label:'Color',type:'color',initial:'#ffffff'}
  ]};
  assert.deepEqual(expandSchema(compactSchema(schema)),schema);
});

test('schema decoder returns null for absent projections',()=>{
  assert.equal(expandSchema(null),null);
});
