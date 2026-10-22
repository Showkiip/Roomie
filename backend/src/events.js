import { randomUUID } from 'node:crypto';
import { dateOnly } from './recurrence.js';
import { sharedWrite, validId } from './shared-write.js';

export function registerEvents(app,pool,deps){
  const {authenticate,HttpError,textField,transaction,today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague'}).format(new Date())}=deps;
  const fail=(status,message)=>{throw new HttpError(status,message);};
  const select=`SELECT e.id,e.title,e.description,to_char(e.event_date,'YYYY-MM-DD') AS "date",e.event_time AS "time",e.location,e.created_by AS "createdBy",e.version,
    COALESCE((SELECT json_agg(json_build_object('memberId',r.member_id,'response',r.response) ORDER BY r.member_id) FROM event_responses r WHERE r.event_id=e.id),'[]') AS responses FROM household_events e`;
  function fields(body){
    const title=textField(body,'title','Plan title',120);
    if(!dateOnly(body.date))fail(400,'Choose a valid calendar date.');
    const optional=(key,max)=>body[key]===undefined?'':typeof body[key]==='string' && body[key].trim().length<=max?body[key].trim():fail(400,`Keep ${key} to ${max} characters.`);
    const time=optional('time',5);
    if(time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fail(400,'Enter a time as HH:mm, such as 18:30.');
    return [title,optional('description',1000),body.date,time,optional('location',160)];
  }
  async function find(client,req,owner=false){
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    const {rows:[event]}=await client.query('SELECT * FROM household_events WHERE id=$1 AND apartment_id=$2 FOR UPDATE',[validId(req.params.id,HttpError),req.session.apartment.id]);
    if(!event)fail(404,'This household plan is no longer available.');
    if(owner){if(event.created_by!==req.session.member.id)fail(403,'Only the creator can edit or delete this plan.');if(req.body?.expectedVersion!==event.version)fail(409,'This plan changed. Reopen it before saving.');}return event;
  }
  app.get('/events',authenticate,async(req,res)=>{
    if(req.query.month!==undefined){
      const month=req.query.month;
      if(typeof month!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000-'))fail(400,'Choose a month as YYYY-MM.');
      const {rows}=await pool.query(`${select} WHERE e.apartment_id=$1 AND e.event_date >= $2::date AND e.event_date < ($2::date + interval '1 month') ORDER BY e.event_date,e.event_time,e.id`,[req.session.apartment.id,`${month}-01`]);
      return res.json({month,events:rows});
    }
    const {rows}=await pool.query(`${select} WHERE e.apartment_id=$1 ORDER BY (e.event_date<$2::date),CASE WHEN e.event_date >= $2::date THEN e.event_date END,CASE WHEN e.event_date < $2::date THEN e.event_date END DESC,e.event_time,e.id LIMIT 200`,[req.session.apartment.id,today()]);res.json({events:rows});
  });
  app.post('/events',authenticate,async(req,res)=>{
    const values=fields(req.body);
    res.status(201).json(await sharedWrite(pool,req,deps,async client=>{
      const id=randomUUID();await client.query('INSERT INTO household_events (id,apartment_id,created_by,title,description,event_date,event_time,location) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',[id,req.session.apartment.id,req.session.member.id,...values]);
      return {event:(await client.query(`${select} WHERE e.id=$1`,[id])).rows[0]};
    }));
  });
  app.patch('/events/:id',authenticate,async(req,res)=>{
    const values=fields(req.body);
    res.json(await transaction(pool,async client=>{const event=await find(client,req,true);await client.query('UPDATE household_events SET title=$1,description=$2,event_date=$3,event_time=$4,location=$5,version=version+1 WHERE id=$6',[...values,event.id]);return {event:(await client.query(`${select} WHERE e.id=$1`,[event.id])).rows[0]};}));
  });
  app.patch('/events/:id/response',authenticate,async(req,res)=>{
    if(!['going','maybe','declined'].includes(req.body?.response))fail(400,'Choose going, maybe or declined.');
    res.json(await transaction(pool,async client=>{const event=await find(client,req);await client.query('INSERT INTO event_responses (event_id,member_id,response) VALUES ($1,$2,$3) ON CONFLICT(event_id,member_id) DO UPDATE SET response=excluded.response',[event.id,req.session.member.id,req.body.response]);return {saved:true};}));
  });
  app.delete('/events/:id',authenticate,async(req,res)=>{await transaction(pool,async client=>{const event=await find(client,req,true);await client.query('DELETE FROM household_events WHERE id=$1',[event.id]);});res.status(204).end();});
}
