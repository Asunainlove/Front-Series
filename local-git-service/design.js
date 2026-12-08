import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createHash, randomUUID } from 'node:crypto';
import { restore } from '../src/tools/asset-wizard/model.js';
import { packageFiles } from '../src/tools/asset-wizard/archive.js';
import { PACKAGE_PATHS } from '../src/tools/asset-wizard/archiveFormat.js';

export function designFiles(document){
  if (!document || !Array.isArray(document.journal)) throw Error('Missing design journal');
  const {state,journal}=restore(JSON.stringify({schemaVersion:document.schemaVersion,journal:document.journal}));
  if(!state.project.name)throw Error('Initialize the design project first');
  const files=packageFiles(state,journal);
  files['manifest.json']=JSON.stringify({schemaVersion:state.schemaVersion,project:state.project},null,2);
  files['design.json']=JSON.stringify({pages:state.pages,layouts:state.layouts,bindings:state.bindings},null,2);
  return files;
}
export const revision = raw => createHash('sha256').update(raw).digest('hex');
export const designPaths = new Set([...PACKAGE_PATHS,'manifest.json','design.json','.gitignore']);
const isReparsePoint = stat => {
  const attributes=stat.attributes;
  const reparseMask=typeof attributes==='bigint'?0x400n:0x400;
  return stat.isSymbolicLink()||(process.platform==='win32'&&Boolean(attributes&reparseMask));
};
const samePath=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const sameIdentity=(a,b)=>a.dev===b.dev&&a.ino===b.ino;

export function withProjectCwd(cwd,guard,operation){
  const previous=process.cwd();
  guard?.();
  process.chdir(cwd);
  try{
    guard?.();
    const stat=fs.lstatSync('.', {bigint:true});
    if(isReparsePoint(stat)||!stat.isDirectory())throw Error('项目工作目录无效');
    return operation();
  }finally{process.chdir(previous)}
}

function withParentDirectory(cwd,relative,create,guard,operation){
  const parts=relative.split(/[\\/]/);
  const leaf=parts.pop();
  if(!leaf||path.isAbsolute(relative)||parts.some(part=>!part||part==='.'||part==='..'))throw Error('文件路径不在受控清单');
  let entered=0;
  try{
    for(const [index,part] of parts.entries()){
      guard?.();
      let before;
      try{before=fs.lstatSync(part,{bigint:true})}
      catch(error){
        if(error.code!=='ENOENT'||!create){if(error.code==='ENOENT')return null;throw error}
        fs.mkdirSync(part,{mode:0o700});
        before=fs.lstatSync(part,{bigint:true});
      }
      if(isReparsePoint(before)||!before.isDirectory())throw Error('设计文件目录不是普通目录');
      process.chdir(part);entered++;
      const current=fs.lstatSync('.', {bigint:true});
      const expected=path.resolve(cwd,...parts.slice(0,index+1));
      if(isReparsePoint(current)||!current.isDirectory()||!sameIdentity(before,current)||!samePath(fs.realpathSync.native('.'),expected)){
        throw Error('设计文件目录在访问期间发生变化');
      }
    }
    guard?.();
    return operation(leaf);
  }finally{while(entered-->0)process.chdir('..')}
}

function readRegularFile(leaf){
  let before;
  try{before=fs.lstatSync(leaf,{bigint:true})}
  catch(error){if(error.code==='ENOENT')return null;throw error}
  if(isReparsePoint(before)||!before.isFile()||before.nlink!==1n||before.size>4_000_000n||!samePath(fs.realpathSync.native(leaf),path.resolve(process.cwd(),leaf))){
    throw Error('非受控设计文件：'+leaf);
  }
  const noFollow=process.platform==='win32'?0:(fs.constants.O_NOFOLLOW||0);
  const descriptor=fs.openSync(leaf,fs.constants.O_RDONLY|noFollow);
  try{
    const opened=fs.fstatSync(descriptor,{bigint:true});
    if(isReparsePoint(opened)||!opened.isFile()||opened.nlink!==1n||!sameIdentity(before,opened))throw Error('设计文件在打开期间发生变化：'+leaf);
    const raw=fs.readFileSync(descriptor);
    if(raw.byteLength>4_000_000)throw Error('设计文件超过大小限制：'+leaf);
    return raw;
  }finally{fs.closeSync(descriptor)}
}

function writeTemp(value){
  const temp='.wb-'+randomUUID()+'.tmp';
  const descriptor=fs.openSync(temp,'wx',0o600);
  try{fs.writeFileSync(descriptor,value);fs.fsyncSync(descriptor)}
  catch(error){fs.closeSync(descriptor);try{fs.unlinkSync(temp)}catch{}throw error}
  fs.closeSync(descriptor);
  return temp;
}

export async function readDesign(cwd,guard){
  return withProjectCwd(cwd,guard,()=>{
    const hash=createHash('sha256');let document=null;
    for(const rel of [...designPaths].sort()){
      const raw=withParentDirectory(cwd,rel,false,guard,readRegularFile);
      if(raw===null)continue;
      hash.update(rel+'\0'+revision(raw)+'\n');
      if(rel==='project.json'){
        let text;
        try{text=new TextDecoder('utf-8',{fatal:true}).decode(raw)}
        catch{throw Error('项目文件包含无效 UTF-8')}
        const {schemaVersion,journal}=JSON.parse(text);
        document=Array.isArray(journal)?{schemaVersion,journal}:null;
      }
    }
    return {revision:hash.digest('hex'),document};
  });
}

// Keep the process cwd anchored for the synchronous transaction; do not add awaits here.
export async function writeDesign(cwd,files,guard){
  const entries=Object.entries(files).sort(([a],[b])=>Number(a==='project.json')-Number(b==='project.json'));
  for(const [rel,value] of entries)if(!designPaths.has(rel)||typeof value!=='string')throw Error('文件不在受控清单');
  return withProjectCwd(cwd,guard,()=>{
    const prepared=[],published=[];
    try{
      for(const [rel,value] of entries){
        const item=withParentDirectory(cwd,rel,true,guard,leaf=>{
          const current=readRegularFile(leaf);
          if(current?.toString('utf8')===value)return null;
          const temp=writeTemp(value);
          return {rel,temp,current};
        });
        if(item)prepared.push(item);
      }
      for(const item of prepared){
        const renamed=withParentDirectory(cwd,item.rel,false,guard,leaf=>{fs.renameSync(item.temp,leaf);return true});
        if(!renamed)throw Error('设计文件目录在发布前消失');
        published.push(item);
      }
    }catch(error){
      for(const {rel,current} of published.reverse()){
        withParentDirectory(cwd,rel,false,null,leaf=>{
          if(current===null)fs.unlinkSync(leaf);
          else fs.renameSync(writeTemp(current),leaf);
        });
      }
      throw error;
    }finally{
      for(const {rel,temp} of prepared){
        try{withParentDirectory(cwd,rel,false,null,()=>fs.unlinkSync(temp))}catch{}
      }
    }
    return {written:published.length};
  });
}
