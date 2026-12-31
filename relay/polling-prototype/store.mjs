/** Real SQLite CAS with independent connections, modeling the D1-compatible
 * SQL operation. Not a real D1 binding, production schema, or public endpoint. */
import {DatabaseSync} from 'node:sqlite';
import {SQL,encodeRoom} from './sql.mjs';
export {SQL};
export class SqliteRoomStore{
 constructor(path){
  this.db=new DatabaseSync(path);this.db.exec(SQL.schema);
  this.reads=0;this.writes=0;this.conflicts=0;this.maxBytes=0;
 }
 create(code,state){const s=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,Buffer.byteLength(s));this.db.prepare(SQL.insert).run(code,s);this.writes++;return 0;}
 async read(code){this.reads++;const r=this.db.prepare(SQL.get).get(code);return r?{rev:r.rev,state:JSON.parse(r.state),...(r.retentionFloor!=null?{retentionFloor:r.retentionFloor}:{}),...(r.budgetFloor!=null?{budgetFloor:r.budgetFloor}:{})}:null;}
 async cas(code,rev,state){
  const s=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,Buffer.byteLength(s));const changed=this.db.prepare(SQL.cas).run(s,code,rev).changes===1;
  if(changed)this.writes++;else this.conflicts++;return changed;
 }
 async createRetained(code,state,q,now){
  const data=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,Buffer.byteLength(data));
  if(this.db.prepare(SQL.createRetained).run(code,data,q.roomCap,now,q.activeCap,now-q.createWindowMs,q.createCap,state.retention.policy,now).changes!==1)throw Error('room capacity exceeded');
  this.writes++;return 0;
 }
 async casRetained(code,rev,state,raceId,policy,now){
  const data=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,Buffer.byteLength(data));
  const ok=this.db.prepare(SQL.casRetained).run(data,code,rev,raceId,policy,now,policy,now).changes===1;
  if(ok)this.writes++;else this.conflicts++;return ok;
 }
 async advanceBudgetClock(now){
  const day=Math.floor(now/86400000),r=this.db.prepare(SQL.advanceBudgetDay).run(day,day),lock=this.db.prepare(SQL.readBudgetDay).get(1);
  if(lock&&lock.utc_day>day)throw Error('daily budget clock rollback');
  return r.changes===1;
 }
 async dueRetained(policy,now,limit){this.reads++;return this.db.prepare(SQL.dueRetained).all(policy,now,now,limit);}
 async deleteRetained(row,policy,now){
  const ok=this.db.prepare(SQL.deleteRetained).run(row.code,row.rev,row.raceId,policy,now,now).changes===1;
  if(ok)this.writes++;else this.conflicts++;return ok;
 }
 close(){this.db.close();}
}
