import { useEffect, useState } from 'react';
import { loadAdapter } from './adapterRegistry.js';
import { LOCAL } from './assetDomain.js';
export default function useAssetModule(sourceId){
  const [attempt,setAttempt]=useState(0),[result,setResult]=useState(null);
  useEffect(()=>{
    if(!sourceId){setResult(null);return undefined;}
    let live=true;
    const local=Object.hasOwn(LOCAL,sourceId);
    const promise=local?import('./Primitives.jsx').then(m=>LOCAL[sourceId].kind==='animation'?m.Motion:m.Primitive):loadAdapter(sourceId);
    promise.then(Component=>live && setResult({sourceId,attempt,Component,status:'ready'}),()=>live && setResult({sourceId,attempt,status:'error'}));
    return ()=>{live=false};
  },[sourceId,attempt]);
  return {...(result?.sourceId===sourceId && result?.attempt===attempt ? result:{status:'loading'}),attempt,retry:()=>setAttempt(n=>n+1)};
}
