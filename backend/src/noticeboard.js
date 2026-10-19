import { randomUUID } from 'node:crypto';
import {sharedWrite} from './shared-write.js';

export function registerNoticeboard(app,pool,{authenticate,HttpError,textField,transaction}){
  const uuid=value=>{if(typeof value!=='string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value))throw new HttpError(400,'Invalid note.');return value;};
  const select=`SELECT n.id,n.member_id AS "memberId",m.display_name AS "displayName",n.body,n.pinned,n.version,n.created_at AS "createdAt",n.updated_at AS "updatedAt",(SELECT count(*)::int FROM note_replies r WHERE r.note_id=n.id) AS "replyCount"
    FROM apartment_notes n JOIN members m ON m.id=n.member_id`;
  app.get('/noticeboard',authenticate,async(req,res)=>{
    const {rows}=await pool.query(`${select} WHERE n.apartment_id=$1 ORDER BY n.pinned DESC,n.created_at DESC,n.id DESC LIMIT 100`,[req.session.apartment.id]);
    res.json({notes:rows});
  });
  app.post('/noticeboard',authenticate,async(req,res)=>{
    const body=textField(req.body,'body','Your note',1000);const requestId=uuid(req.body.requestId);
    const note=await transaction(pool,async client=>{
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      const {rows:[existing]}=await client.query('SELECT * FROM apartment_notes WHERE member_id=$1 AND request_id=$2',[req.session.member.id,requestId]);
      if(existing){if(existing.body!==body)throw new HttpError(409,'This request already saved another note. Refresh before posting.');return (await client.query(`${select} WHERE n.id=$1`,[existing.id])).rows[0];}
      const id=randomUUID();await client.query('INSERT INTO apartment_notes (id,apartment_id,member_id,body,request_id) VALUES ($1,$2,$3,$4,$5)',[id,req.session.apartment.id,req.session.member.id,body,requestId]);
      return (await client.query(`${select} WHERE n.id=$1`,[id])).rows[0];
    });
    res.status(201).json({note});
  });
  async function owned(client,req){
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    const {rows:[note]}=await client.query('SELECT * FROM apartment_notes WHERE id=$1 AND apartment_id=$2 FOR UPDATE',[uuid(req.params.id),req.session.apartment.id]);
    if(!note)throw new HttpError(404,'This note is no longer available.');
    if(note.member_id!==req.session.member.id)throw new HttpError(403,'Only the author can change this note.');
    if(req.body?.expectedVersion!==note.version)throw new HttpError(409,'This note changed. Reopen it before saving.');
    return note;
  }
  app.patch('/noticeboard/:id',authenticate,async(req,res)=>{
    const note=await transaction(pool,async client=>{
      const old=await owned(client,req);const body=textField(req.body,'body','Your note',1000);
      await client.query('UPDATE apartment_notes SET body=$1,version=version+1,updated_at=now() WHERE id=$2',[body,old.id]);
      return (await client.query(`${select} WHERE n.id=$1`,[old.id])).rows[0];
    });res.json({note});
  });
  app.patch('/noticeboard/:id/pin',authenticate,async(req,res)=>{
    if(typeof req.body?.pinned!=='boolean')throw new HttpError(400,'Pinned must be true or false.');
    res.json(await transaction(pool,async client=>{
      const old=await owned(client,req);
      await client.query('UPDATE apartment_notes SET pinned=$1,version=version+1 WHERE id=$2',[req.body.pinned,old.id]);return {note:(await client.query(`${select} WHERE n.id=$1`,[old.id])).rows[0]};
    }));
  });
  async function visibleNote(client,req){
    const {rows:[note]}=await client.query('SELECT id FROM apartment_notes WHERE id=$1 AND apartment_id=$2',[uuid(req.params.id),req.session.apartment.id]);
    if(!note)throw new HttpError(404,'This note is no longer available.');return note;
  }
  const replySelect=`SELECT r.id,r.note_id AS "noteId",r.member_id AS "memberId",m.display_name AS "displayName",r.body,r.created_at AS "createdAt" FROM note_replies r JOIN members m ON m.id=r.member_id`;
  app.get('/noticeboard/:id/replies',authenticate,async(req,res)=>{
    res.json(await transaction(pool,async client=>{const note=await visibleNote(client,req);const {rows}=await client.query(`${replySelect} WHERE r.note_id=$1 ORDER BY r.created_at DESC,r.id DESC LIMIT 200`,[note.id]);return {replies:rows.reverse()};}));
  });
  app.post('/noticeboard/:id/replies',authenticate,async(req,res)=>{
    const body=textField(req.body,'body','Your reply',1000);
    res.status(201).json(await sharedWrite(pool,req,{HttpError,transaction},async client=>{
      const note=await visibleNote(client,req);const id=randomUUID();await client.query('INSERT INTO note_replies (id,note_id,member_id,body) VALUES ($1,$2,$3,$4)',[id,note.id,req.session.member.id,body]);return {reply:(await client.query(`${replySelect} WHERE r.id=$1`,[id])).rows[0]};
    }));
  });
  app.delete('/noticeboard/:id/replies/:replyId',authenticate,async(req,res)=>{
    await transaction(pool,async client=>{await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);await visibleNote(client,req);const {rows:[reply]}=await client.query('SELECT * FROM note_replies WHERE id=$1 AND note_id=$2 FOR UPDATE',[uuid(req.params.replyId),req.params.id]);if(!reply)throw new HttpError(404,'This reply is no longer available.');if(reply.member_id!==req.session.member.id)throw new HttpError(403,'Only the author can remove this reply.');await client.query('DELETE FROM note_replies WHERE id=$1',[reply.id]);});res.status(204).end();
  });
  app.delete('/noticeboard/:id',authenticate,async(req,res)=>{
    await transaction(pool,async client=>{const note=await owned(client,req);await client.query('DELETE FROM apartment_notes WHERE id=$1',[note.id]);});res.status(204).end();
  });
}
