/* Deal Dhamaka V2 cloud bridge. Local-first, additive migration, row-level sync. */
(function(){
'use strict';
const cfg=window.DEAL_DHAMAKA_SUPABASE_CONFIG||{}, PLACEHOLDER='PASTE_YOUR_SB_PUBLISHABLE_KEY_HERE';
const KEY='dealDhamakaAgentV2', TEMPLATE_KEY='dealDhamakaWhatsAppTemplatesV1';
const TABLES={contacts:'dd_contacts',products:'dd_products',shares:'dd_shares',activity:'dd_activity',templates:'dd_templates'};
let client=null,workspaceId=null,user=null,busy=false,syncing=false,channel=null,baseline={};
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(s,type){const e=$('ddCloudStatus');if(e){e.textContent=s;e.dataset.type=type||'info';}}
function setBusy(v){busy=v;['ddCloudSignIn','ddCloudSignOut','ddCloudBackup','ddCloudImport','ddCloudRefresh','ddCloudDiagnose','ddCloudWriteTest','ddCloudPublish','ddCloudLoad'].forEach(id=>{if($(id))$(id).disabled=v;});}
function normalize(x){return {contacts:Array.isArray(x.contacts)?x.contacts:[],products:Array.isArray(x.products)?x.products:[],shares:Array.isArray(x.shares)?x.shares:[],activity:Array.isArray(x.activity)?x.activity:[],templates:Array.isArray(x.templates)?x.templates:[]};}
function local(){try{return normalize(JSON.parse(localStorage.getItem(KEY)||'{}'));}catch(_){return normalize({});}}
function waTemplates(){try{const a=JSON.parse(localStorage.getItem(TEMPLATE_KEY)||'[]');return Array.isArray(a)?a:[];}catch(_){return [];}}
function idOf(r,k,i){return r&&r.id!=null&&String(r.id).trim()?String(r.id):k+'-migration-'+i;}
function errorText(e){const parts=[e&&e.message,e&&e.details,e&&e.hint,e&&e.code,e&&e.name].filter(Boolean);return parts.join(' | ')||String(e||'Unknown error');}
// Prevent Safari's UI from remaining locked indefinitely when a network request never settles.
function withTimeout(promise,label,ms=15000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out after '+Math.round(ms/1000)+' seconds')),ms);})]).finally(()=>clearTimeout(timer));}
function yieldToUI(){return new Promise(resolve=>setTimeout(resolve,0));}
async function ensure(){if(!cfg.url||!cfg.publishableKey||cfg.publishableKey===PLACEHOLDER)throw Error('Supabase URL/publishable key is missing.');if(!window.supabase?.createClient)throw Error('Supabase JS library did not load. Reload on a stable connection; no records were changed.');if(!client)client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:window.localStorage}});return client;}
async function findWorkspace(){const {data,error}=await client.from('dd_workspace_members').select('workspace_id,role').eq('user_id',user.id);if(error)throw error;if(!data?.length)throw Error('Signed-in account is not a member of a workspace.');if(data.length!==1)throw Error('Account has multiple workspace memberships; select the intended workspace before syncing.');workspaceId=data[0].workspace_id;return data[0];}
async function counts(){const out={};for(const [k,t] of Object.entries(TABLES)){const {count,error}=await withTimeout(client.from(t).select('id',{count:'exact',head:true}).eq('workspace_id',workspaceId),'Count records in '+t);if(error)throw error;out[k]=count||0;}return out;}
function total(c){return Object.values(c).reduce((a,b)=>a+b,0);}
async function diagnose(){if(busy||!client||!user||!workspaceId)return;setBusy(true);status('Running read-only browser/network diagnostics…','info');const results=[];try{
  const sessionResult=await client.auth.getSession();
  if(sessionResult.error)throw new Error('Session lookup failed: '+errorText(sessionResult.error));
  const token=sessionResult.data?.session?.access_token;
  if(!token)throw new Error('No active access token found. Sign in again.');
  results.push('Session: OK');
  const base=String(cfg.url||'').replace(/\/$/,'');
  const endpoint=base+'/rest/v1/dd_contacts?select=id&limit=1';
  let response;
  try { response=await fetch(endpoint,{method:'GET',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+token,Accept:'application/json','Accept-Profile':'public'}}); }
  catch(fetchError){throw new Error('Browser fetch failed before an HTTP response (likely network/CORS/browser request failure): '+errorText(fetchError));}
  const body=await response.text();
  results.push('REST GET: HTTP '+response.status+' '+response.statusText);
  if(!response.ok)throw new Error(results.join(' · ')+' · REST response: '+(body.slice(0,700)||'(empty body)'));
  results.push('REST body: '+(body.slice(0,180)||'(empty array or body)'));
  const {error}=await client.from('dd_contacts').select('id',{head:true,count:'exact'}).eq('workspace_id',workspaceId);
  if(error)throw new Error(results.join(' · ')+' · Supabase SDK query failed: '+errorText(error));
  results.push('Supabase SDK query: OK');
  status('Diagnostics passed (read-only): '+results.join(' · ')+'. No records were inserted, updated, or deleted. Next, migration-write failure needs browser console/network details.','success');
  alert('Read-only diagnostics passed.\n\n'+results.join('\n')+'\n\nNo data was changed. This confirms reads only; it does not prove writes work.');
}catch(e){const msg=errorText(e);status('Diagnostics identified a failure: '+msg+'. No records were inserted, updated, or deleted.','error');alert('Diagnostics result:\n'+msg+'\n\nNo data was changed.');}finally{setBusy(false);}}

