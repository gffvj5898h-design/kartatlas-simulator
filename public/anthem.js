// Standalone source distribution: no bundled music. Optional local audio never uploads.
(()=>{'use strict';let fileUrl=null,enabled=false,audio=null;const by=id=>document.getElementById(id);
function stop(){if(audio){audio.pause();audio.currentTime=0}}
function release(){stop();if(fileUrl)URL.revokeObjectURL(fileUrl);fileUrl=null;audio=null;}
function select(mode){if(mode!=='finish')stop();else if(enabled&&audio)audio.play().catch(()=>{});}
function setEnabled(value){enabled=!!value;if(!enabled)stop();}
function welcome(){return undefined;}
window.EkartAnthem={select,setEnabled,welcome};
const input=by('queenInput'),replace=by('queenReplace'),remove=by('queenRemove'),play=by('queenPlay');
if(replace&&input)replace.addEventListener('click',()=>input.click());
if(input)input.addEventListener('change',()=>{release();const file=input.files?.[0];if(!file)return;fileUrl=URL.createObjectURL(file);audio=new Audio(fileUrl);if(by('queenTrack'))by('queenTrack').textContent=file.name;if(remove)remove.hidden=false;});
if(play)play.addEventListener('click',()=>{if(audio)audio.play().catch(()=>{});});
if(remove)remove.addEventListener('click',()=>{release();remove.hidden=true;if(input)input.value='';if(by('queenTrack'))by('queenTrack').textContent='No bundled music';});
window.addEventListener('pagehide',release);
})();
