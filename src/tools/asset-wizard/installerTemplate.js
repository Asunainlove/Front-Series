// Source of the independent Node installer. It is exported as text, never evaluated in the browser.
export const installer = String.raw`async function install(items){
  const {mkdir,readFile,writeFile,lstat,realpath}=await import('node:fs/promises');
  const {createHash}=await import('node:crypto');
  const {fileURLToPath}=await import('node:url');
  const {join,resolve,dirname}=await import('node:path');
  const here=dirname(fileURLToPath(import.meta.url));
  const root=await realpath(here);
  const dir=async target=>{if(target!==root){await dir(dirname(target));await mkdir(target).catch(e=>{if(e.code!=='EEXIST')throw e});if(!(await lstat(target)).isDirectory()||await realpath(target)!==target)throw Error('Refusing non-directory or linked target: '+target)}};
  for(const item of items){
    let data,why='';
    // Local registry mirror is optional for offline/private development and uses the same checksum.
    const inputs=process.argv[2]?[()=>readFile(join(resolve(process.argv[2]),item.registryId+'.json'),'utf8')]:[item.pinnedUrl,item.registryUrl].map(value=>async()=>{
      const url=new URL(value);
      if(url.protocol!=='https:'||!((url.hostname==='raw.githubusercontent.com'&&url.pathname==='/DavidHDev/react-bits/'+item.sourceVersion+'/public/r/'+item.registryId+'.json')||(url.hostname==='reactbits.dev'&&url.pathname==='/r/'+item.registryId+'.json')))throw Error('未核验 registry URL');
      const r=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)throw Error(String(r.status));return r.text()
    });
    for(const input of inputs){try{
      const j=JSON.parse(await input());
      if(j.name!==item.registryId||j.title!==item.title||j.type!=='registry:component'||!Array.isArray(j.files)||j.files.length<1||j.files.length>100)throw Error('Registry 身份不符');
      const actualDependencies=[...(j.dependencies||[]),...(j.devDependencies||[])].sort();
      const actualRegistryDependencies=[...(j.registryDependencies||[])].sort();
      for(const dependency of actualRegistryDependencies){const validId=/^[A-Za-z0-9][A-Za-z0-9_-]{1,160}-(?:JS|TS)(?:-(?:CSS|TW))?$/.test(dependency);let validUrl=false;try{const url=new URL(dependency);validUrl=url.protocol==='https:'&&url.hostname==='reactbits.dev'&&/^\/r\/[A-Za-z0-9][A-Za-z0-9_-]{1,160}-(?:JS|TS)(?:-(?:CSS|TW))?\.json$/.test(url.pathname)}catch{}if(!validId&&!validUrl)throw Error('未核验 registry dependency')}
      if(JSON.stringify(actualRegistryDependencies)!==JSON.stringify([...(item.registryDependencies||[])].sort()))throw Error('Registry dependency 清单与固定版本不符');
      if(JSON.stringify(actualDependencies)!==JSON.stringify([...item.dependencies].sort()))throw Error('依赖清单与固定版本不符');
      const fileNames=new Set();let total=0;
      for(const file of j.files){if(!file||typeof file.path!=='string'||typeof file.content!=='string'||fileNames.has(file.path)||!/^[-\w./]+$/.test(file.path)||file.path.split('/').some(part=>!part||part==='.'||part==='..')||file.path.startsWith('/')||file.path.includes('\\'))throw Error('Registry 文件清单无效');fileNames.add(file.path);total+=Buffer.byteLength(file.content);if(total>8_000_000)throw Error('Registry 文件过大')}
      const entry=j.files.find(file=>file.path===item.entry&&file.type==='registry:component');
      if(!entry||!/[.][jt]sx?$/.test(item.entry))throw Error('真实组件入口不匹配');
      if(createHash('sha256').update(JSON.stringify(j.files.map(file=>[file.path,file.content.replace(/\r\n/g,'\n')]))).digest('hex')!==item.integrity)throw Error('固定版本摘要不符');
      data=j;break;
    }catch(e){why=e.message}}
    if(!data)throw Error(item.registryId+' 未安装：'+why+'。请使用完全匹配的官方固定版本；不会静默安装新版。');
    for(const f of data.files){const parts=f.path.split('/');if(parts.some(p=>!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(p)))throw Error('Invalid registry filename');const file=join(root,'src','vendor',item.registryId,...parts);await dir(dirname(file));
      try{const st=await lstat(file);if(!st.isFile()||st.nlink!==1||await readFile(file,'utf8')!==f.content)throw Error('现有文件被修改，未覆盖 '+file)}catch(e){if(e.code!=='ENOENT')throw e;await writeFile(file,f.content,{flag:'wx'})}
    }
  }
}`;
