import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('seven high-contrast team liveries retain 2048×4096 atlas dimensions, numbers and tail decals',()=>{
 const png=readFileSync('public/livery-atlas.png');
 assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),4096);assert.equal(png[25],6);
 const html=readFileSync('public/index.html','utf8');
 for(const [id,n,sponsor] of [['petronas','63','adidas'],['rosso','16','HP'],['bull','3','Ford'],['mclaren','4','Mastercard'],['aston','14','BOSS'],['alpine','43','eToro'],['williams','23','Atlassian']]){
  const row=html.split('\n').find(l=>l.includes("{id:'"+id+"',"));
  assert.ok(row?.includes("raceNumber:'"+n+"'")&&row.includes(sponsor),id);
 }
 assert.match(html,/else if\(skin\.decal!=null\)\{[\s\S]*?decalCoord\(skin\.decal,'side',0,c1/);
});
