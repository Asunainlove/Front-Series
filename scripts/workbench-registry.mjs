/* eslint-env node */
// Create a metadata-only projection. The registry's files[].content never enters the browser catalog.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { componentMetadata, VARIANTS } from '../src/constants/Information.js';
import { getComponentCatalog } from '../src/utils/catalog.js';
import { readSourceDefaults } from './checkPropDocs.js';

import { curatedAdapters } from '../src/tools/asset-wizard/curatedAdapters.js';
import { compactSchema } from '../src/tools/asset-wizard/registrySchema.js';
import { registryDependencyId } from '../src/tools/asset-wizard/registryIdentity.js';

const root = new URL('../', import.meta.url);
const load = async file => JSON.parse(await readFile(new URL(file, root), 'utf8'));
const items = new Map((await load('public/r/registry.json')).items.map(item => [item.name, item]));
// A scalar default alone is not a contract: match the declared type, the JS source and
// a real demo slider for numeric bounds. Unknown required inputs never get a fake value.
const componentFile = (folder, key, name, ext) => {
  // Metadata IDs preserve the upstream slug, which may differ in case from the checked-in directory.
  const sourceKey = folder === 'demo' || !key.includes('/') ? key : key.slice(0, key.lastIndexOf('/')) + '/' + name;
  return fileURLToPath(new URL('src/' + folder + '/' + sourceKey + '/' + name + '.' + ext, root));
};
function sliderRanges(key,name){
  const filename=componentFile('demo',key.split('/')[0],name+'Demo','jsx');
  const text=ts.sys.readFile(filename), result=new Map();if(!text)return result;
  const tree=ts.createSourceFile(filename,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);
  function visit(node){
    if((ts.isJsxSelfClosingElement(node)||ts.isJsxOpeningElement(node)) && node.tagName.getText(tree)==='PreviewSlider'){
      const attrs=Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(a=>[a.name.getText(tree),a.initializer?.expression?.getText(tree)??a.initializer?.text]));
      const prop=attrs.value?.match(/^(?:[a-zA-Z_$][\w$]*\.)?([a-zA-Z_$][\w$]*)$/)?.[1];
      const min=Number(attrs.min),max=Number(attrs.max),step=Number(attrs.step??1);
      if(prop&&Number.isFinite(min)&&Number.isFinite(max)&&max>min&&step>0)result.set(prop,{min,max,step});
    }ts.forEachChild(node,visit);
  }visit(tree);return result;
}

