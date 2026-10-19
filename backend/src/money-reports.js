import { dateOnly } from './recurrence.js';

export function csvCell(value){
  let text=String(value??'');
  if(/^[\s]*[=+@-]|^[\t\r\n]/.test(text))text=`'${text}`;
  return `"${text.replaceAll('"','""')}"`;
}
export function registerMoneyReports(app,pool,{authenticate,HttpError,today=()=>new Date().toISOString().slice(0,10)}){
  function monthOf(req){const month=req.query.month??today().slice(0,7);if(typeof month!=='string' || !/^\d{4}-\d{2}$/.test(month) || !dateOnly(`${month}-01`))throw new HttpError(400,'Choose a month as YYYY-MM.');return `${month}-01`;}
  const select=`SELECT e.id,e.description,e.total_minor AS "totalMinor",e.paid_by AS "paidBy",m.display_name AS "payerName",e.created_at AS "createdAt",e.voided_at AS "voidedAt",e.correction_reason AS "correctionReason",
    COALESCE((SELECT sum(s.amount_minor)::bigint FROM expense_shares s WHERE s.expense_id=e.id AND s.member_id=$2),0)::float AS "yourShareMinor",
    COALESCE((SELECT json_agg(json_build_object('name',sm.display_name,'amountMinor',s.amount_minor) ORDER BY sm.display_name,sm.id) FROM expense_shares s JOIN members sm ON sm.id=s.member_id WHERE s.expense_id=e.id),'[]') AS shares
    FROM expenses e JOIN members m ON m.id=e.paid_by WHERE e.apartment_id=$1 AND e.created_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Prague') AND e.created_at < (($3::date+interval '1 month') AT TIME ZONE 'Europe/Prague')`;
  app.get('/money/report',authenticate,async(req,res)=>{
    const month=monthOf(req);
    const values=[req.session.apartment.id,req.session.member.id,month];
    // One statement keeps the totals and visible entries in the same snapshot.
    const {rows:[report]}=await pool.query(`WITH entries AS (${select}) SELECT
      COALESCE(sum("totalMinor") FILTER(WHERE "voidedAt" IS NULL),0)::float AS "totalMinor",
      COALESCE(sum("yourShareMinor") FILTER(WHERE "voidedAt" IS NULL),0)::float AS "yourShareMinor",
      count(*) FILTER(WHERE "voidedAt" IS NULL)::int AS "expenseCount",
      COALESCE((SELECT json_agg(r ORDER BY r."createdAt" DESC,r.id) FROM (SELECT * FROM entries ORDER BY "createdAt" DESC,id LIMIT 200) r),'[]') AS entries FROM entries`,values);
    res.json({month:month.slice(0,7),...report});
  });
  app.get('/money/export',authenticate,async(req,res)=>{
    const month=monthOf(req),values=[req.session.apartment.id,req.session.member.id,month];
    const {rows}=await pool.query(`WITH expense_rows AS (${select})
      SELECT id,'Expense' AS kind,description,"createdAt","voidedAt","correctionReason","totalMinor","payerName" AS person,'' AS recipient,shares FROM expense_rows
      UNION ALL SELECT s.id,'Payment','Recorded payment',s.created_at,s.voided_at,s.correction_reason,s.amount_minor,m.display_name,n.display_name,'[]'::json FROM settlements s JOIN members m ON m.id=s.from_member JOIN members n ON n.id=s.to_member WHERE s.apartment_id=$1 AND s.created_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Prague') AND s.created_at < (($3::date+interval '1 month') AT TIME ZONE 'Europe/Prague')
      UNION ALL SELECT e.id,'Contribution',c.title,e.created_at,e.voided_at,e.correction_reason,e.amount_minor,m.display_name,'','[]'::json FROM contribution_entries e JOIN contributions c ON c.id=e.contribution_id JOIN members m ON m.id=e.member_id WHERE c.apartment_id=$1 AND e.created_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Prague') AND e.created_at < (($3::date+interval '1 month') AT TIME ZONE 'Europe/Prague')
      ORDER BY "createdAt",id LIMIT 10001`,values);
    if(rows.length>10000)throw new HttpError(413,'This month has too many entries for one export.');
    const headings=['ID','Date','Type','Description','Paid by / From','To','Amount','Currency','Shares','Status','Correction reason'];
    const csv=[headings.map(csvCell).join(','),...rows.map(r=>[r.id,new Date(r.createdAt).toISOString(),r.kind,r.description,r.person,r.recipient,(r.totalMinor/100).toFixed(2),req.session.apartment.currency,r.shares.map(s=>`${s.name}: ${(s.amountMinor/100).toFixed(2)}`).join('; '),r.voidedAt?'Voided':'Active',r.correctionReason].map(csvCell).join(','))].join('\r\n');
    res.json({filename:`roomie-${month.slice(0,7)}.csv`,csv});
  });
}
