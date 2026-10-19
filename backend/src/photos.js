import {randomUUID} from 'node:crypto';
import {validId} from './shared-write.js';

export function registerPhotos(app,pool,{authenticate,HttpError,transaction}){
  const types={shopping:{table:'shopping_items',column:'shopping_item_id'},expense:{table:'expenses',column:'expense_id'},personal:{table:'personal_expenses',column:'personal_expense_id'}};
  async function parent(client,req,writing=false){
    const type=Object.hasOwn(types,req.params.type)?types[req.params.type]:null;if(!type)throw new HttpError(400,'Choose a shopping item or expense photo.');
    const id=validId(req.params.id,HttpError);
    const {rows:[row]}=await client.query(`SELECT * FROM ${type.table} WHERE id=$1 AND ${req.params.type==='personal'?'member_id':'apartment_id'}=$2${writing?' FOR UPDATE':''}`,[id,req.params.type==='personal'?req.session.member.id:req.session.apartment.id]);
    if(!row)throw new HttpError(404,'This item is no longer available.');
    if(writing && req.params.type==='expense' && row.created_by!==req.session.member.id)throw new HttpError(403,'Only the expense creator can change its photo.');
    return {column:type.column,id};
  }
  function photo(value){
    if(typeof value!=='string' || value.length>1025000)throw new HttpError(400,'Use a photo under 750 KB.');
    const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if(!match)throw new HttpError(400,'Choose a JPEG, PNG or WebP photo.');
    const bytes=Buffer.from(match[2],'base64');
    const valid=match[1]==='image/jpeg'?bytes[0]===255 && bytes[1]===216 && bytes[2]===255:match[1]==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP';
    if(!valid || bytes.length>768000 || bytes.length<12 || bytes.toString('base64')!==match[2])throw new HttpError(400,'Use a valid photo under 750 KB.');
    return {bytes,mime:match[1]};
  }
  app.get('/attachments/:type/:id',authenticate,async(req,res)=>{
    const p=await parent(pool,req);const {rows:[row]}=await pool.query(`SELECT * FROM household_photos WHERE ${p.column}=$1`,[p.id]);res.json({image:row?.image?`data:${row.mime_type};base64,${row.image.toString('base64')}`:null,version:row?.version??0});
  });
  app.patch('/attachments/:type/:id',authenticate,async(req,res)=>{
    const image=req.body?.image===null?null:photo(req.body?.image);
    res.json(await transaction(pool,async client=>{
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      const p=await parent(client,req,true);
      const {rows:[old]}=await client.query(`SELECT id,version FROM household_photos WHERE ${p.column}=$1 FOR UPDATE`,[p.id]);
      if(req.body?.expectedVersion!==(old?.version??0))throw new HttpError(409,'This photo changed. Close and reopen it before saving.');
      // Keep a tombstone on removal so a stale upload cannot recreate a photo.
      if(!image){if(old)await client.query('UPDATE household_photos SET image=NULL,mime_type=NULL,version=version+1 WHERE id=$1',[old.id]);}
      else if(old)await client.query('UPDATE household_photos SET image=$1,mime_type=$2,version=version+1 WHERE id=$3',[image.bytes,image.mime,old.id]);
      else await client.query(`INSERT INTO household_photos(id,${p.column},image,mime_type) VALUES ($1,$2,$3,$4)`,[randomUUID(),p.id,image.bytes,image.mime]);
      return {saved:true};
    }));
  });
}
