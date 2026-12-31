import {readFile,readdir,writeFile,mkdir,rm,copyFile,cp} from 'node:fs/promises';
import {generateLocales} from './localize-demo.mjs';
const assets={},files={};
for(const name of (await readdir('public')).sort()){
 if(!/^[a-z0-9._-]+\.(?:png|webp|jpg|mp3|webmanifest|js|html)$/.test(name))throw Error('Unexpected public asset: '+name);
 files[name]=await readFile('public/'+name);
 assets[name]=files[name].toString('base64');
}
const localized=generateLocales(files);
for(const [name,data] of Object.entries(localized))assets[name]=data.toString('base64');
assets['sw.js']=Buffer.from(files['sw.js'].toString().replace('const I18N_FILES=[];','const I18N_FILES='+JSON.stringify(Object.keys(localized).map(name=>'./'+name))+';')).toString('base64');
await rm('dist',{recursive:true,force:true});
await mkdir('dist/server',{recursive:true});await cp('drizzle','dist/drizzle',{recursive:true});
await writeFile('dist/server/index.js','const assets='+JSON.stringify(assets)+';\n'+await readFile('worker/index.js','utf8')+'\n'+await readFile('worker/online-http.js','utf8')+'\n'+await readFile('worker/contact-verified.js','utf8')+'\n'+await readFile('worker/club-funnel.js','utf8')+'\n'+await readFile('worker/campaign-ids.js','utf8')+'\n'+await readFile('worker/campaign-analytics.js','utf8'));
