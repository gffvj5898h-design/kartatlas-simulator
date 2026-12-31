/** D1-shaped adapter for isolated future integration. Only local SQL tests
 * have used it; do not attach to production DB, run schema or link a route. */
import {SQL,encodeRoom} from './sql.mjs';
export class D1RoomStore{
 constructor(db){if(typeof db?.prepare!=='function')throw Error('D1 binding required');this.db=db;this.reads=0;this.writes=0;this.conflicts=0;this.maxBytes=0;}
 async create(code,state){
  const s=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,new TextEncoder().encode(s).length);
  const r=await this.db.prepare(SQL.insert).bind(code,s).run();
  if(!r.success||r.meta?.changes!==1)throw Error('could not create stored room');
  this.writes++;return 0;
 }
 async read(code){
  const r=await this.db.prepare(SQL.get).bind(code).first();this.reads++;
  return r?{rev:r.rev,state:JSON.parse(r.state),...(r.retentionFloor!=null?{retentionFloor:r.retentionFloor}:{}),...(r.budgetFloor!=null?{budgetFloor:r.budgetFloor}:{})}:null;
 }
 async cas(code,rev,state){
  const s=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,new TextEncoder().encode(s).length);
  const r=await this.db.prepare(SQL.cas).bind(s,code,rev).run();
  if(!r.success||![0,1].includes(r.meta?.changes))throw Error('room update failed');
  if(r.meta.changes===1){this.writes++;return true;}this.conflicts++;return false;
 }
 async createRetained(code,state,q,now){
  const data=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,new TextEncoder().encode(data).length);
  const r=await this.db.prepare(SQL.createRetained).bind(code,data,q.roomCap,now,q.activeCap,now-q.createWindowMs,q.createCap,state.retention.policy,now).run();
  if(!r.success||r.meta?.changes!==1)throw Error('room capacity exceeded');
  this.writes++;return 0;
 }
 async casRetained(code,rev,state,raceId,policy,now){
  const data=encodeRoom(state);this.maxBytes=Math.max(this.maxBytes,new TextEncoder().encode(data).length);
  const r=await this.db.prepare(SQL.casRetained).bind(data,code,rev,raceId,policy,now,policy,now).run();
  if(!r.success||![0,1].includes(r.meta?.changes))throw Error('room update failed');
  if(r.meta.changes===1){this.writes++;return true;}this.conflicts++;return false;
 }
 async advanceBudgetClock(now){
  const day=Math.floor(now/86400000),r=await this.db.prepare(SQL.advanceBudgetDay).bind(day,day).run();
  if(!r.success||![0,1].includes(r.meta?.changes))throw Error('daily budget clock update failed');
  const lock=await this.db.prepare(SQL.readBudgetDay).bind(1).first();if(lock&&lock.utc_day>day)throw Error('daily budget clock rollback');
  return r.meta.changes===1;
 }
 async dueRetained(policy,now,limit){
  const r=await this.db.prepare(SQL.dueRetained).bind(policy,now,now,limit).all();this.reads++;
  if(!r.success||!Array.isArray(r.results))throw Error('room cleanup query failed');return r.results;
 }
 async deleteRetained(row,policy,now){
  const r=await this.db.prepare(SQL.deleteRetained).bind(row.code,row.rev,row.raceId,policy,now,now).run();
  if(!r.success||![0,1].includes(r.meta?.changes))throw Error('room cleanup failed');
  if(r.meta.changes===1){this.writes++;return true;}this.conflicts++;return false;
 }
}
