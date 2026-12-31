import {parse} from './vendor/acorn.mjs';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
export const langs=['ru','en','zh','kk','uz','be','hy','az','ky','tg'];
const human=/[А-Яа-яЁё]/u;
const htmlAttr=/\b(title|aria-label|alt|placeholder|content|label)=(["'])(.*?)\2/gs;
const segments=/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[^]*?-->|<[^>]*>|[^<]+/gi;
const escAttr=(s,quote)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(quote==='"'?/"/g:/'/g,quote==='"'?'&quot;':'&#39;');
const escText=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function entries(lang,dir='locales'){
 const m=new Map();
 if(lang==='ru')return m;
 const files=[dir+'/'+lang+'.tsv',dir+'/'+lang+'.auto.tsv'];
 for(const file of files.reverse()){
  if(!existsSync(file))continue;
  for(const [i,line] of readFileSync(file,'utf8').split(/\r?\n/).entries()){
   if(!line)continue;
   const n=line.indexOf('\t'); if(n<1||!line.slice(n+1))throw Error(file+':'+(i+1)+' malformed');
   m.set(line.slice(0,n),line.slice(n+1));
  }
 }
 return m;
}
function visit(n,cb){
 if(!n||typeof n!=='object')return;
 if(typeof n.type==='string')cb(n);
 if(Array.isArray(n)){for(const x of n)visit(x,cb);return;}
 for(const [k,v] of Object.entries(n))if(k!=='loc'&&k!=='range'&&typeof v==='object')visit(v,cb);
}
const fieldCache=new Map();
export function jsFields(source){
 if(fieldCache.has(source))return fieldCache.get(source);
 const out=[];
 let ast;try{ast=parse(source,{ecmaVersion:'latest',sourceType:'script',allowHashBang:true});}catch{ast=parse(source,{ecmaVersion:'latest',sourceType:'module',allowHashBang:true});}
 visit(ast,n=>{
  if(n.type==='Literal'&&typeof n.value==='string'&&human.test(n.value))out.push({start:n.start,end:n.end,raw:source.slice(n.start+1,n.end-1),value:n.value,kind:'literal'});
  if(n.type==='TemplateElement'&&human.test(n.value.raw))out.push({start:n.start,end:n.end,raw:n.value.raw,value:n.value.cooked??n.value.raw,kind:'template'});
 });
 fieldCache.set(source,out);
 return out;
}
function preserveSpaces(raw,translated){
 const leading=raw.match(/^\s*/u)[0],trailing=raw.match(/\s*$/u)[0];
 return leading+translated.trim()+trailing;
}
function get(m,raw,value=raw){
 if(!human.test(raw))return raw;
 if(m.has(raw))return m.get(raw);
 if(m.has(value))return m.get(value);
 if(m.has(raw.trim()))return preserveSpaces(raw,m.get(raw.trim()));
 if(m.has(value.trim()))return preserveSpaces(raw,m.get(value.trim()));
 return null;
}
function fragments(m,raw){
 const exact=get(m,raw);
 if(exact!==null)return exact;
 // Only split known markup and explicit newlines; never translate IDs/attributes or code.
 if(/<\/?[a-z][^>]*>|\\n/u.test(raw)){
  return raw.split(/(<\/?[a-z][^>]*>|\\n)/gi).map(s=>s.startsWith('<')||s==='\\n'?s:(get(m,s)??s)).join('');
 }
 return raw;
}
export function localizeJS(source,m,verify=true){
 const edits=[];
 for(const node of jsFields(source)){
  const translated=fragments(m,node.raw);
  if(translated===node.raw)continue;
  // Dictionary is exact source spelling, with literal escaped newlines; output field has the
  // same decoded newlines. JSON encoding avoids apostrophe or quotation syntax failures.
  const cooked=translated.replace(/\\n/g,'\n').replace(/\\r/g,'\r').replace(/\\t/g,'\t');
  const next=node.kind==='literal'?JSON.stringify(cooked):translated.replace(/(?<!\\)`/g,'\\`').replace(/(?<!\\)\$\{/g,'\\${');
  edits.push([node.start,node.end,next]);
 }
 for(const [start,end,next] of edits.sort((a,b)=>b[0]-a[0]))source=source.slice(0,start)+next+source.slice(end);
 // Parse the finished JS too: generated translations cannot introduce execution.
 if(verify)parse(source,{ecmaVersion:'latest',sourceType:'script',allowHashBang:true});
 return source;
}
function tagTranslate(tag,m){
 return tag.replace(htmlAttr,(all,k,q,v)=>{
  const next=get(m,v);
  return next===null||next===v?all:k+'='+q+escAttr(next,q)+q;
 });
}
export function localizeHTML(html,lang,m,localizedScripts,verify=true){
 if(lang==='ru')return html;
 html=html.replace(segments,seg=>{
  if(/^<script\b/i.test(seg)){
   return seg.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/i,(_,open,body,close)=>{
    const tagged=open.replace(/\bsrc=(["'])([^"']+)\1/i,(all,q,url)=>{
     const bare=url.replace(/^\.\//,'').split('?')[0];return localizedScripts.has(bare)?'src='+q+(url.startsWith('./')?'./':'')+bare.replace(/\.js$/,'-'+lang+'.js')+q:all;
    });
    return tagged+(body.trim()?localizeJS(body,m,verify):body)+close;
   });
  }
  if(/^<style\b|^<!--/i.test(seg))return seg;
  if(seg.startsWith('<'))return tagTranslate(seg,m);
  const next=get(m,seg);
  return next!==null&&next!==seg?escText(next):seg;
 });
 return html.replace(/<html lang="ru">/,'<html lang="'+lang+'">').replace('<script src="/locale-select.js"></script>','<script src="/locale-'+lang+'.js"></script><script src="/locale-select.js"></script>');
}
export function generateLocales(files,{verify=true}={}){
 const result={};const names=new Set(Object.keys(files).filter(name=>name.endsWith('.js')&&name!=='sw.js'&&name!=='locale-select.js'&&name!=='lap-tv.js'&&human.test(files[name].toString())));
 for(const lang of langs.slice(1)){
  const m=entries(lang);
  if(!m.size)continue;
  for(const name of names)result[name.replace(/\.js$/,'-'+lang+'.js')]=Buffer.from(localizeJS(files[name].toString(),m,verify));
  for(const name of ['index.html','leaders.html'])result[name.replace(/\.html$/,'-'+lang+'.html')]=Buffer.from(localizeHTML(files[name].toString(),lang,m,names,verify));
  // Only runtime server errors are translated here, not nickname/club values or network protocol.
  const server=new Set();
  for(const n of readdirSync('worker').filter(n=>n.endsWith('.js'))){
   const code=readFileSync('worker/'+n,'utf8');
   try{for(const f of jsFields(code))server.add(f.value);}catch{}
  }
  const dict={};for(const k of server){const v=get(m,k,k);if(v&&v!==k)dict[k]=v;}
  result['locale-'+lang+'.js']=Buffer.from('window.KartatlasServerMessages='+JSON.stringify(dict)+';');
 }
 return result;
}
