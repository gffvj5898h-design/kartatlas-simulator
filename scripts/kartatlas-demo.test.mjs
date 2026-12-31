import {readFileSync as read,existsSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
const html=read('public/index.html','utf8'),sw=read('public/sw.js','utf8');
const names=readdirSync('public');
test('demo title, no original host/ads/venue links, only own racing liveries',()=>{
 assert.match(html,/<title>KARTATLAS · Демонстрация<\/title>/);
 assert.doesNotMatch(html,/Движение Автомасла|Бани Вятки|Клёпа Михайловна|Ferrari|Petronas|Red Bull|sparco|e-kart-kirov-play|Казань|Париж|Шикана|МОСКВА/i);
 assert.doesNotMatch(html,/id="(?:track|garage)(?:Kazan|Paris|Shikana)"/);
 assert.match(html,/const isKazan=false;/);assert.match(html,/const isShikana=false;/);assert.match(html,/isParis=false;/);
 const fleet=JSON.parse(html.split('const garage=')[1].split(';')[0]);assert.equal(fleet.length,6);assert.ok(fleet.every(x=>x.name.startsWith('KARTATLAS')&&x.dam&&!x.marks));
 assert.match(html,/const damMarks=\[\];/);assert.doesNotMatch(html,/const baniStandees|const venueMarkHD/);
});
test('public assets exclude old ads, soundtracks and other circuit geometry; offline cache resources exist',()=>{
 for(const a of ['kazan-v2.js','shikana.js','paris-route.js','dam-racing-atlas.png','formula-1-theme.mp3','queen-champions-chorus.mp3','club-apex.mp3','jingle-bells.mp3','welcome-dam75-kirov.webp','ekart-wordmark.webp'])assert.ok(!existsSync('public/'+a),a);
 const files=JSON.parse(sw.match(/const FILES=(\[[^\n]+?\]);/)[1]);assert.ok(files.every(f=>existsSync('public/'+f.slice(2))));assert.ok(files.includes('./kartatlas-paint.png'));
 assert.deepEqual(names.filter(n=>n.endsWith('.mp3')),['kart-rubber-squeal.mp3']);
});
test('all inline and external JavaScript parses, no extra venue selection or paid soundtrack',()=>{
 for(const m of html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new vm.Script(m[1]);
 for(const n of names.filter(n=>n.endsWith('.js')))new vm.Script(read('public/'+n,'utf8'));
});
test('built worker redirects foreign venue selectors and denies old assets and rankings',async()=>{
 const {default:worker}=await import('../dist/server/index.js');const base='https://demo.example';
 for(const q of ['?track=kazan&layout=3&width=wide','?track=paris','?track=shikana','?tourNew=1']){const r=await worker.fetch(new Request(base+'/go'+q),{});assert.equal(r.status,302);assert.equal(r.headers.get('location'),base+'/go');}
 for(const f of ['kazan-v2.js','shikana.js','paris-route.js','dam-racing-atlas.png','formula-1-theme.mp3'])assert.equal((await worker.fetch(new Request(base+'/'+f),{})).status,404);
 const r=await worker.fetch(new Request(base+'/api/leaderboard?track=kazan-v3'),{});assert.equal(r.status,400);
 assert.equal((await worker.fetch(new Request(base+'/go'),{})).status,200);
});
test('premium white number 75, dedicated paint slots and distinct competitor labels',()=>{
 const fleet=JSON.parse(html.split('const garage=')[1].split(';')[0]);assert.equal(fleet[0].raceNumber,'75');assert.equal(fleet[0].label,'KARTATLAS 75');assert.equal(fleet[0].pods,'f3f5f8');assert.equal(fleet[0].decal,7);assert.ok(fleet.slice(1).every(s=>s.decal===8&&s.raceNumber!=='75'));
 assert.match(html,/row===7\|\|row===8/);assert.match(read('public/pilots.js','utf8'),/sideOther:\[0,1024,1024,512\],noseOther:\[1024,1024,512,512\]/);
 assert.match(sw,/kartatlas-apex75-v3/);assert.match(html,/kartatlas-card-v3\.jpg/);
});