async function testCloudWrite(){
 if(busy||!client||!user||!workspaceId)return;
 if(!confirm('Run a controlled write test? This creates one uniquely named temporary test row in dd_contacts, then attempts to delete only that exact row. Existing records are not modified. Continue?'))return;
 setBusy(true);const id='__dd_write_test_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);let inserted=false;let insertStage='not started';let deleteStage='not needed';
 try{
  status('Testing one temporary cloud write…','info');
  const row={workspace_id:workspaceId,id,payload:{_diagnostic:'Deal Dhamaka cloud write test',created_at:new Date().toISOString()},updated_at:new Date().toISOString(),updated_by:user.id};
  insertStage='sending insert';
  let result;
  try { result=await client.from('dd_contacts').insert(row).select('id').single(); }
  catch(e){throw new Error('INSERT request failed before a Supabase response: '+errorText(e)+' · test id '+id);}
  if(result.error)throw new Error('INSERT rejected: '+errorText(result.error)+' · test id '+id);
  inserted=true;insertStage='INSERT succeeded';
  deleteStage='sending cleanup DELETE';
  let cleanup;
  try { cleanup=await client.from('dd_contacts').delete().eq('workspace_id',workspaceId).eq('id',id).select('id'); }
  catch(e){throw new Error('INSERT succeeded, but cleanup DELETE request failed: '+errorText(e)+' · temporary test id '+id);}
  if(cleanup.error)throw new Error('INSERT succeeded, but cleanup DELETE was rejected: '+errorText(cleanup.error)+' · temporary test id '+id);
  if(!cleanup.data||cleanup.data.length!==1)throw new Error('INSERT succeeded, but cleanup did not confirm exactly one row deleted. Check dd_contacts for test id '+id);
  deleteStage='DELETE succeeded';
  status('Cloud write test passed: INSERT and cleanup DELETE both succeeded. No existing records were changed.','success');
  alert('Cloud write test PASSED.\n\nINSERT: HTTP response received; row created.\nDELETE: temporary test row removed.\nExisting records were not modified.');
 }catch(e){
  const msg=errorText(e);status('Cloud write test result: '+msg+(inserted?' · INSERT succeeded; verify temporary-row cleanup if DELETE failed.':'') ,'error');
  alert('Cloud write test result:\n\n'+msg+'\n\n'+(inserted?'IMPORTANT: INSERT succeeded. If cleanup failed, remove only the temporary test row with the exact id shown above after verifying it in dd_contacts.':'No successful INSERT was confirmed; existing records were not changed.'));
 }finally{setBusy(false);}
}
async function backup(){const data=JSON.parse(localStorage.getItem(KEY)||'{}');const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),localStorageKey:KEY,data,whatsappTemplates:waTemplates()},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download='deal-dhamaka-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);return data;}
async function upsertOne(k,item,i){
 const table=TABLES[k],id=idOf(item,k,i);
 let payloadJson;
 try{payloadJson=JSON.stringify(item);if(payloadJson===undefined)throw new Error('payload could not be serialized');}
 catch(e){throw new Error('Migration diagnostic: table='+table+', local record index='+(i+1)+', record id='+id+', payload serialization failed: '+errorText(e)+'. No personal field values were included.');}
 const row={workspace_id:workspaceId,id,payload:item,updated_at:new Date().toISOString(),updated_by:user.id};
 try{
  const {error}=await client.from(table).upsert(row,{onConflict:'workspace_id,id'});
  if(error){const fields=item&&typeof item==='object'?Object.keys(item).join(', '):'(payload is not an object)';throw new Error('Migration write rejected: table='+table+', local record index='+(i+1)+' of '+(local()[k]||[]).length+', record id='+id+', payload bytes='+new TextEncoder().encode(payloadJson).length+', payload fields=['+fields+']; Supabase error: '+errorText(error));}
 }catch(e){
  const message=errorText(e);
  if(message.startsWith('Migration write rejected:')||message.startsWith('Migration diagnostic:'))throw e;
  const fields=item&&typeof item==='object'?Object.keys(item).join(', '):'(payload is not an object)';
  throw new Error('Migration request failed before a normal Supabase response: table='+table+', local record index='+(i+1)+' of '+(local()[k]||[]).length+', record id='+id+', payload bytes='+new TextEncoder().encode(payloadJson).length+', payload fields=['+fields+']; browser/SDK error: '+message+'. No personal field values were included.');
 }
}
async function insertMigrationOne(k,item,i,totalRows){
 const table=TABLES[k],id=idOf(item,k,i);
 let payloadJson;
 try{payloadJson=JSON.stringify(item);if(payloadJson===undefined)throw new Error('payload could not be serialized');}
 catch(e){throw new Error('Migration diagnostic: table='+table+', local record index='+(i+1)+' of '+totalRows+', record id='+id+', payload serialization failed: '+errorText(e)+'. No personal field values were included.');}
 const row={workspace_id:workspaceId,id,payload:item,updated_at:new Date().toISOString(),updated_by:user.id};
 let result, lastError;
 for(let attempt=1;attempt<=3;attempt++){
  try{result=await client.from(table).insert(row).select('id').single();lastError=null;break;}
  catch(e){lastError=e;if(attempt<3){status('Temporary browser/network failure writing '+table+' record '+(i+1)+'/'+totalRows+'; retry '+(attempt+1)+' of 3…','info');await new Promise(resolve=>setTimeout(resolve,700*attempt));}}
 }
 if(lastError)throw new Error('Migration INSERT request failed before a normal Supabase response after 3 attempts: table='+table+', local record index='+(i+1)+' of '+totalRows+', record id='+id+', payload bytes='+new TextEncoder().encode(payloadJson).length+', payload fields=['+(item&&typeof item==='object'?Object.keys(item).join(', '):'(payload is not an object)')+']; browser/SDK error: '+errorText(lastError)+'. No personal field values were included.');
 if(result.error)throw new Error('Migration INSERT rejected: table='+table+', local record index='+(i+1)+' of '+totalRows+', record id='+id+', payload bytes='+new TextEncoder().encode(payloadJson).length+', payload fields=['+(item&&typeof item==='object'?Object.keys(item).join(', '):'(payload is not an object)')+']; Supabase error: '+errorText(result.error));
}
async function fetchExistingIds(table){
 const ids=new Set();let from=0;const pageSize=500;
 while(true){const {data,error}=await withTimeout(client.from(table).select('id').eq('workspace_id',workspaceId).range(from,from+pageSize-1),'Read existing IDs from '+table);if(error)throw new Error('Could not read existing IDs for '+table+': '+errorText(error));for(const row of (data||[]))ids.add(String(row.id));if(!data||data.length<pageSize)break;from+=pageSize;}
 return ids;
}
async function insertMissingOne(k,item,i,totalRows,existing){
 const table=TABLES[k],id=idOf(item,k,i);if(existing.has(id))return 'skipped';
 let payloadJson;try{payloadJson=JSON.stringify(item);if(payloadJson===undefined)throw new Error('payload could not be serialized');}catch(e){throw new Error('Migration diagnostic: table='+table+', local record index='+(i+1)+' of '+totalRows+', record id='+id+', payload serialization failed: '+errorText(e));}
 const row={workspace_id:workspaceId,id,payload:item,updated_at:new Date().toISOString(),updated_by:user.id};let lastError=null;
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const result=await withTimeout(client.from(table).insert(row).select('id').single(),'Insert '+table+' record '+(i+1));
   if(!result.error){existing.add(id);return 'inserted';}
   lastError=result.error;
   const msg=errorText(lastError);
   // If a prior attempt reached the server but its response was lost, the unique ID
   // may now exist. Recheck before deciding this is a real failure.
   if(attempt<3){const {data, error}=await client.from(table).select('id').eq('workspace_id',workspaceId).eq('id',id).maybeSingle();if(!error&&data){existing.add(id);return 'already-present-after-retry';}}
   if(attempt<3){status('Retrying '+table+' record '+(i+1)+'/'+totalRows+' after request failure…','info');await new Promise(resolve=>setTimeout(resolve,600*attempt));}
  }catch(e){lastError=e;if(attempt<3){const {data,error}=await client.from(table).select('id').eq('workspace_id',workspaceId).eq('id',id).maybeSingle().catch(()=>({data:null,error:true}));if(!error&&data){existing.add(id);return 'already-present-after-retry';}status('Retrying '+table+' record '+(i+1)+'/'+totalRows+' after browser/network failure…','info');await new Promise(resolve=>setTimeout(resolve,600*attempt));}}
 }
 throw new Error('Resume failed: table='+table+', local record index='+(i+1)+' of '+totalRows+', record id='+id+', payload bytes='+new TextEncoder().encode(payloadJson).length+', payload fields=['+(item&&typeof item==='object'?Object.keys(item).join(', '):'(payload is not an object)')+']; '+errorText(lastError||'Unknown network failure')+'. Existing cloud rows were preserved; rerun Resume / reconcile to continue safely.');
}
async function migrate(){
 if(busy||!client||!user||!workspaceId)return;setBusy(true);
 try{
  const s=local(),wa=waTemplates();const n=Object.fromEntries(Object.keys(TABLES).map(k=>[k,s[k].length]));n.whatsAppTemplates=wa.length;
  if(total(n)===0)throw Error('No local records found.');
  if(!confirm('Resume / reconcile local data with the shared cloud? Existing cloud records with matching IDs will be skipped; only missing records will be inserted. Local-only data remains unchanged. Make sure you have downloaded a backup first. Continue?'))return;
  let inserted=0,skipped=0;
  for(const k of Object.keys(TABLES)){
   const table=TABLES[k],existing=await fetchExistingIds(table),rows=s[k];
   for(let i=0;i<rows.length;i++){
    status('Reconciling '+table+': local record '+(i+1)+' of '+rows.length+' · inserted '+inserted+' · skipped '+skipped+'. You can leave this page open; progress updates after each record.','info');
    await yieldToUI();
    const result=await insertMissingOne(k,rows[i],i,rows.length,existing);
    if(result==='inserted')inserted++;else skipped++;
   }
   status('Completed '+table+': '+existing.size+' cloud IDs checked. Total inserted '+inserted+', skipped '+skipped+'.','info');
   await yieldToUI();
  }
  const waTable=TABLES.templates,waExisting=await fetchExistingIds(waTable);
  for(let i=0;i<wa.length;i++){const item=wa[i],id='whatsapp-template-'+idOf(item,'template',i);if(waExisting.has(id)){skipped++;continue;}const row={workspace_id:workspaceId,id,payload:{...item,_source:TEMPLATE_KEY},updated_at:new Date().toISOString(),updated_by:user.id};let ok=false,last=null;for(let a=1;a<=3;a++){try{const r=await client.from(waTable).insert(row).select('id').single();if(!r.error){ok=true;break;}last=r.error;}catch(e){last=e;}if(!ok&&a<3){const {data,error}=await client.from(waTable).select('id').eq('workspace_id',workspaceId).eq('id',id).maybeSingle().catch(()=>({data:null,error:true}));if(!error&&data){ok=true;break;}await new Promise(resolve=>setTimeout(resolve,600*a));}}if(!ok)throw new Error('Resume failed: WhatsApp template '+(i+1)+' of '+wa.length+'; '+errorText(last)+'; rerun Resume / reconcile safely.');waExisting.add(id);inserted++;}
  const after=await counts();baseline=JSON.parse(JSON.stringify(local()));startSync();status('Reconciliation complete. Inserted '+inserted+' missing records; skipped '+skipped+' existing records. Cloud counts: '+JSON.stringify(after)+'. Local data remains unchanged.','success');alert('Reconciliation complete.\nInserted missing records: '+inserted+'\nSkipped existing records: '+skipped+'\nCloud counts: '+JSON.stringify(after)+'\nLocal data remains unchanged.');
 }catch(e){const msg=errorText(e);status('Reconciliation paused safely: '+msg+'. Existing cloud rows and local data were preserved. You can run Resume / reconcile again.','error');alert('Reconciliation paused safely:\n\n'+msg+'\n\nExisting cloud rows and local data were preserved. You can run Resume / reconcile again.');}finally{setBusy(false);}
}
async function syncLocalToCloud(){
 if(busy||!client||!user||!workspaceId)return;
 const snapshot=local(),templates=waTemplates();
 const localTotal=Object.values(snapshot).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)+templates.length;
 if(localTotal===0){status('No local records found to publish. Use Download / merge cloud data on this device.','info');return;}
 if(!confirm('Sync this device’s local records to the shared cloud now? Matching record IDs will be updated, new local records will be added, and cloud-only records will be preserved. Nothing will be deleted. Continue?'))return;
 setBusy(true);syncing=false;clearTimeout(pushTimer);
 try{
  if(channel){await client.removeChannel(channel);channel=null;}
  let uploaded=0;
  for(const k of Object.keys(TABLES)){
   const rows=snapshot[k]||[];
   for(let i=0;i<rows.length;i++){
    status('Uploading '+k+': '+(i+1)+' of '+rows.length+' · total '+uploaded,'info');
    await upsertOne(k,rows[i],i);uploaded++;await yieldToUI();
   }
  }
  for(let i=0;i<templates.length;i++){
   const item=templates[i],id='whatsapp-template-'+idOf(item,'template',i);
   const {error}=await withTimeout(client.from(TABLES.templates).upsert({
    workspace_id:workspaceId,id,payload:{...item,_source:TEMPLATE_KEY},
    updated_at:new Date().toISOString(),updated_by:user.id
   },{onConflict:'workspace_id,id'}),'Upload WhatsApp template '+(i+1));
   if(error)throw new Error('WhatsApp template sync failed: '+errorText(error));
   uploaded++;await yieldToUI();
  }
  const verified=await counts();
  baseline=JSON.parse(JSON.stringify(snapshot));
  baseline.templates=(await client.from(TABLES.templates).select('id,payload').eq('workspace_id',workspaceId)).data?.filter(r=>!(r.payload&&r.payload._source===TEMPLATE_KEY)).map(r=>r.payload)||[];
  startSync();
  status('Local-to-cloud sync complete. Uploaded/updated '+uploaded+' local records. Cloud counts: '+JSON.stringify(verified)+'. Real-time sync is active.','success');
  alert('Local data synced to cloud successfully.\n\nRecords uploaded/updated: '+uploaded+'\n\nCloud counts:\n'+Object.entries(verified).map(([k,v])=>k+': '+v).join('\n')+'\n\nCloud-only records were preserved. No records were deleted.');
 }catch(e){
  syncing=false;status('Local-to-cloud sync paused: '+errorText(e)+'. Local data is preserved; retry sync to continue.','error');
  alert('Cloud sync could not finish:\n\n'+errorText(e)+'\n\nYour local data is preserved. Retry Sync local data to cloud after checking your connection.');
 }finally{setBusy(false);}
}
async function inspect(){if(busy||!client||!user||!workspaceId)return;setBusy(true);try{const c=await counts();status('Connected. Cloud counts — '+Object.entries(c).map(([k,v])=>k+': '+v).join(' · ')+(syncing?' · Real-time sync listening':' · Real-time sync not started; import or load cloud first.'),'success');}catch(e){status('Cloud check failed: '+errorText(e),'error');}finally{setBusy(false);}}
function mergeCloudRows(k,rows){
 const current=local(),arr=current[k]||[],byId=new Map(arr.map((x,i)=>[String(x?.id??'__missing_'+i),x]));
 const incoming=rows||[];
 const remoteIds=new Set(incoming.filter(r=>r&&r.payload&&typeof r.payload==='object').map(r=>String(r.payload.id??r.id)));
 for(const row of incoming){
  const payload=row.payload;if(!payload||typeof payload!=='object')continue;
  const id=String(payload.id??row.id);
  if(k==='shares'&&(current.activity||[]).some(a=>a&&a.type==='dd_share_deleted'&&String(a.shareId)===id))continue;
  const localRow=byId.get(id);
  const baseRow=(baseline[k]||[]).find(x=>String(x?.id??'')===id);
  // A row present in the previous cloud baseline but deliberately absent
  // locally is a local deletion. Do not resurrect it during this pull; the
  // push pass below will delete the matching cloud row.
  if(baseRow&&!localRow)continue;
  let merged=payload;
  // Preserve locally dirty and local-only records until the pending push has
  // reached the cloud. This applies to products (dealStatus), contacts
  // (amazonProfileUrl), shares (history deletion/status), and activity.
  if(localRow&&(!baseRow||JSON.stringify(localRow)!==JSON.stringify(baseRow))){
   merged=localRow;
  }
  if(k==='activity'&&localRow?.type==='dd_payment'&&payload.type==='dd_payment'&&localRow.payment&&payload.payment){
   const lp=localRow.payment,cp=payload.payment;
   // Payment state is monotonic: a stale Pending cloud snapshot must never
   // resurrect a locally cancelled/deleted row. Paid remains authoritative.
   if(lp.status==='Paid'||cp.status==='Paid'){
    const paid=lp.status==='Paid'?lp:cp;
    merged={...localRow,...payload,time:Math.max(Number(localRow.time)||0,Number(payload.time)||0),
      payment:{...lp,...cp,...paid,status:'Paid',
       paidAt:paid.paidAt||lp.paidAt||cp.paidAt||'',
       paymentBatchId:paid.paymentBatchId||lp.paymentBatchId||cp.paymentBatchId||'',
       appliedCharge:paid.appliedCharge??lp.appliedCharge??cp.appliedCharge}};
   } else if(lp.status==='Cancelled'||lp.deletedAt){
    // Preserve the cancellation tombstone until it has been uploaded to cloud.
    merged={...localRow,payment:{...cp,...lp,status:'Cancelled',
      deletedAt:lp.deletedAt||new Date().toISOString(),
      cancellationReason:lp.cancellationReason||'Manually deleted from payment queue'}};
   } else if(cp.status==='Cancelled'||cp.deletedAt){
    // A cancellation from another device must also propagate locally.
    merged={...localRow,...payload,payment:{...lp,...cp,status:'Cancelled',
      deletedAt:cp.deletedAt||new Date().toISOString()}};
   } else {
    // Preserve a locally edited payment row while it differs from the last
    // cloud baseline; the normal push pass will publish that local edit.
    const activityBase=(baseline[k]||[]).find(x=>String(x?.id??'')===id);
    if(activityBase&&JSON.stringify(localRow)!==JSON.stringify(activityBase))merged=localRow;
   }
  }
  byId.set(id,merged);
 }
 // Apply cloud-side deletions on this device too. Remove a row only when its
 // local copy is unchanged from the last baseline; a concurrent local edit is
 // retained and will be pushed back rather than silently discarded.
 for(const oldRow of baseline[k]||[]){
  const id=String(oldRow?.id??'');
  if(!id||remoteIds.has(id))continue;
  const localRow=byId.get(id);
  if(localRow&&JSON.stringify(localRow)===JSON.stringify(oldRow))byId.delete(id);
 }
 current[k]=Array.from(byId.values());
 syncing=true;try{localStorage.setItem(KEY,JSON.stringify(current));}finally{syncing=false;}
}
let pullInFlight=null;
async function pullAll(){
 if(pullInFlight)return pullInFlight;
 pullInFlight=(async()=>{
 const cloudBaseline={contacts:[],products:[],shares:[],activity:[],templates:[]};
 for(const [k,t] of Object.entries(TABLES)){
  const {data,error}=await withTimeout(client.from(t).select('id,payload,updated_at').eq('workspace_id',workspaceId),'Load '+t);
  if(error)throw error;
  if(k==='templates'){
   const wa=(data||[]).filter(r=>r.payload&&r.payload._source===TEMPLATE_KEY);
   const appRows=(data||[]).filter(r=>!(r.payload&&r.payload._source===TEMPLATE_KEY));
   const cleanWa=wa.map(r=>{const x={...r.payload};delete x._source;return x;});
   if(wa.length){syncing=true;try{localStorage.setItem(TEMPLATE_KEY,JSON.stringify(cleanWa));}finally{syncing=false;}}
   mergeCloudRows(k,appRows);
   cloudBaseline[k]=appRows.map(r=>r.payload).filter(x=>x&&typeof x==='object');
  } else {
   mergeCloudRows(k,data||[]);
   cloudBaseline[k]=(data||[]).map(r=>r.payload).filter(x=>x&&typeof x==='object');
  }
 }
 // Share-history deletions are retained as small activity markers. Apply markers
 // after all tables have loaded because dd_activity is fetched after dd_shares.
 const mergedLocal=local();
 const deletedShareIds=new Set((mergedLocal.activity||[])
  .filter(a=>a&&a.type==='dd_share_deleted'&&a.shareId!=null)
  .map(a=>String(a.shareId)));
 if(deletedShareIds.size){
  mergedLocal.shares=(mergedLocal.shares||[]).filter(s=>!deletedShareIds.has(String(s?.id??'')));
  syncing=true;try{localStorage.setItem(KEY,JSON.stringify(mergedLocal));}finally{syncing=false;}
 }
 // Keep a cloud-only baseline so any local-only records are detected and uploaded
 // after sync starts, instead of being silently treated as already synchronized.
 baseline=cloudBaseline;
 window.dispatchEvent(new CustomEvent('deal-dhamaka-data-updated'));
 if(syncing)schedulePush();
 })();
 try{return await pullInFlight;}finally{pullInFlight=null;}
}
async function pushChanges(){
 if(!syncing||!client||!workspaceId||!user)return;
 const now=local();
 const deletionKeys=['contacts','products','shares','activity'];
 for(const k of Object.keys(TABLES)){
  const table=TABLES[k];
  const oldRows=baseline[k]||[];
  const old=new Map(oldRows.map((r,i)=>[String(r?.id??'__missing_'+i),JSON.stringify(r)]));
  const currentIds=new Set((now[k]||[]).map(r=>String(r?.id??'')).filter(Boolean));
  for(let i=0;i<(now[k]||[]).length;i++){
   const r=now[k][i],id=String(r?.id??'');
   if(!id)continue;
   if(old.get(id)!==JSON.stringify(r))await upsertOne(k,r,i);
  }
  // Propagate deliberate local deletions. Only the four app-data collections
  // are authoritative here; WhatsApp templates use their separate storage key.
  if(deletionKeys.includes(k)){
   for(const oldRow of oldRows){
    const id=String(oldRow?.id??'');
    if(!id||currentIds.has(id))continue;
    const result=await withTimeout(
     client.from(table).delete().eq('workspace_id',workspaceId).eq('id',id),
     'Delete removed '+k+' record '+id
    );
    if(result.error)throw new Error('Could not sync deletion from '+k+' (record '+id+'): '+errorText(result.error));
   }
  }
 }
 for(const [i,item] of waTemplates().entries()){
  const id='whatsapp-template-'+idOf(item,'template',i);
  const {error}=await client.from(TABLES.templates).upsert({
   workspace_id:workspaceId,id,payload:{...item,_source:TEMPLATE_KEY},
   updated_at:new Date().toISOString(),updated_by:user.id
  },{onConflict:'workspace_id,id'});
  if(error)throw new Error('WhatsApp template sync failed: '+errorText(error));
 }
 baseline=JSON.parse(JSON.stringify(now));
}
let pushTimer=null;function schedulePush(){if(!syncing||busy)return;clearTimeout(pushTimer);pushTimer=setTimeout(()=>pushChanges().catch(e=>status('Sync write failed: '+errorText(e)+'. Local changes remain on this device.','error')),700);}
let syncPollTimer=null,pollInFlight=false;
async function pollSharedCloud(){
 if(!syncing||!client||!workspaceId||!user||busy||pollInFlight||document.visibilityState==='hidden')return;
 pollInFlight=true;
 try{await pullAll();await pushChanges();}
 catch(e){status('Cloud sync check failed: '+errorText(e)+'. Local records remain saved on this device.','error');}
 finally{pollInFlight=false;}
}
function startSync(){
 if(!client||!workspaceId||!user)return;
 syncing=true;
 if(!channel){
  channel=client.channel('deal-dhamaka-workspace-'+workspaceId);
  for(const t of Object.values(TABLES))channel.on('postgres_changes',{event:'*',schema:'public',table:t,filter:'workspace_id=eq.'+workspaceId},async()=>{try{await pullAll();schedulePush();}catch(e){status('Realtime refresh failed: '+errorText(e),'error');}});
  channel.subscribe(s=>{if(s==='SUBSCRIBED')status('Realtime sync connected. Cloud polling fallback is also active.','success');else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')status('Realtime subscription '+s+'. Automatic cloud polling remains active; verify Supabase Realtime publication and RLS.','error');});
 }
 if(!syncPollTimer)syncPollTimer=setInterval(pollSharedCloud,12000);
 window.addEventListener('focus',pollSharedCloud);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pollSharedCloud();});
}
async function clearCloudAndPublishLocal(){
 if(busy||!client||!user||!workspaceId)return;
 const snapshot=local(),templates=waTemplates();
 const localCounts={contacts:snapshot.contacts.length,products:snapshot.products.length,shares:snapshot.shares.length,activity:snapshot.activity.length,templates:(snapshot.templates||[]).length+templates.length};
 const localTotal=Object.values(localCounts).reduce((a,b)=>a+b,0);
 if(localTotal===0){if(!confirm('This device currently has no local records. Clear all cloud records for this workspace anyway?'))return;}
 else if(!confirm('IMPORTANT: This will permanently DELETE all old cloud records for this workspace (contacts, products, shares, activity and WhatsApp templates), then upload ONLY the data currently stored on THIS device. Other devices must not run old sync versions. Download a local backup first. Continue?'))return;
 if(!confirm('FINAL CONFIRMATION: Old cloud data will be erased for this workspace. Local data on this device will be kept and uploaded as the new cloud dataset. Proceed?'))return;
 setBusy(true);syncing=false;clearTimeout(pushTimer);
 try{
  if(channel){await client.removeChannel(channel);channel=null;}
  status('Step 1 of 3: Clearing old cloud records for this workspace…','info');
  // Delete only this signed-in workspace's rows. Repeat in case the REST row limit
  // returns a partial page. No other workspace is touched.
  for(const [k,table] of Object.entries(TABLES)){
   let rounds=0;
   while(true){
    rounds++;if(rounds>100)throw new Error('Safety stop while clearing '+table+'; too many delete batches.');
    const result=await withTimeout(client.from(table).delete().eq('workspace_id',workspaceId).select('id'),'Delete old records from '+table,30000);
    if(result.error)throw new Error('Could not clear '+table+': '+errorText(result.error));
    if(!result.data||result.data.length===0)break;
   }
  }
  const afterDelete=await counts();
  if(total(afterDelete)!==0)throw new Error('Cloud deletion verification failed. Remaining counts: '+JSON.stringify(afterDelete)+'. Local data is still preserved; do not load cloud data.');
  status('Step 2 of 3: Old cloud data cleared. Publishing this device’s local records…','info');
  let uploaded=0;
  for(const k of Object.keys(TABLES)){
   const rows=snapshot[k]||[];
   for(let i=0;i<rows.length;i++){
    status('Uploading local '+k+': '+(i+1)+' of '+rows.length+' · total uploaded '+uploaded,'info');
    await upsertOne(k,rows[i],i);uploaded++;await yieldToUI();
   }
  }
  for(let i=0;i<templates.length;i++){
   const item=templates[i],id='whatsapp-template-'+idOf(item,'template',i);
   const row={workspace_id:workspaceId,id,payload:{...item,_source:TEMPLATE_KEY},updated_at:new Date().toISOString(),updated_by:user.id};
   const {error}=await withTimeout(client.from(TABLES.templates).upsert(row,{onConflict:'workspace_id,id'}),'Upload WhatsApp template '+(i+1));
   if(error)throw new Error('WhatsApp template upload failed at '+(i+1)+': '+errorText(error));uploaded++;await yieldToUI();
  }
  const verified=await counts();
  const expected={contacts:localCounts.contacts,products:localCounts.products,shares:localCounts.shares,activity:localCounts.activity,templates:localCounts.templates};
  if(Object.keys(expected).some(k=>verified[k]!==expected[k]))throw new Error('Upload verification mismatch. Expected '+JSON.stringify(expected)+'; cloud now has '+JSON.stringify(verified)+'. Local data remains preserved. Do not load cloud data until reviewed.');
  baseline=JSON.parse(JSON.stringify(snapshot));
  baseline.templates=(await client.from(TABLES.templates).select('id,payload').eq('workspace_id',workspaceId)).data?.filter(r=>!(r.payload&&r.payload._source===TEMPLATE_KEY)).map(r=>r.payload)||[];
  startSync();
  window.dispatchEvent(new CustomEvent('deal-dhamaka-data-updated'));
  status('Complete: old cloud data deleted; only this device’s local data is now in the cloud. Verified counts — '+Object.entries(verified).map(([k,v])=>k+': '+v).join(' · ')+'. Real-time sync is active.','success');
  alert('Cloud reset and local restore completed.\n\nOld cloud rows deleted for this workspace.\nOnly this device’s local records were uploaded.\n\nVerified cloud counts:\n'+Object.entries(verified).map(([k,v])=>k+': '+v).join('\n')+'\n\nKeep this app open until real-time sync reports connected.');
 }catch(e){
  syncing=false;const msg=errorText(e);
  status('Cloud reset/restore stopped: '+msg+'. Local data on this device was not deleted. Some cloud tables may already have been cleared or partially repopulated; do not choose Load cloud. Retry this reset after checking the counts.','error');
  alert('Cloud reset/restore did not finish.\n\n'+msg+'\n\nYour local data on this device was not deleted. Cloud may be partially cleared or repopulated. Do NOT load old cloud data. Download a backup and retry after checking cloud counts.');
 }finally{setBusy(false);}
}
async function loadCloud(){if(busy||!client||!user||!workspaceId)return;setBusy(true);try{const c=await counts();if(total(c)===0){status('Cloud is empty. Use Sync local data to cloud on the device containing the latest records.','info');return;}if(!confirm('Download and merge shared cloud records into this device? Cloud records with matching IDs will refresh local copies; local-only records are preserved and then uploaded. Nothing will be deleted.'))return;await pullAll();setBusy(false);startSync();schedulePush();status('Cloud data downloaded and merged. Local-only records are being uploaded; real-time sync is active.','success');}catch(e){status('Cloud load failed: '+errorText(e),'error');}finally{setBusy(false);}}
async function signIn(e){e.preventDefault();if(busy)return;setBusy(true);try{await ensure();const {data,error}=await client.auth.signInWithPassword({email:$('ddCloudEmail').value.trim(),password:$('ddCloudPassword').value});if(error)throw error;user=data.user;await findWorkspace();$('ddCloudIdentity').textContent='Signed in as '+user.email+' · workspace verified';$('ddCloudLoginForm').hidden=true;$('ddCloudActions').hidden=false;const countsLocal=local();const localTotal=Object.values(countsLocal).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)+waTemplates().length;const cloudCounts=await counts();if(localTotal===0&&total(cloudCounts)>0){status('Signed in on an empty device. Downloading shared cloud data…','info');await pullAll();startSync();status('Shared cloud data downloaded. Real-time sync is active on this device.','success');}else if(total(cloudCounts)>0){status('Signed in. Reconciling this device with shared cloud data…','info');await pullAll();startSync();schedulePush();status('Signed in. Shared cloud data reconciled; automatic sync is active. Paid payment statuses are protected from stale Pending copies.','success');}else{startSync();status('Signed in. Cloud is empty. Automatic sync is active; publish your existing local records using Sync local data to cloud.','info');}}catch(e2){status('Sign-in/setup failed: '+errorText(e2),'error');}finally{setBusy(false);}}
async function signOut(){if(!client)return;setBusy(true);try{if(channel){await client.removeChannel(channel);channel=null;}syncing=false;if(syncPollTimer){clearInterval(syncPollTimer);syncPollTimer=null;}await client.auth.signOut();user=null;workspaceId=null;$('ddCloudLoginForm').hidden=false;$('ddCloudActions').hidden=true;$('ddCloudIdentity').textContent='Not signed in';status('Signed out. Local app data remains on this device.','info');}catch(e){status(errorText(e),'error');}finally{setBusy(false);}}
async function restoreSession(){
 try{
  await ensure();
  const {data,error}=await client.auth.getSession();if(error)throw error;
  const session=data&&data.session;
  if(!session||!session.user){user=null;workspaceId=null;if($('ddCloudIdentity'))$('ddCloudIdentity').textContent='Not signed in';if($('ddCloudLoginForm'))$('ddCloudLoginForm').hidden=false;if($('ddCloudActions'))$('ddCloudActions').hidden=true;status('No saved Supabase session found in this browser. Sign in once; the session is stored in browser local storage.','info');return;}
  user=session.user;
  if($('ddCloudIdentity'))$('ddCloudIdentity').textContent='Signed in as '+(user.email||'account')+' · session restored';
  if($('ddCloudLoginForm'))$('ddCloudLoginForm').hidden=true;if($('ddCloudActions'))$('ddCloudActions').hidden=false;
  await findWorkspace();
  const countsLocal=local();const localTotal=Object.values(countsLocal).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)+waTemplates().length;const cloudCounts=await counts();if(localTotal===0&&total(cloudCounts)>0){status('Session restored on an empty device. Downloading shared cloud data…','info');await pullAll();startSync();status('Shared cloud data downloaded. Real-time sync is active on this device.','success');}else if(total(cloudCounts)>0){status('Session restored. Reconciling this device with shared cloud data…','info');await pullAll();startSync();schedulePush();status('Session restored. Shared cloud data reconciled; automatic sync is active. Paid payment statuses are protected from stale Pending copies.','success');}else{startSync();status('Session restored. Cloud is empty. Automatic sync is active; publish existing local records using Sync local data to cloud.','info');}
 }catch(e){
  // Do not sign out or clear the persisted auth session because a workspace/network
  // startup error is not proof that the credentials expired.
  if(user){if($('ddCloudIdentity'))$('ddCloudIdentity').textContent='Signed in as '+(user.email||'account')+' · workspace check pending';if($('ddCloudLoginForm'))$('ddCloudLoginForm').hidden=true;if($('ddCloudActions'))$('ddCloudActions').hidden=false;}
  else{if($('ddCloudLoginForm'))$('ddCloudLoginForm').hidden=false;if($('ddCloudActions'))$('ddCloudActions').hidden=true;}
  status('Session startup issue: '+errorText(e)+'. Your local data is untouched. Retry by reopening Settings; sign in again only if Supabase reports an expired session.','error');
 }
}

