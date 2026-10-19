import { createHash } from 'node:crypto';

export function validId(value,HttpError){
  if(typeof value!=='string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value))throw new HttpError(400,'Invalid record.');
  return value;
}

// Save the response and the mutation together. A retry also works after the
// original entity has since been edited or deleted.
export async function sharedWrite(pool,req,{HttpError,transaction},work,{optional=false}={}){
  const requestId=req.body?.requestId===undefined && optional?null:validId(req.body?.requestId,HttpError);
  const hash=createHash('sha256').update(JSON.stringify({path:req.path,body:req.body})).digest('hex');
  return transaction(pool,async client=>{
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    if(requestId){
      const {rows:[saved]}=await client.query('SELECT * FROM financial_requests WHERE member_id=$1 AND request_id=$2',[req.session.member.id,requestId]);
      if(saved){if(saved.payload_hash!==hash)throw new HttpError(409,'This request already saved different information. Refresh before trying again.');return saved.response;}
    }
    const result=await work(client);
    if(requestId)await client.query('INSERT INTO financial_requests VALUES ($1,$2,$3,201,$4)',[req.session.member.id,requestId,hash,JSON.stringify(result)]);
    return result;
  });
}
