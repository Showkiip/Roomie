import { randomUUID } from 'node:crypto';
import { sharedWrite, validId } from './shared-write.js';

export function registerShopping(app,pool,deps){
  const {authenticate,HttpError,textField,transaction}=deps;
  const fail=(status,message)=>{throw new HttpError(status,message);};
  const itemFrom=r=>({id:r.id,apartmentId:r.apartment_id,name:r.name,purchased:r.purchased,purchasedBy:r.purchased_by,purchasedAt:r.purchased_at,priority:r.priority,createdBy:r.created_by,createdAt:r.created_at,listId:r.list_id,quantity:r.quantity,notes:r.notes,version:r.version,sortOrder:r.sort_order});
  const listFrom=r=>({id:r.id,name:r.name,tag:r.tag,isDefault:r.is_default,createdBy:r.created_by,version:r.version});
  const optionalText=(body,key,max)=>body[key]===undefined?'':typeof body[key]==='string' && body[key].trim().length<=max?body[key].trim():fail(400,`Keep ${key} to ${max} characters.`);
  const priorityField=body=>body.priority===undefined?undefined:['high','normal','low'].includes(body.priority)?body.priority:fail(400,'Choose high, normal or low priority.');
  async function defaultList(client,req){
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    let {rows:[list]}=await client.query('SELECT * FROM shopping_lists WHERE apartment_id=$1 AND is_default',[req.session.apartment.id]);
    if(!list)({rows:[list]}=await client.query("INSERT INTO shopping_lists (id,apartment_id,name,is_default,created_by) VALUES ($1,$2,'Household',true,$3) RETURNING *",[randomUUID(),req.session.apartment.id,req.session.member.id]));
    return list;
  }
  async function listFor(client,req,id){
    if(id===undefined)return defaultList(client,req);
    const {rows:[list]}=await client.query('SELECT * FROM shopping_lists WHERE id=$1 AND apartment_id=$2',[validId(id,HttpError),req.session.apartment.id]);
    if(!list)fail(404,'This shopping list is no longer available.');return list;
  }
  async function lockedItem(client,req){
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    const {rows:[item]}=await client.query('SELECT * FROM shopping_items WHERE id=$1 AND apartment_id=$2 FOR UPDATE',[validId(req.params.id,HttpError),req.session.apartment.id]);
    if(!item)fail(404,'This shopping item is no longer available. Refresh the list.');return item;
  }
  const check=(req,item,required=false)=>{if((required || req.body?.expectedVersion!==undefined) && req.body?.expectedVersion!==item.version)fail(409,'This shopping item changed. Reopen it before saving.');};
  app.get('/shopping',authenticate,async(req,res)=>{
    res.json(await transaction(pool,async client=>{
      await defaultList(client,req);
      const {rows:lists}=await client.query('SELECT * FROM shopping_lists WHERE apartment_id=$1 ORDER BY is_default DESC,created_at,id',[req.session.apartment.id]);
      const {rows:items}=await client.query("SELECT * FROM shopping_items WHERE apartment_id=$1 ORDER BY purchased,CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,sort_order,created_at DESC,id",[req.session.apartment.id]);
      const {rows:popular}=await client.query('SELECT min(name) AS name FROM shopping_items WHERE apartment_id=$1 GROUP BY lower(name) ORDER BY sum(purchase_count) DESC,count(*) DESC,lower(name) LIMIT 8',[req.session.apartment.id]);
      return {items:items.map(itemFrom),lists:lists.map(listFrom),suggestions:popular.map(r=>r.name)};
    }));
  });
  app.post('/shopping',authenticate,async(req,res)=>{
    const name=textField(req.body,'name','Item name',120),quantity=optionalText(req.body,'quantity',40),notes=optionalText(req.body,'notes',500),priority=priorityField(req.body)??'normal';
    res.status(201).json(await sharedWrite(pool,req,deps,async client=>{
      const list=await listFor(client,req,req.body.listId);
      const {rows:[item]}=await client.query('INSERT INTO shopping_items (id,apartment_id,name,created_by,list_id,quantity,notes,priority,sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,(SELECT COALESCE(max(sort_order),0)+1 FROM shopping_items WHERE list_id=$5)) RETURNING *',[randomUUID(),req.session.apartment.id,name,req.session.member.id,list.id,quantity,notes,priority]);
      return {item:itemFrom(item)};
    },{optional:true}));
  });
  app.patch('/shopping/:id',authenticate,async(req,res)=>{
    if(typeof req.body?.purchased!=='boolean')fail(400,'Purchased must be true or false.');
    res.json(await transaction(pool,async client=>{
      const old=await lockedItem(client,req);check(req,old);
      const {rows:[item]}=await client.query(`UPDATE shopping_items SET purchased=$1,
        purchased_by=CASE WHEN NOT $1 THEN NULL WHEN NOT purchased THEN $3::uuid ELSE purchased_by END,
        purchased_at=CASE WHEN NOT $1 THEN NULL WHEN NOT purchased THEN now() ELSE purchased_at END,
        version=version+CASE WHEN purchased<>$1 THEN 1 ELSE 0 END,
        purchase_count=purchase_count+CASE WHEN NOT purchased AND $1 THEN 1 ELSE 0 END
        WHERE id=$2 RETURNING *`,[req.body.purchased,old.id,req.session.member.id]);
      return {item:itemFrom(item)};
    }));
  });
  app.patch('/shopping/:id/details',authenticate,async(req,res)=>{
    const name=textField(req.body,'name','Item name',120),quantity=optionalText(req.body,'quantity',40),notes=optionalText(req.body,'notes',500),priority=priorityField(req.body);
    res.json(await transaction(pool,async client=>{
      const old=await lockedItem(client,req);check(req,old,true);
      const list=await listFor(client,req,req.body.listId??old.list_id);
      const {rows:[item]}=await client.query('UPDATE shopping_items SET name=$1,quantity=$2,notes=$3,list_id=$4,priority=$6,sort_order=CASE WHEN list_id<>$4 THEN (SELECT COALESCE(max(sort_order),0)+1 FROM shopping_items WHERE list_id=$4) ELSE sort_order END,version=version+1 WHERE id=$5 RETURNING *',[name,quantity,notes,list.id,old.id,priority??old.priority]);return {item:itemFrom(item)};
    }));
  });
  app.post('/shopping/:id/move',authenticate,async(req,res)=>{
    if(!['up','down'].includes(req.body?.direction))fail(400,'Choose up or down.');
    res.json(await transaction(pool,async client=>{
      const old=await lockedItem(client,req);check(req,old,true);
      const {rows}=await client.query('SELECT * FROM shopping_items WHERE list_id=$1 AND purchased=$2 ORDER BY sort_order,created_at,id',[old.list_id,old.purchased]);
      const index=rows.findIndex(r=>r.id===old.id),target=index+(req.body.direction==='up'?-1:1);
      if(target>=0 && target<rows.length){
        [rows[index],rows[target]]=[rows[target],rows[index]];
        for(let i=0;i<rows.length;i++)await client.query('UPDATE shopping_items SET sort_order=$1,version=version+1 WHERE id=$2',[i+1,rows[i].id]);
      }
      return {saved:true};
    }));
  });
  app.delete('/shopping/:id',authenticate,async(req,res)=>{
    await transaction(pool,async client=>{const old=await lockedItem(client,req);check(req,old);await client.query('DELETE FROM shopping_items WHERE id=$1',[old.id]);});res.status(204).end();
  });
  async function uniqueList(client,req,name,except=null){
    if((await client.query('SELECT 1 FROM shopping_lists WHERE apartment_id=$1 AND lower(name)=lower($2) AND ($3::uuid IS NULL OR id<>$3)',[req.session.apartment.id,name,except])).rowCount)fail(400,'A shopping list already has this name.');
  }
  app.post('/shopping-lists',authenticate,async(req,res)=>{
    const name=textField(req.body,'name','List name',80),tag=optionalText(req.body,'tag',30);
    res.status(201).json(await sharedWrite(pool,req,deps,async client=>{
      await defaultList(client,req);await uniqueList(client,req,name);
      const {rows:[list]}=await client.query('INSERT INTO shopping_lists (id,apartment_id,name,tag,created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *',[randomUUID(),req.session.apartment.id,name,tag,req.session.member.id]);return {list:listFrom(list)};
    }));
  });
  async function ownList(client,req){
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
    const list=await listFor(client,req,req.params.id);
    if(list.created_by!==req.session.member.id)fail(403,'Only the creator can change this list.');
    if(req.body?.expectedVersion!==list.version)fail(409,'This list changed. Reopen it before saving.');return list;
  }
  app.patch('/shopping-lists/:id',authenticate,async(req,res)=>{
    const name=textField(req.body,'name','List name',80),tag=optionalText(req.body,'tag',30);
    res.json(await transaction(pool,async client=>{const old=await ownList(client,req);await uniqueList(client,req,name,old.id);const {rows:[list]}=await client.query('UPDATE shopping_lists SET name=$1,tag=$2,version=version+1 WHERE id=$3 RETURNING *',[name,tag,old.id]);return {list:listFrom(list)};}));
  });
  app.delete('/shopping-lists/:id',authenticate,async(req,res)=>{
    await transaction(pool,async client=>{const list=await ownList(client,req);if(list.is_default)fail(400,'Keep the default household list.');if((await client.query('SELECT 1 FROM shopping_items WHERE list_id=$1',[list.id])).rowCount)fail(409,'Move or remove this list’s items before deleting it.');await client.query('DELETE FROM shopping_lists WHERE id=$1',[list.id]);});res.status(204).end();
  });
}
