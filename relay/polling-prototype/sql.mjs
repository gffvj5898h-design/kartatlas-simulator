export const SQL=Object.freeze({
 schema:`CREATE TABLE IF NOT EXISTS contact_poll_prototype (code TEXT PRIMARY KEY, rev INTEGER NOT NULL, state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS contact_poll_retention_floor (policy TEXT PRIMARY KEY, floor INTEGER NOT NULL);
 CREATE TRIGGER IF NOT EXISTS contact_poll_retention_reclaimed AFTER DELETE ON contact_poll_prototype
 WHEN json_extract(OLD.state,'$.retention.policy') IS NOT NULL
 BEGIN
 INSERT INTO contact_poll_retention_floor(policy,floor) VALUES(json_extract(OLD.state,'$.retention.policy'),json_extract(OLD.state,'$.retention.purgeAfter'))
 ON CONFLICT(policy) DO UPDATE SET floor=MAX(floor,excluded.floor);
 END;
 -- Optional isolated daily reservation mode: a single successful room creation
 -- conservatively reserves the entire possible write budget for each UTC day
 -- that its hard lifetime touches. No durable counter write per accepted tick.
 CREATE TABLE IF NOT EXISTS contact_poll_budget_lock (id INTEGER PRIMARY KEY CHECK(id=1), utc_day INTEGER NOT NULL, daily_units INTEGER NOT NULL, max_mutations INTEGER NOT NULL, min_start_remaining INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS contact_poll_daily_reservations (utc_day INTEGER PRIMARY KEY, reserved INTEGER NOT NULL CHECK(reserved>=0));
 CREATE TRIGGER IF NOT EXISTS contact_poll_budget_admit AFTER INSERT ON contact_poll_prototype
 WHEN json_extract(NEW.state,'$.retention.budget') IS NOT NULL OR EXISTS(SELECT 1 FROM contact_poll_budget_lock WHERE id=1)
 BEGIN
 SELECT CASE WHEN json_extract(NEW.state,'$.retention.budget.version') IS NOT 1
 OR EXISTS(SELECT 1 FROM contact_poll_prototype WHERE json_extract(state,'$.retention.budget') IS NULL)
 OR json_type(NEW.state,'$.retention.budget.day') IS NOT 'integer'
 OR json_type(NEW.state,'$.retention.budget.lastDay') IS NOT 'integer'
 OR json_type(NEW.state,'$.retention.budget.dailyUnits') IS NOT 'integer'
 OR json_type(NEW.state,'$.retention.budget.maxMutations') IS NOT 'integer'
 OR json_type(NEW.state,'$.retention.budget.minStartRemaining') IS NOT 'integer'
 OR json_type(NEW.state,'$.retention.budget.units') IS NOT 'integer'
 OR NEW.rev<>0 OR json_type(NEW.state,'$.retention.createdAt') IS NOT 'integer'
 OR json_extract(NEW.state,'$.retention.budget.day')<>CAST(json_extract(NEW.state,'$.retention.createdAt')/86400000 AS INTEGER)
 OR json_extract(NEW.state,'$.retention.budget.lastDay') NOT BETWEEN json_extract(NEW.state,'$.retention.budget.day') AND json_extract(NEW.state,'$.retention.budget.day')+1
 OR json_extract(NEW.state,'$.retention.budget.dailyUnits') NOT BETWEEN 17 AND 80000
 OR json_extract(NEW.state,'$.retention.budget.minStartRemaining') NOT BETWEEN 1 AND json_extract(NEW.state,'$.retention.budget.maxMutations')
 OR json_extract(NEW.state,'$.retention.budget.maxMutations')<1
 OR json_extract(NEW.state,'$.retention.budget.units')<>json_extract(NEW.state,'$.retention.budget.maxMutations')+16
 OR json_extract(NEW.state,'$.retention.budget.units')>json_extract(NEW.state,'$.retention.budget.dailyUnits')
 THEN RAISE(ABORT,'daily budget mode mismatch') END;
 INSERT INTO contact_poll_budget_lock(id,utc_day,daily_units,max_mutations,min_start_remaining)
 VALUES(1,json_extract(NEW.state,'$.retention.budget.day'),json_extract(NEW.state,'$.retention.budget.dailyUnits'),json_extract(NEW.state,'$.retention.budget.maxMutations'),json_extract(NEW.state,'$.retention.budget.minStartRemaining'))
 ON CONFLICT(id) DO UPDATE SET utc_day=excluded.utc_day
 WHERE utc_day<=excluded.utc_day AND daily_units=excluded.daily_units AND max_mutations=excluded.max_mutations AND min_start_remaining=excluded.min_start_remaining;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'daily budget clock or policy mismatch') END;
 INSERT INTO contact_poll_daily_reservations(utc_day,reserved)
 VALUES(json_extract(NEW.state,'$.retention.budget.day'),json_extract(NEW.state,'$.retention.budget.units'))
 ON CONFLICT(utc_day) DO UPDATE SET reserved=reserved+excluded.reserved
 WHERE reserved<=json_extract(NEW.state,'$.retention.budget.dailyUnits')-excluded.reserved;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'daily room budget exceeded') END;
 INSERT INTO contact_poll_daily_reservations(utc_day,reserved)
 SELECT json_extract(NEW.state,'$.retention.budget.lastDay'),json_extract(NEW.state,'$.retention.budget.units')
 WHERE json_extract(NEW.state,'$.retention.budget.lastDay')>json_extract(NEW.state,'$.retention.budget.day')
 ON CONFLICT(utc_day) DO UPDATE SET reserved=reserved+excluded.reserved
 WHERE reserved<=json_extract(NEW.state,'$.retention.budget.dailyUnits')-excluded.reserved;
 SELECT CASE WHEN json_extract(NEW.state,'$.retention.budget.lastDay')>json_extract(NEW.state,'$.retention.budget.day') AND changes()<>1 THEN RAISE(ABORT,'daily room budget exceeded') END;
 END;
 CREATE TRIGGER IF NOT EXISTS contact_poll_budget_mutate BEFORE UPDATE ON contact_poll_prototype
 WHEN json_extract(OLD.state,'$.retention.budget') IS NOT NULL OR EXISTS(SELECT 1 FROM contact_poll_budget_lock WHERE id=1)
 BEGIN
 SELECT CASE WHEN json_extract(OLD.state,'$.retention.budget.version') IS NOT 1
 OR json_extract(NEW.state,'$.retention.budget') IS NOT json_extract(OLD.state,'$.retention.budget')
 OR json_extract(NEW.state,'$.retention.policy') IS NOT json_extract(OLD.state,'$.retention.policy')
 OR json_extract(NEW.state,'$.raceId') IS NOT json_extract(OLD.state,'$.raceId')
 OR json_extract(NEW.state,'$.retention.createdAt') IS NOT json_extract(OLD.state,'$.retention.createdAt')
 OR json_type(NEW.state,'$.retention.lastAt') IS NOT 'integer'
 OR json_extract(NEW.state,'$.retention.lastAt')<json_extract(OLD.state,'$.retention.lastAt')
 OR CAST(json_extract(NEW.state,'$.retention.lastAt')/86400000 AS INTEGER)<(SELECT utc_day FROM contact_poll_budget_lock WHERE id=1)
 OR CAST(json_extract(NEW.state,'$.retention.lastAt')/86400000 AS INTEGER)>json_extract(OLD.state,'$.retention.budget.lastDay')
 THEN RAISE(ABORT,'daily budget mode mismatch') END;
 SELECT CASE WHEN NEW.rev<>OLD.rev+1 OR NEW.rev>json_extract(OLD.state,'$.retention.budget.maxMutations') THEN RAISE(ABORT,'room mutation budget exhausted') END;
 END;
 CREATE TRIGGER IF NOT EXISTS contact_poll_budget_day AFTER UPDATE ON contact_poll_prototype
 WHEN json_extract(NEW.state,'$.retention.budget') IS NOT NULL
 AND CAST(json_extract(NEW.state,'$.retention.lastAt')/86400000 AS INTEGER)>(SELECT utc_day FROM contact_poll_budget_lock WHERE id=1)
 BEGIN
 UPDATE contact_poll_budget_lock SET utc_day=CAST(json_extract(NEW.state,'$.retention.lastAt')/86400000 AS INTEGER) WHERE id=1;
 END;`,
 insert:'INSERT INTO contact_poll_prototype(code,rev,state) VALUES(?,0,?)',
 get:`SELECT rev,state,(SELECT floor FROM contact_poll_retention_floor WHERE policy=json_extract(contact_poll_prototype.state,'$.retention.policy')) AS retentionFloor,(SELECT utc_day FROM contact_poll_budget_lock WHERE id=1) AS budgetFloor FROM contact_poll_prototype WHERE code=?`,
 cas:'UPDATE contact_poll_prototype SET rev=rev+1,state=? WHERE code=? AND rev=?',
 // Bounded write admission is a single SQLite/D1 statement. Capacity
 // includes expired-but-not-yet-swept rows; no count-then-insert race.
 createRetained:`INSERT INTO contact_poll_prototype(code,rev,state) SELECT ?,0,?
 WHERE (SELECT count(*) FROM contact_poll_prototype) < ?
 AND (SELECT count(*) FROM contact_poll_prototype WHERE COALESCE(json_extract(state,'$.retention.expiresAt'),9007199254740991)>?) < ?
 AND (SELECT count(*) FROM contact_poll_prototype WHERE json_extract(state,'$.retention.createdAt')>?) < ?
 AND COALESCE((SELECT floor FROM contact_poll_retention_floor WHERE policy=?),0)<=?`,
 casRetained:`UPDATE contact_poll_prototype SET rev=rev+1,state=? WHERE code=? AND rev=?
 AND json_extract(state,'$.raceId')=? AND json_extract(state,'$.retention.policy')=?
 AND json_extract(state,'$.retention.expiresAt')>?
 AND COALESCE((SELECT floor FROM contact_poll_retention_floor WHERE policy=?),0)<=?`,
 dueRetained:`SELECT code,rev,json_extract(state,'$.raceId') AS raceId FROM contact_poll_prototype
 WHERE json_extract(state,'$.retention.policy')=? AND json_extract(state,'$.retention.purgeAfter')<=?
 AND COALESCE((SELECT utc_day FROM contact_poll_budget_lock WHERE id=1),0)<=CAST(?/86400000 AS INTEGER)
 ORDER BY json_extract(state,'$.retention.purgeAfter'),code LIMIT ?`,
 deleteRetained:`DELETE FROM contact_poll_prototype WHERE code=? AND rev=? AND json_extract(state,'$.raceId')=?
 AND json_extract(state,'$.retention.policy')=? AND json_extract(state,'$.retention.purgeAfter')<=?
 AND COALESCE((SELECT utc_day FROM contact_poll_budget_lock WHERE id=1),0)<=CAST(?/86400000 AS INTEGER)`,
 advanceBudgetDay:'UPDATE contact_poll_budget_lock SET utc_day=? WHERE id=1 AND utc_day<?',
 readBudgetDay:'SELECT utc_day FROM contact_poll_budget_lock WHERE id=?'
});
export function encodeRoom(state){
 const s=JSON.stringify(state);
 if(new TextEncoder().encode(s).length>100000)throw Error('stored room too large');
 return s;
}