function mount(){const settings=$('settings');if(!settings||$('ddCloudCard'))return;const card=document.createElement('div');card.className='card';card.id='ddCloudCard';card.innerHTML='<h3>Shared Cloud</h3><p class="hint">Sign in once to keep this browser connected. Use Sync local data to cloud on the device with your latest records. On another empty device, cloud data downloads automatically after login; you can also use Download / merge cloud data anytime.</p><p id="ddCloudIdentity">Not signed in</p><div id="ddCloudStatus" role="status" aria-live="polite">Supabase is configured. Sign in to continue.</div><form id="ddCloudLoginForm"><label>Email<input id="ddCloudEmail" type="email" autocomplete="username" required></label><label>Password<input id="ddCloudPassword" type="password" autocomplete="current-password" required></label><button class="primary full" id="ddCloudSignIn" type="submit">Sign in to Supabase</button></form><div id="ddCloudActions" hidden><button class="secondary full" id="ddCloudBackup" type="button">Download local backup</button><button class="primary full" id="ddCloudPublish" type="button">Sync local data to cloud</button><button class="secondary full" id="ddCloudLoad" type="button">Download / merge cloud data</button><button class="danger full" id="ddCloudReset" type="button">Clear old cloud &amp; sync this device (destructive)</button><button class="secondary full" id="ddCloudSignOut" type="button">Sign out</button></div><p class="hint">Reset affects only the signed-in workspace and the five app tables: contacts, products, shares, activity and WhatsApp templates. It keeps local records on this device. Normal Sync and Download/Merge preserve cloud-only and local-only records. The destructive reset is optional and should be used only when intentionally replacing the entire workspace.</p>';settings.appendChild(card);$('ddCloudLoginForm').addEventListener('submit',signIn);$('ddCloudSignOut').addEventListener('click',signOut);$('ddCloudBackup').addEventListener('click',()=>backup().then(()=>status('Local backup download started.','success')).catch(e=>status(errorText(e),'error')));$('ddCloudPublish').addEventListener('click',syncLocalToCloud);$('ddCloudLoad').addEventListener('click',loadCloud);$('ddCloudReset').addEventListener('click',clearCloudAndPublishLocal);}

// Observe legacy writes so existing app scripts remain compatible. Changed/new records sync automatically; deletion propagation remains intentionally disabled for safety.
const originalSet=Storage.prototype.setItem;
Storage.prototype.setItem=function(k,v){
 originalSet.call(this,k,v);
 if(syncing&&(k===KEY||k===TEMPLATE_KEY))schedulePush();
};
// Payment imports and updates dispatch this same-tab event after saving. Listen
// explicitly as well as intercepting localStorage so Finance changes are queued
// even if another script has wrapped Storage.prototype.setItem.
window.addEventListener('deal-dhamaka-data-updated',()=>{
 if(syncing&&!busy)schedulePush();
});
window.addEventListener('DOMContentLoaded',()=>{mount();restoreSession();});if(document.readyState!=='loading'){mount();restoreSession();}
})();