function sourceSchema(key,meta){
  const file=componentFile('ts-default',key,meta.name,'tsx'),text=ts.sys.readFile(file);
  const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true),aliases=new Map(ast.statements.filter(ts.isTypeAliasDeclaration).map(n=>[n.name.text,n.type]));
  const decl=ast.statements.filter(ts.isInterfaceDeclaration).find(n=>[meta.name+'Props','Props'].includes(n.name.text));
  const fields=[];let complete=Boolean(decl && !decl.heritageClauses),wraps=false;
  if(!decl)return {complete:false,fields,wraps};
  const defaults=['content','ts-default','tailwind','ts-tailwind'].map((folder,i)=>readSourceDefaults(componentFile(folder,key,meta.name,i%2?'tsx':'jsx'),meta.name));
  const ranges=sliderRanges(key,meta.name);
  for(const m of decl.members){
    if(!ts.isPropertySignature(m)||!m.name||!m.type){complete=false;continue}
    const k=m.name.getText(ast),v=defaults[0].get(k),missing=!m.questionToken,declared=m.type.getText(ast);
    if(k==='children' && /^(React\.)?ReactNode$/.test(declared))wraps=true;
    if(k==='children' && wraps && meta.category!=='Animations' && v===undefined){fields.push({key:k,label:'默认内容',type:'text',initial:'让想法成形'});continue;}
    let t=m.type; if(ts.isTypeReferenceNode(t))t=aliases.get(t.typeName.getText(ast))||t;
    let field;
    if(v!==undefined && defaults.every(d=>d.get(k)===v)){
      const options=ts.isUnionTypeNode(t)?t.types.map(n=>ts.isLiteralTypeNode(n)&&ts.isStringLiteral(n.literal)?n.literal.text:null):[];
      if(options.length&&options.every(x=>x!==null)&&options.includes(v))field={type:'select',options};
      else if(t.kind===ts.SyntaxKind.BooleanKeyword && typeof v==='boolean')field={type:'boolean'};
      else if(t.kind===ts.SyntaxKind.NumberKeyword && typeof v==='number' && ranges.has(k)){
        const range=ranges.get(k);if(v>=range.min&&v<=range.max)field={type:'number',...range};
      }else if(t.kind===ts.SyntaxKind.StringKeyword && typeof v==='string'){
        if(/^#[0-9a-f]{6}$/i.test(v))field={type:'color'};
        else if(/^(text|label|title|subtitle|description|placeholder|ariaLabel|buttonText|doneLabel|prefix|suffix|marqueeText)$/.test(k))field={type:'text'};
      }
    }
    if(field)fields.push({key:k,label:k,initial:v,...field});else if(missing)complete=false;
  }
  return {fields,complete,wraps};
}
async function registryItem(id) {
  const row = items.get(id);
  if (row?.type !== 'registry:component') throw Error('Missing public registry item: ' + id);
  const item = await load('public/r/' + id + '.json');
  if (item.name !== id || item.title !== row.title || item.type !== row.type) throw Error('Registry mismatch: ' + id);
  if (!Array.isArray(item.files) || item.files.some(file => !file.content || !/^[-\w./]+$/.test(file.path) || file.path.split('/').some(part => !part || part === '.' || part === '..'))) throw Error('Invalid public registry file: ' + id);
  return item;
}
function projectItem(item, entryFile) {
  const registryDependencies = item.registryDependencies || [];
  for (const dependency of registryDependencies) {
    if (!items.has(registryDependencyId(dependency))) throw Error(`Unknown registry dependency of ${item.name}: ${dependency}`);
  }
  const files = item.files.map(file => [file.path, file.content.replace(/\r\n/g, '\n')]);
  return { fingerprint: createHash('sha256').update(JSON.stringify(files)).digest('hex'),
    entry: entryFile?.path || null, dependencies: [...(item.dependencies || []), ...(item.devDependencies || [])], registryDependencies };
}
const isModule = file => file.type === 'registry:component' && /\.[jt]sx?$/.test(file.path);
const lock = Object.create(null), schemas = Object.create(null);
const sourceInfo = Object.create(null);
const labels = new Map(getComponentCatalog().map(item => [item.key, item.name]));
const visualIds = new Set();
const curated = new Set(curatedAdapters.map(adapter => adapter.sourceId));
const previewIds = [];
for (const [key, meta] of Object.entries(componentMetadata)) {
  if (new URL(meta.docsUrl).hostname !== 'reactbits.dev') throw Error('Unexpected component source: ' + key);
  const name = labels.get(key) || meta.name;
  sourceInfo[key] = {
    registryName: meta.name,
    ...(name === meta.name ? {} : { name }),
    category: meta.category,
    docsUrl: meta.docsUrl
  };
  const schema = sourceSchema(key, meta);
  schemas[key] = compactSchema(schema);
  if (curated.has(key) || (meta.category !== 'Animations' && schema.complete && schema.fields.length)) previewIds.push(key);
  const variants = {};
  for (const variant of meta.variants || VARIANTS) {
    const id = meta.name + '-' + variant;
    const item = await registryItem(id);
    if (item.title !== meta.name) throw Error('Unexpected title for ' + id);
    visualIds.add(id);
    variants[variant] = projectItem(item, item.files.find(file => isModule(file) && file.path.split('/').at(-1).split('.')[0] === meta.name));
  }
  lock[key] = variants;
}
const dependencyLock = Object.create(null);
for (const id of items.keys()) {
  if (visualIds.has(id)) continue;
  const item = await registryItem(id);
  dependencyLock[id] = { title: item.title, ...projectItem(item, item.files.find(isModule)) };
}
const generated = '// Generated by scripts/workbench-registry.mjs. Do not edit.\n';
const table = (name, rows) => 'export const '+name+' = {\n'+Object.entries(rows).map(([key,value])=>'  '+JSON.stringify(key)+': '+JSON.stringify(value)).join(',\n')+'\n};\n';
const sourceProjection =
  generated + table('registryLock', lock) + table('registrySchemas', schemas) + table('registrySourceInfo', sourceInfo);
const dependencyProjection = generated + table('registryDependencyLock', dependencyLock);
const loaders = generated + 'export const modules = {\n' + previewIds.map(key => {
  const path = '../../content/' + key + '/' + componentMetadata[key].name + '.jsx';
  return '  ' + JSON.stringify(key) + ': () => import(' + JSON.stringify(path) + ')';
}).join(',\n') + '\n};\n';
const previewEntries = generated + 'export const previewEntries = {\n' + previewIds.map(key => {
  const path = 'src/content/' + key + '/' + componentMetadata[key].name + '.jsx';
  return '  ' + JSON.stringify(key) + ': ' + JSON.stringify(path);
}).join(',\n') + '\n};\n';
for (const [name, body] of [
  ['registryLock.generated.js', sourceProjection],
  ['registryDependencyLock.generated.js', dependencyProjection],
  ['loaders.generated.js', loaders],
  ['previewEntries.generated.js', previewEntries]
]) {
  const file=new URL('src/tools/asset-wizard/'+name,root);
  if(process.argv.includes('--check')){if((await readFile(file,'utf8')).replace(/\r\n/g,'\n')!==body)throw Error('Stale registry projection: '+name)}else await writeFile(file,body);
}
const variants = Object.values(lock).reduce((n, group) => n + Object.keys(group).length, 0);
const configurable = Object.keys(lock).reduce((n, key) => n + (schemas[key].fields.length ? Object.keys(lock[key]).length : 0), 0);
console.log(`${Object.keys(lock).length} public components / ${variants} variants / ${previewIds.length} live adapters / ${configurable} configurable variants / ${Object.keys(dependencyLock).length} registry-only records`);
