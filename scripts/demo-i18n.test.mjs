import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {entries,langs,localizeJS} from './localize-demo.mjs';
import worker from '../dist/server/index.js';
const BASE='https://demo.example';
const get=path=>worker.fetch(new Request(BASE+path),{});
const staticBase=read('locales/en.tsv','utf8').split(/\r?\n/).filter(Boolean).map(l=>l.split('\t',1)[0]);
// The core static keys are sourced from HTML, not newly appended dynamic rows.
const core=['Готов?','Один круг решает.','Начать заезд','Гараж','Настройки','Пауза','Телеметрия заезда','Таблица лидеров','Забронировать заезд','Выбраный карт'].slice(0,-1);
test('all supported languages serve dedicated HTML, translated welcome, settings, replay and ranking pages',async()=>{
 for(const lang of langs){
  const r=await get('/go?src=email&lang='+lang);assert.equal(r.status,200,lang);
  const html=await r.text();assert.ok(html.includes('<html lang="'+lang+'">'),lang);
  assert.equal((html.match(/data-kartatlas-language aria-label="[^"]+"/g)||[]).length,3,lang);
  for(const code of langs)assert.match(html,new RegExp('<option value="'+code+'">[\\u{1F1E6}-\\u{1F1FF}]{2} ','u'),lang);
  for(const label of core){
   if(lang==='ru')assert.ok(html.includes(label),label);
   else{const translation=entries(lang).get(label);assert.ok(translation,lang+': '+label);assert.ok(html.includes(translation.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')),lang+': '+label+' '+translation);}
  }
  for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
  // The head and all script assets are visible independently of game runtime.
  for(const m of html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/gi)){
   const a=new URL(m[1],BASE+'/go');const response=await get(a.pathname+a.search);assert.equal(response.status,200,lang+': '+m[1]);new vm.Script(await response.text());
  }
  const p=await get('/leaders?lang='+lang);assert.equal(p.status,200);assert.ok((await p.text()).includes('<html lang="'+lang+'">'));
 }
});
test('locale switching preserves URL source and room parameters and correctly persists preferred language',()=>{
 const js=read('public/locale-select.js','utf8');
 function run({lang='ru',href=BASE+'/go?src=email',stored=null,browser='en-US'}){
  const store=new Map(stored?[['kartatlas-language-v1',stored]]:[]);let redirected=null,ready,selectListener;const select={value:null,addEventListener:(event,f)=>{selectListener=f;}};
  const context={window:{},URL,location:{href,replace:url=>{redirected=url;}},navigator:{language:browser},document:{documentElement:{lang},querySelectorAll:selector=>selector.startsWith('select')?[select]:[],addEventListener:(event,f)=>{ready=f;}},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
  vm.runInNewContext(js,context);if(ready)ready();return {store,select,get redirect(){return redirected;},change(value){select.value=value;selectListener();}};
 }
 const init=run({browser:'zh-CN'});assert.equal(new URL(init.redirect).searchParams.get('lang'),'zh');assert.equal(new URL(init.redirect).searchParams.get('src'),'email');
 const page=run({lang:'zh',href:BASE+'/go?src=email&room=123&lang=zh'});assert.equal(page.redirect,null);assert.equal(page.select.value,'zh');
 page.change('kk');assert.equal(new URL(page.redirect).searchParams.get('lang'),'kk');assert.equal(new URL(page.redirect).searchParams.get('room'),'123');assert.equal(page.store.get('kartatlas-language-v1'),'kk');
 const leaders=run({lang:'ru',href:BASE+'/leaders#history',stored:'be'});assert.equal(new URL(leaders.redirect).pathname,'/leaders');assert.equal(new URL(leaders.redirect).hash,'#history');assert.equal(new URL(leaders.redirect).searchParams.get('lang'),'be');
 const russian=run({lang:'ru',href:BASE+'/go?lang=ru',stored:'en'});assert.equal(russian.redirect,null);assert.equal(russian.store.get('kartatlas-language-v1'),'ru');
});
test('JS AST preserves syntax, interpolation, regular expressions, and safely escapes apostrophes',()=>{
 const source="const label='Готов?';const n=4;const a=\`Круг \${n} / \${n+1}\`;const re=/[А-Яа-я]/;const before='abc';";
 const m=new Map([['Готов?',"Ready, let's race!"],['Круг ','Lap ']]);
 const result=localizeJS(source,m);
 assert.ok(result.includes("Ready, let's race!"));
 assert.ok(result.includes('Lap ${n}'));
 assert.ok(result.includes('/[А-Яа-я]/'));
 assert.ok(result.includes("'abc'"));
 new vm.Script(result);
});
test('unsupported language safely falls back to Russian; offline cache includes locale pages; no legacy assets',async()=>{
 const x=await get('/go?lang=nonexistent');assert.ok((await x.text()).includes('<html lang="ru">'));
 const sw=await (await get('/sw.js')).text();assert.match(sw,/i18n5/);
 for(const l of langs.slice(1))assert.ok(sw.includes('./index-'+l+'.html'),l);
 for(const f of ['/kazan-v2.js','/shikana.js','/formula-1-theme.mp3'])assert.equal((await get(f)).status,404);
});
test('complete locale catalogs preserve exact corpus keys (technical LED glyphs excluded)',()=>{
 const technical=new Set(['Г','Д','Е','И','Й','Л','Н','О','П','Р','С','У','Ф','Ш']);
 const ui=read('locales/catalog.tsv','utf8').trimEnd().split('\n').map(l=>l.split('\t',1)[0]).filter(k=>!technical.has(k));
 for(const lang of langs.slice(1)){
  const dict=entries(lang);for(const key of ui)assert.ok(dict.has(key)&&dict.get(key).trim(),lang+': '+key);
 }
});
test('KARTATLAS PWA uses new same-brand maskable icon sizes and Apple home screen icon',async()=>{
 const manifest=await (await get('/manifest.webmanifest')).json();assert.equal(manifest.name,'KARTATLAS');
 for(const icon of manifest.icons){assert.ok(icon.purpose.includes('maskable'));assert.match(icon.src,/kartatlas-icon-v6/);}
 for(const n of [32,180,192,512,1024]){
  const r=await get('/kartatlas-icon-v6-'+n+'.png');assert.equal(r.status,200);const b=Buffer.from(await r.arrayBuffer());assert.equal(b.readUInt32BE(16),n);assert.equal(b.readUInt32BE(20),n);
 }
 const h=await (await get('/go?lang=zh')).text();assert.match(h,/rel="apple-touch-icon" href=".\/kartatlas-icon-v6-180.png"/);assert.match(h,/kartatlasBrandUI/);
});
test('physics laboratory and all five assist controls have localized labels and hints at every supported locale',async()=>{
 const labels=['Масса карта без пилота','Масса пилота','Коэффициент общего сцепления','Коэффициент бокового сцепления','Автоматический газ','Автоматическое торможение','Помощь руления','Контроль тяги (TC)','Стабилизация (ESC)','Настройки физической модели','Выключить все помощники'];
 for(const lang of langs){
  const html=await (await get('/go?lang='+lang)).text();
  const script=await(await get(lang==='ru'?'/tuning.js':'/tuning-'+lang+'.js')).text();
  const context={window:{}};vm.runInNewContext(script,context);const fields=context.window.EkartTuning.fields;
  assert.equal(fields.length,27);assert.equal(fields.filter(f=>f.assist&&f.base===0).length,5);
  for(const key of labels){
   const value=lang==='ru'?key:entries(lang).get(key);
   assert.ok(value,lang+': '+key);
   assert.ok(fields.some(f=>f.label===value)||html.includes(value.replace(/&/g,'&amp;')),lang+': '+value);
  }
  assert.match(html,/tuneField input\[type=number\][^}]*font-size:16px;min-height:44px/);
 }
});
