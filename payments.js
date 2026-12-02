/* Deal Dhamaka payment import and UPI queue. Payments are stored in the app's
   existing activity array so the existing backup/cloud bridge can carry them. */
(() => {
"use strict";
const DATA_KEY="dealDhamakaAgentV2", $=id=>document.getElementById(id);
const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
const money=v=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v)||0);
// Campaign support charge is applied once per imported payment row (one brand line).
function campaignCharge(amount){const n=Number(amount)||0;return n>=1&&n<=500?5:n>500&&n<=1000?10:n>1000?20:0;}
// Pending rows require explicit opt-in; legacy paid rows retain their historical charge unless a saved amount exists.
function rowCharge(x){if(x.status==="Paid"&&Number.isFinite(Number(x.appliedCharge)))return Number(x.appliedCharge);const enabled=x.chargeEnabled===undefined?x.status==="Paid":x.chargeEnabled===true;return enabled?campaignCharge(x.amount):0;}
function paymentBreakdown(items){const gross=items.reduce((a,x)=>a+Number(x.amount||0),0),charges=items.reduce((a,x)=>a+rowCharge(x),0);return {gross,brandCount:items.length,charges,net:gross-charges};}

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let selected=new Set();
function data(){try{return JSON.parse(localStorage.getItem(DATA_KEY)||"{}")}catch(_){return {}}}
function rows(){return (data().activity||[]).filter(a=>a?.type==="dd_payment"&&a.payment).map(a=>a.payment)}
function contacts(){return data().contacts||[]}
function persist(list){
 const d=data(), other=(d.activity||[]).filter(a=>a?.type!=="dd_payment");
 d.activity=other.concat(list.map(x=>({id:"payment-"+x.id,type:"dd_payment",payment:x,time:Date.now()})));
 localStorage.setItem(DATA_KEY,JSON.stringify(d));
 window.dispatchEvent(new Event("deal-dhamaka-data-updated"));
}
function render(){
 const all=rows(), filter=$("paymentFilter")?.value||"all", query=norm($("paymentSearch")?.value), dateFilter=$("paymentDateFilter")?.value||"", contactFilter=$("paymentContactFilter")?.value||"";
 const pending=all.filter(x=>x.status!=="Paid"), paid=all.filter(x=>x.status==="Paid");
 const pb=paymentBreakdown(pending), paidB=paymentBreakdown(paid), allB=paymentBreakdown(all);
 const master=$("paymentChargeMaster");if(master){master.checked=pending.length>0&&pending.every(x=>x.chargeEnabled===true);master.indeterminate=pending.some(x=>x.chargeEnabled===true)&&!master.checked;}
 const brands=[...new Set(pending.map(x=>String(x.brandName||x.productName||"Unspecified brand").trim()))].sort((a,b)=>a.localeCompare(b));
 const brandBox=$("paymentBrandCharges");if(brandBox){brandBox.innerHTML=brands.length?brands.map(brand=>{const items=pending.filter(x=>String(x.brandName||x.productName||"Unspecified brand").trim()===brand),checked=items.every(x=>x.chargeEnabled===true),mixed=items.some(x=>x.chargeEnabled===true)&&!checked;return `<label class="payment-brand-choice"><input type="checkbox" data-charge-brand="${esc(brand)}" ${checked?'checked':''} data-mixed="${mixed}"><span><b>${esc(brand)}</b><small>${items.length} pending · potential charge ${money(items.reduce((sum,x)=>sum+campaignCharge(x.amount),0))}</small></span></label>`;}).join(""):'<p class="hint">Import payment rows to select charges brand-wise.</p>';brandBox.querySelectorAll('[data-charge-brand]').forEach(input=>{input.indeterminate=input.dataset.mixed==='true';input.onchange=()=>{const brand=input.dataset.chargeBrand;persist(rows().map(x=>x.status!=="Paid"&&String(x.brandName||x.productName||"Unspecified brand").trim()===brand?{...x,chargeEnabled:input.checked}:x));render();};});}
 $("paymentPendingTotal").textContent=money(pb.gross);
 $("paymentPendingCount").textContent=pending.length;
 $("paymentPaidTotal").textContent=money(paidB.net);
 if($("paymentCampaignCharges"))$("paymentCampaignCharges").textContent=money(allB.charges);
 if($("paymentNetPayable"))$("paymentNetPayable").textContent=money(pb.net);
 $("paymentUnmatchedCount").textContent=all.filter(x=>!x.contactId).length;
 const contactSelect=$("paymentContactFilter");if(contactSelect){const current=contactSelect.value;const options=[...new Map(all.filter(x=>x.contactId).map(x=>[String(x.contactId),x.contactName])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));contactSelect.innerHTML='<option value="">All contacts</option>'+options.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join("");contactSelect.value=current;}
 const list=all.filter(x=>{
  const match=filter==="all"||(filter==="pending"&&x.status!=="Paid")||(filter==="paid"&&x.status==="Paid")||(filter==="unmatched"&&!x.contactId);
  const day=String(x.paidAt||x.importedAt||"").slice(0,10);
  return match&&(!query||norm([x.contactName,x.brandName,x.productName,x.remarks].join(" ")).includes(query))&&(!dateFilter||day===dateFilter)&&(!contactFilter||String(x.contactId)===contactFilter);
 });
 $("paymentQueue").innerHTML=list.length?list.map(x=>{
  const dt=new Date(x.paidAt||x.importedAt||Date.now()),date=dt.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
  return `<div class="item payment-row payment-row-compact">
   <div class="payment-row-main">
    <label class="payment-select"><input type="checkbox" data-pay-select="${esc(x.id)}" ${selected.has(x.id)?"checked":""}></label>
    <div class="payment-row-info"><b>${esc(x.contactName)}</b><span>${esc(x.brandName||x.productName||"Payment")} · ${money(x.amount)}</span><small>${date} · ${esc(x.status)} · Net ${money(Number(x.amount)-rowCharge(x))}</small></div>
    <button class="mini payment-detail-toggle" type="button" data-payment-details="${esc(x.id)}">Details</button>
   </div>
   <div class="payment-row-details" data-payment-detail-panel="${esc(x.id)}" hidden>
    <small>UPI: ${esc(x.upiId||"Missing — edit contact")}</small>
    <small>Product amount: ${money(x.amount)} · Campaign support Charges: ${money(rowCharge(x))}</small>
    ${x.paidAt?`<small>Paid: ${esc(new Date(x.paidAt).toLocaleString("en-IN"))}</small>`:""}
   </div>
   <div class="payment-actions">
    ${x.status!=="Paid"?`<button class="primary" type="button" data-pay-one="${esc(x.id)}" ${!x.upiId?"disabled":""}>Pay with CRED</button><button class="secondary" type="button" data-pay-other="${esc(x.id)}" ${!x.upiId?"disabled":""}>Other UPI</button><button class="secondary" type="button" data-mark-paid="${esc(x.id)}">Mark paid</button>`:`<small>Paid</small>`}
   </div>
  </div>`;
 }).join(""):'<p class="hint">No payment rows match this filter.</p>';
$("paymentQueue").querySelectorAll("[data-payment-details]").forEach(e=>e.onclick=()=>{const panel=$("paymentQueue").querySelector(`[data-payment-detail-panel="${CSS.escape(e.dataset.paymentDetails)}"]`);if(panel){panel.hidden=!panel.hidden;e.textContent=panel.hidden?"Details":"Hide";}});
$("paymentQueue").querySelectorAll("[data-pay-select]").forEach(e=>e.onchange=()=>{e.checked?selected.add(e.dataset.paySelect):selected.delete(e.dataset.paySelect);});
 $("paymentQueue").querySelectorAll("[data-pay-one]").forEach(e=>e.onclick=()=>pay([e.dataset.payOne]));
 $("paymentQueue").querySelectorAll("[data-pay-other]").forEach(e=>e.onclick=()=>pay([e.dataset.payOther],"other"));
 $("paymentQueue").querySelectorAll("[data-mark-paid]").forEach(e=>e.onclick=()=>markPaid([e.dataset.markPaid]));
 const groups=receiptGroups().filter(g=>{
  const day=String(g.paidAt||"").slice(0,10);
  const text=norm([g.contact?.name,...g.items.map(x=>x.brandName||x.productName||"")].join(" "));
  return (!dateFilter||day===dateFilter)&&(!contactFilter||String(g.contactId)===contactFilter)&&(!query||text.includes(query));
 });
 renderPaidHistory();
}
function pay(ids, provider="cred"){
 const chosen=rows().filter(x=>ids.includes(x.id)&&x.status!=="Paid"); if(!chosen.length)return;
 if(chosen.some(x=>!x.contactId)){alert("Match this payment to a saved contact before paying.");return;}
 const contactIds=[...new Set(chosen.map(x=>String(x.contactId)))];
 if(contactIds.length!==1){alert("Select payment rows for one contact at a time.");return;}
 const c=contacts().find(x=>String(x.id)===contactIds[0]), upi=String(c?.upiId||chosen[0].upiId||"").trim();
 if(!upi||! /^[^@\s]+@[^@\s]+$/.test(upi)){alert("Add a valid UPI ID to this contact first.");return;}
 const calc=paymentBreakdown(chosen), amount=calc.net;
 if(!(calc.gross>0)){alert("Payment amount must be greater than zero.");return;}
 if(!(amount>0)){alert("Campaign support Charges equal or exceed the selected product amount. Adjust the imported amounts before initiating payment.");return;}
 const note=chosen.map(x=>x.brandName||x.productName||x.remarks||"Deals by TA").join(", ").slice(0,55)+(calc.charges>0?" | Campaign support":"");
 const params=new URLSearchParams({pa:upi,pn:c?.name||chosen[0].contactName,am:amount.toFixed(2),cu:"INR",tn:note});
 const uri=(provider==="other"?"upi://pay?":"credpay://upi/pay?")+params.toString();
 // One payment action for one contact = one receipt batch. Persist this before
 // leaving the browser for CRED, so per-row confirmation can retain the same batch.
 const batchId="receipt-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
 const existing=rows();
 persist(existing.map(x=>ids.includes(x.id)&&x.status!=="Paid"?{...x,paymentBatchId:batchId,paymentInitiatedAt:new Date().toISOString(),paymentProvider:provider}:x));
 const appName=provider==="other"?"your available UPI app":"CRED";
 if(!confirm(`Payment summary for ${c?.name||chosen[0].contactName}:\nBrand count: ${calc.brandCount}\nTotal product amount: ${money(calc.gross)}\nCampaign support Charges: -${money(calc.charges)}\nNET PAY: ${money(amount)}\n\nOpen ${appName} for ${money(amount)} to ${upi}? Verify before authorising.`))return;
 // CRED is the preferred app. Keep a visible generic UPI fallback because app availability
 // and custom-scheme handling depend on the device/browser.
 const fallback=$("credPaymentFallback");
 if(fallback){fallback.hidden=false;fallback.innerHTML='If CRED does not open, use <button type="button" class="secondary" id="openOtherUpi">Open another UPI app</button>.';const fb=$("openOtherUpi");if(fb)fb.onclick=()=>{location.href="upi://pay?"+params.toString();};}
 location.href=uri;
}
function markPaid(ids){
 if(!confirm("Mark these entries paid only after confirming success in your bank/UPI app?"))return;
 const paidAt=new Date().toISOString();
 const selectedRows=rows().filter(x=>ids.includes(x.id));
 const existingBatchIds=[...new Set(selectedRows.map(x=>String(x.paymentBatchId||"")).filter(Boolean))];
 // Preserve the batch created by Pay selected with CRED. If there is no prior
 // payment session (manual Mark paid), create one batch for this mark-paid action.
 const batchId=existingBatchIds.length===1?existingBatchIds[0]:"receipt-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
 persist(rows().map(x=>ids.includes(x.id)?{...x,status:"Paid",paidAt,paymentBatchId:batchId,appliedCharge:rowCharge(x),paidNetAmount:Number(x.amount)-rowCharge(x)}:x));
 ids.forEach(x=>selected.delete(x));render();
}
function paymentHeaderKey(value){
 return String(value??"").replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
}
function paymentDateKey(value){
 if(value===null||value===undefined||String(value).trim()==="")return "";
 if(typeof value==="number"&&value>20000&&value<80000){
  return new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000).toISOString().slice(0,10);
 }
 const s=String(value).trim();
 if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
 let m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
 if(m)return `${m[3]}-${String(m[2]).padStart(2,"0")}-${String(m[1]).padStart(2,"0")}`;
 const d=new Date(s);return Number.isNaN(d.getTime())?"":d.toISOString().slice(0,10);
}
function paymentImportIdentity(x){
 const contact=norm(x.contactName),brand=norm(x.brandName||x.productName);
 const amount=(Math.round((Number(x.amount)||0)*100)/100).toFixed(2);
 const orderDate=paymentDateKey(x.orderDate);
 return [contact,brand,amount,orderDate].join("|");
}
function importRows(records,fileName){
 const cs=contacts(),old=rows(),added=[],unmatched=[],duplicates=[],invalid=[];
 const seen=new Map();
 old.forEach(x=>{
  const base=[norm(x.contactName),norm(x.brandName||x.productName),(Math.round((Number(x.amount)||0)*100)/100).toFixed(2)].join("|");
  if(!seen.has(base))seen.set(base,new Set());
  seen.get(base).add(paymentDateKey(x.orderDate));
 });
 const aliases={
  contact:["contactname","name","contact","recipient","customer"],
  brand:["brandname","brand"],
  amount:["pendingamount","amount","paymentamount","payableamount","totalproductamount"],
  orderDate:["orderdate","purchasedate"],
  remarks:["remarks","description","narration"]
 };
 records.forEach((r,i)=>{
  const map=new Map(Object.entries(r||{}).map(([k,v])=>[paymentHeaderKey(k),v]));
  const get=field=>{
   for(const a of aliases[field])if(map.has(a))return map.get(a);
   return "";
  };
  const name=String(get("contact")??"").trim();
  const brand=String(get("brand")??"").trim();
  const rawAmount=get("amount");
  const amount=typeof rawAmount==="number"?rawAmount:Number(String(rawAmount??"").replace(/[₹,\s]/g,""));
  const orderDate=paymentDateKey(get("orderDate"));
  if(!name||!brand||!Number.isFinite(amount)||amount<=0){invalid.push(i+2);return;}
  const candidate={contactName:name,brandName:brand,amount,orderDate};
  const base=[norm(name),norm(brand),(Math.round(amount*100)/100).toFixed(2)].join("|");
  const dateSet=seen.get(base);
  if(dateSet&&(dateSet.has(orderDate)||dateSet.has("")||orderDate==="")){duplicates.push(i+2);return;}
  if(!seen.has(base))seen.set(base,new Set());
  seen.get(base).add(orderDate);
  const c=cs.find(x=>norm(x.name)===norm(name));
  if(!c)unmatched.push(name);
  added.push({
   id:`pay-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`,
   contactId:c?.id||"",contactName:name,upiId:c?.upiId||"",
   brandName:brand,amount,orderDate,
   remarks:String(get("remarks")??"").trim(),
   status:"Pending",chargeEnabled:false,
   importedAt:new Date().toISOString(),sourceFile:fileName
  });
 });
 if(added.length)persist(old.concat(added));
 const total=added.reduce((sum,x)=>sum+Number(x.amount||0),0);
 const status=$("paymentImportStatus");
 if(status)status.textContent=`Import complete: ${added.length} new rows (${money(total)}). Duplicates skipped: ${duplicates.length}. Invalid rows skipped: ${invalid.length}. Unmatched contacts: ${[...new Set(unmatched)].join(", ")||"None"}.`;
 render();
 return {added:added.length,duplicates:duplicates.length,invalid:invalid.length};
}
async function importFile(){
 const input=$("paymentExcelFile"),f=input?.files?.[0];
 if(!f){alert("Choose an Excel or CSV file first.");return;}
 try{
  let result;
  if(/\.csv$/i.test(f.name)){
   result=importRows(parsePaymentCsv(await f.text()),f.name);
  }else{
   if(!window.XLSX)throw Error("Excel reader did not load. Reload the page or import a CSV.");
   const wb=XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:false});
   const ws=wb.Sheets[wb.SheetNames[0]];
   result=importRows(XLSX.utils.sheet_to_json(ws,{defval:"",raw:true,blankrows:false}),f.name);
  }
  if(result&&input)input.value="";
 }catch(e){
  const status=$("paymentImportStatus");
  if(status)status.textContent="Import failed: "+(e?.message||String(e));
 }
}
function parsePaymentCsv(text){
 const lines=String(text||"").replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim());
 if(!lines.length)return [];
 const parseLine=line=>{const out=[];let value="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'&&line[i+1]==='"'){value+='"';i++;}else if(ch==='"')quoted=!quoted;else if(ch===","&&!quoted){out.push(value);value="";}else value+=ch;}out.push(value);return out;};
 const headers=parseLine(lines.shift()).map(x=>x.trim());
 return lines.map(line=>{const cells=parseLine(line),row={};headers.forEach((h,i)=>row[h]=cells[i]??"");return row;});
}
function registerImportKey(x){
 return [norm(x.contactName),norm(x.brandName),Number(x.amount||0).toFixed(2),norm(x.status),String(x.paidAt||""),String(x.importedAt||"")].join("|");
}
async function importRegisterCsv(){
 const f=$("paymentRegisterCsvFile")?.files?.[0];
 if(!f){alert("Choose an exported payment register CSV first.");return;}
 try{
  const records=parsePaymentCsv(await f.text());
  if(!records.length)throw Error("The CSV has no payment rows.");
  const headers=Object.keys(records[0]||{}).map(h=>norm(h));
  const required=["contact name","brand name","total product amount","status"];
  const missing=required.filter(h=>!headers.includes(h));
  if(missing.length)throw Error("This does not look like an exported payment register. Missing columns: "+missing.join(", "));
  const old=rows(),seen=new Set(old.map(registerImportKey)),added=[],duplicates=[],invalid=[],unmatched=[];
  const cs=contacts();
  records.forEach((r,i)=>{
   const get=(...names)=>{const key=Object.keys(r).find(k=>names.some(n=>norm(k)===norm(n)));return key===undefined?"":String(r[key]??"").trim();};
   const contactName=get("Contact Name"),brandName=get("Brand Name"),rawAmount=get("Total Product Amount");
   const amount=Number(rawAmount.replace(/[₹,\s]/g,""));
   const status=get("Status").toLowerCase()==="paid"?"Paid":"Pending";
   if(!contactName||!brandName||!Number.isFinite(amount)||amount<=0){invalid.push(i+2);return;}
   const paidAt=get("Paid At"),importedAt=get("Imported At");
   const candidate={contactName,brandName,amount,status,paidAt,importedAt};
   const key=registerImportKey(candidate);
   if(seen.has(key)){duplicates.push(i+2);return;}
   seen.add(key);
   const matched=cs.find(c=>norm(c.name)===norm(contactName));
   if(!matched)unmatched.push(contactName);
   const charge=Number(get("Campaign support Charges").replace(/[₹,\s]/g,""))||0;
   const net=Number(get("Net Payable").replace(/[₹,\s]/g,""));
   added.push({
    id:`pay-reg-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`,
    contactId:matched?.id||"",contactName,upiId:get("UPI ID")||matched?.upiId||"",
    brandName,amount,remarks:get("Remarks"),
    status,chargeEnabled:status==="Paid"?charge>0:false,
    appliedCharge:status==="Paid"?charge:undefined,
    paidNetAmount:Number.isFinite(net)?net:amount-charge,
    paidAt:status==="Paid"?(paidAt||new Date().toISOString()):"",
    importedAt:importedAt||new Date().toISOString(),
    sourceFile:f.name
   });
  });
  if(!added.length){
   $("paymentRegisterImportStatus").textContent=`No new rows imported. Duplicates skipped: ${duplicates.length}. Invalid rows skipped: ${invalid.length}.`;
   return;
  }
  persist(old.concat(added));
  const paidCount=added.filter(x=>x.status==="Paid").length,pendingCount=added.length-paidCount;
  $("paymentRegisterImportStatus").textContent=`Register restored: ${added.length} rows (${pendingCount} pending, ${paidCount} paid). Product amount: ${money(added.reduce((s,x)=>s+x.amount,0))}. Duplicates skipped: ${duplicates.length}. Invalid rows skipped: ${invalid.length}. Unmatched contacts: ${[...new Set(unmatched)].join(", ")||"None"}.`;
  render();
 }catch(e){$("paymentRegisterImportStatus").textContent="Register import failed: "+e.message;}
}
function exportCsv(){
 const head=["Contact Name","WhatsApp Number","UPI ID","Brand Name","Total Product Amount","Campaign support Charges","Net Payable","Remarks","Status","Paid At","Imported At"];
 const lines=[head,...rows().map(x=>[x.contactName,(contacts().find(c=>String(c.id)===String(x.contactId))||{}).phone||"",x.upiId,x.brandName||x.productName||"",x.amount,rowCharge(x),Number(x.amount)-rowCharge(x),x.remarks,x.status,x.paidAt,x.importedAt])].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const a=document.createElement("a"),u=URL.createObjectURL(new Blob([lines],{type:"text/csv;charset=utf-8"}));a.href=u;a.download="deal-dhamaka-payment-register.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}

function receiptGroups(){
 const paid=rows().filter(x=>x.status==="Paid"&&x.contactId),groups=new Map();
 paid.forEach(x=>{
  const d=new Date(x.paidAt||x.importedAt||Date.now()),legacyMinute=Number.isNaN(d.getTime())?"unknown":d.toISOString().slice(0,16);
  const batchKey=String(x.paymentBatchId||("legacy-"+x.contactId+"-"+legacyMinute)),key=String(x.contactId)+"|"+batchKey;
  if(!groups.has(key))groups.set(key,{contactId:String(x.contactId),batchKey,items:[],paidAt:x.paidAt||x.importedAt||""});
  const g=groups.get(key);g.items.push(x);if(String(x.paidAt||"")>String(g.paidAt||""))g.paidAt=x.paidAt;
 });
 return [...groups.values()].map(g=>({...g,contact:contacts().find(c=>String(c.id)===g.contactId)})).filter(g=>g.contact).sort((a,b)=>new Date(b.paidAt||0)-new Date(a.paidAt||0));
}
function renderPaidHistory(){
 const host=$("paidHistoryList");if(!host)return;
 const groups=receiptGroups(),byContact=new Map();
 groups.forEach(g=>{const key=String(g.contactId);if(!byContact.has(key))byContact.set(key,{contact:g.contact,groups:[]});byContact.get(key).groups.push(g);});
 const people=[...byContact.values()].sort((a,b)=>String(a.contact.name).localeCompare(String(b.contact.name)));
 host.innerHTML=people.length?people.map(person=>{
  const id=esc(person.contact.id),allItems=person.groups.flatMap(g=>g.items),total=paymentBreakdown(allItems).net;
  return `<div class="paid-history-person">
   <button class="paid-history-person-head" type="button" data-paid-person="${id}" aria-expanded="false">
    <span class="paid-history-person-info"><b>${esc(person.contact.name)}</b><small>${person.groups.length} receipt${person.groups.length===1?"":"s"} · ${allItems.length} paid entries · ${money(total)} paid</small></span>
    <span class="paid-history-arrow" aria-hidden="true">›</span>
   </button>
   <div class="paid-history-receipts" data-paid-person-panel="${id}" hidden>
    ${person.groups.map(g=>{const b=paymentBreakdown(g.items),d=new Date(g.paidAt||Date.now());return `<div class="paid-history-receipt"><div><b>${d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}</b><small>${b.brandCount} products · ${money(b.net)} paid</small></div><button class="secondary" type="button" data-history-receipt="${esc(g.batchKey)}">View receipt ›</button></div>`;}).join("")}
   </div>
  </div>`;
 }).join(""):'<p class="hint">No paid payment history yet. Once payment rows are marked Paid, they will appear here name-wise.</p>';
 host.querySelectorAll("[data-paid-person]").forEach(btn=>btn.onclick=()=>{const panel=host.querySelector(`[data-paid-person-panel="${CSS.escape(btn.dataset.paidPerson)}"]`);if(panel){panel.hidden=!panel.hidden;btn.setAttribute("aria-expanded",String(!panel.hidden));btn.querySelector(".paid-history-arrow").textContent=panel.hidden?"›":"⌄";}});
 host.querySelectorAll("[data-history-receipt]").forEach(btn=>btn.onclick=()=>shareReceipt(btn.dataset.historyReceipt));
}


async function shareReceipt(batchKey){
 const group=receiptGroups().find(g=>String(g.batchKey)===String(batchKey));
 if(!group){alert("No paid entries found for this contact.");return;}
 const {contact,items}=group, calc=paymentBreakdown(items);
 const paidStamp=new Date(group.paidAt||items[0]?.paidAt||Date.now());
 const orderDates=items.map(x=>String(x.orderDate||"").trim()).filter(Boolean).sort();
 const orderRaw=orderDates[0]||"";
 const orderDate=orderRaw?formatPaymentDate(orderRaw):"Not recorded";
 const paymentDate=paidStamp.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"});
 const paymentTime=paidStamp.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
 const width=1000, pad=54, rowH=88, headerH=720, summaryH=340, footerH=210;
 const height=pad*2+headerH+items.length*rowH+summaryH+footerH;
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d");
 if(!ctx){alert("Could not prepare receipt image on this device.");return;}
 const round=(x,y,w,h,r,fill,stroke)=>{ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}};
 const text=(t,x,y,size,color="#173c2c",weight="400",align="left",font="Arial")=>{ctx.fillStyle=color;ctx.font=`${weight} ${size}px ${font}`;ctx.textAlign=align;ctx.fillText(String(t),x,y);ctx.textAlign="left";};
 const line=(x1,y1,x2,y2,color="#d9cbb1",w=1)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke();};
 // Calm ivory canvas with soft sage corner washes.
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,"#fbf7ed");bg.addColorStop(.55,"#f5f0e4");bg.addColorStop(1,"#f8f4e9");ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 ctx.fillStyle="#e5eadb";ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(260,0);ctx.quadraticCurveTo(180,85,0,105);ctx.closePath();ctx.fill();
 ctx.fillStyle="#e8ecdf";ctx.beginPath();ctx.moveTo(width,height);ctx.lineTo(width-240,height);ctx.quadraticCurveTo(width-150,height-85,width,height-110);ctx.closePath();ctx.fill();
 round(24,24,width-48,height-48,34,"rgba(255,255,255,.20)","#d9c59f");
 // Actual brand logo from the supplied final template.
 const logoImg=new Image();
 await new Promise(resolve=>{logoImg.onload=resolve;logoImg.onerror=resolve;logoImg.src="data:image/jpeg;base64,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";});
 if(logoImg.complete&&logoImg.naturalWidth){ctx.save();ctx.beginPath();ctx.arc(width/2,190,142,0,Math.PI*2);ctx.clip();ctx.drawImage(logoImg,width/2-142,48,284,284);ctx.restore();ctx.beginPath();ctx.arc(width/2,190,145,0,Math.PI*2);ctx.strokeStyle="#c9a45f";ctx.lineWidth=4;ctx.stroke();}
 else{text("Deals by TA",width/2,175,54,"#173c2c","700","center","Georgia");text("SHOP • REVIEW • GET REFUNDED",width/2,211,17,"#a77c32","700","center");}
 text("PAYMENT SUMMARY",width/2,365,31,"#173c2c","700","center","Georgia");
 // Minimal shopping doodles framing the heading.
 text("✈",105,300,46,"#31543c","400");text("🛒",850,300,46,"#31543c","400");
 // Customer panel
 round(64,405,width-128,120,24,"#fffaf1","#e1cda8");
 text(String(contact.name||"Customer"),100,462,34,"#173c2c","700","left","Georgia");
 text("WhatsApp  "+String(contact.phone||"—"),100,501,23,"#5b6255","400");
 text("🛍",width-155,486,55,"#31543c","400");
 // Order and payment dates
 round(64,545,width-128,120,24,"#fffaf1","#e1cda8");
 text("ORDER DATE",100,585,17,"#71815f","700");text(orderDate,100,625,25,"#203b2d","600");
 line(500,565,500,645,"#d4c4a6",2);
 text("PAYMENT DATE & TIME",535,585,17,"#71815f","700");text(paymentDate+" · "+paymentTime,535,625,23,"#203b2d","600");
 let y=705;
 // Product list heading
 round(64,y,width-128,65,20,"#7d946f","#6d8562");
 text("🛍",100,y+44,30,"#fff");text("Brand / Product",160,y+43,27,"#fff","700","left","Georgia");text("Amount",width-100,y+43,25,"#fff","700","right","Georgia");
 y+=65;
 const iconFor=item=>{
  const type=String(item.productType||item.category||"").toLowerCase();
  const name=String(item.brandName||item.productName||"").toLowerCase();
  const v=type+" "+name;
  if(/skin|cream|serum|cleanser|facewash|soap|sunscreen|lotion/.test(v))return "🧴";
  if(/makeup|lip|cosmetic|mascara|foundation|kajal/.test(v))return "💄";
  if(/fashion|cloth|shirt|dress|cap|apparel|hanger/.test(v))return "👕";
  if(/shoe|footwear|sneaker|sandal/.test(v))return "👟";
  if(/electronic|earbud|headphone|mobile|charger|gadget/.test(v))return "🎧";
  if(/gift|toy|present/.test(v))return "🎁";
  if(/home|decor|planter|lamp|kitchen|vase/.test(v))return "🏡";
  if(/grocery|food|snack/.test(v))return "🛒";
  return "🏷️";
 };
 items.forEach((item,index)=>{
  const cy=y+rowH/2;
  ctx.beginPath();ctx.arc(128,cy,29,0,Math.PI*2);ctx.fillStyle="#edf0e5";ctx.fill();
  text(iconFor(item),128,cy+13,34,"#31543c","400","center");
  const name=String(item.brandName||item.productName||"Brand");
  text(name.slice(0,38),185,cy+9,25,"#202820","600");
  text(money(item.amount),width-100,cy+9,25,"#202820","700","right");
  y+=rowH;line(92,y,width-92,y,"#e1d6c2",1);
 });
 // Small count immediately below the product list.
 y+=38;round(width/2-170,y-25,340,54,26,"#fff8e9","#d5b77e");
 text("Brand Count: "+calc.brandCount,width/2,y+10,23,"#31543c","700","center","Georgia");
 y+=78;
 round(64,y,width-128,summaryH-55,24,"#fffaf1","#e1cda8");
 text("Total Product Amount",100,y+55,26,"#28372b","600","left","Georgia");text(money(calc.gross),width-100,y+55,27,"#202820","700","right");
 line(100,y+78,width-100,y+78,"#e4d9c8",1);
 text("Campaign Support Charges",100,y+120,24,"#6f765f","400");text("− "+money(calc.charges),width-100,y+120,25,"#6f765f","600","right");
 round(82,y+155,width-164,92,42,"#6f8965","#c9a45f");
 text("Net Amount Paid",125,y+213,29,"#fffdf5","700","left","Georgia");text(money(calc.net),width-125,y+213,35,"#fffdf5","700","right");
 y+=summaryH+15;
 text("Thank you for your trust!",width/2,y+30,34,"#234632","600","center","Georgia");
 text("Deals by TA",width/2,y+76,23,"#a77c32","600","center","Georgia");
 text("SHOP • REVIEW • GET REFUNDED",width/2,y+112,15,"#71815f","700","center");
 // Export and share only the receipt image — no WhatsApp prefilled text.
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
 if(!blob){alert("Could not prepare receipt image on this device.");return;}
 const safeName=String(contact.name||"contact").replace(/[^a-z0-9]+/gi,"-");
 const file=new File([blob],`Deals-by-TA-Receipt-${safeName}.png`,{type:"image/png"});
 if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
  try{await navigator.share({files:[file],title:"Deals by TA Payment Summary"});return;}
  catch(e){if(e.name==="AbortError")return;}
 }
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 const phone=String(contact.phone||"").replace(/\D/g,"");
 if(phone)window.open("https://wa.me/"+phone,"_blank");
 alert("Receipt image downloaded. WhatsApp opened without a prefilled message. Attach the downloaded receipt image before sending.");
}
function formatPaymentDate(value){
 const raw=String(value||"").trim();
 if(!raw)return "Not recorded";
 const d=new Date(raw);
 if(!Number.isNaN(d.getTime()))return d.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"});
 const m=raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
 return m?new Date(Number(m[3]),Number(m[2])-1,Number(m[1])).toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"}):raw;
}

// Expose receipt sharing immediately so a contact timeline can share without
// requiring the user to open the Payments tab first.
window.sharePaymentReceipt = shareReceipt;
window.renderPayments=render;
document.addEventListener("DOMContentLoaded",()=>{
 if(!$("payments"))return;
 $("paymentImportBtn").addEventListener("click",importFile);
 $("paymentRegisterImportBtn")?.addEventListener("click",importRegisterCsv);
 $("paymentExportBtn").addEventListener("click",exportCsv);
 $("paymentFilter").addEventListener("change",render);
 $("paymentSearch").addEventListener("input",render);
 $("paymentDateFilter")?.addEventListener("change",render);
 $("paymentContactFilter")?.addEventListener("change",render);
 $("paymentChargeMaster")?.addEventListener("change",e=>{const checked=e.target.checked;persist(rows().map(x=>x.status!=="Paid"?{...x,chargeEnabled:checked}:x));render();});
 const actionRow=document.createElement("div");actionRow.className="payment-bulk-actions";
 const b=document.createElement("button");b.id="paySelectedBtn";b.className="primary full";b.type="button";b.textContent="Pay selected with CRED (same contact)";b.addEventListener("click",()=>pay([...selected],"cred"));
 const markBtn=document.createElement("button");markBtn.id="markSelectedPaidBtn";markBtn.className="secondary full";markBtn.type="button";markBtn.textContent="Mark selected as paid";markBtn.addEventListener("click",()=>{const ids=rows().filter(x=>selected.has(x.id)&&x.status!=="Paid").map(x=>x.id);if(!ids.length){alert("Select one or more pending payment rows first.");return;}markPaid(ids);});
 actionRow.append(b,markBtn);$("paymentQueue").before(actionRow);
 const fallback=document.createElement("p");fallback.id="credPaymentFallback";fallback.className="hint";fallback.hidden=true;$("paymentQueue").before(fallback);
 render();
});

// Reliable delegated payment-data clear action. Capture phase prevents other
// page-level handlers from swallowing the tap on mobile Safari.
function clearAllPaymentDataFromDevice(){
 const d=data();
 const activity=Array.isArray(d.activity)?d.activity:[];
 const paymentRows=activity.filter(a=>a?.type==="dd_payment"&&a.payment);
 if(!paymentRows.length){
  const status=$("paymentImportStatus");
  if(status)status.textContent="Payment data is already clear.";
  render();
  return;
 }
 const ok=window.confirm("Clear all "+paymentRows.length+" payment records from this device? This removes pending rows, paid rows and payment receipt history. Contacts, products and other app data will remain. Export a backup first.");
 if(!ok)return;
 try{
  d.activity=activity.filter(a=>!(a?.type==="dd_payment"&&a.payment));
  localStorage.setItem(DATA_KEY,JSON.stringify(d));
  selected.clear();
  const normalFile=$("paymentExcelFile"),registerFile=$("paymentRegisterCsvFile");
  if(normalFile)normalFile.value="";
  if(registerFile)registerFile.value="";
  const status=$("paymentImportStatus");
  if(status)status.textContent="Cleared "+paymentRows.length+" payment records. Pending and paid totals and receipt history have been reset.";
  const restoreStatus=$("paymentRegisterImportStatus");
  if(restoreStatus)restoreStatus.textContent="";
  window.dispatchEvent(new Event("deal-dhamaka-data-updated"));
  render();
 }catch(err){
  const status=$("paymentImportStatus");
  if(status)status.textContent="Could not clear payment data: "+(err?.message||String(err));
  window.alert("Could not clear payment data. Please check available device storage and try again.");
 }
}
document.addEventListener("click",function(event){
 const button=event.target&&event.target.closest?event.target.closest("#paymentClearBtn"):null;
 if(!button)return;
 event.preventDefault();
 event.stopPropagation();
 clearAllPaymentDataFromDevice();
},true);


function downloadPaymentTemplateFromDevice(){
 const headers=["Contact Name","Brand Name","Pending Amount","Order Date","Remarks"];
 const sample=["Example Contact","Example Brand","1250","29-11-2026","Optional note"];
 const csv=[headers,sample].map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(blob);
 const anchor=document.createElement("a");
 anchor.href=url;
 anchor.download="Deals-by-TA-Payment-Upload-Template.csv";
 anchor.style.display="none";
 document.body.appendChild(anchor);
 anchor.click();
 setTimeout(()=>{anchor.remove();URL.revokeObjectURL(url);},3000);
 const status=$("paymentImportStatus");
 if(status)status.textContent="Payment upload template generated. If Safari opens a preview, use Share → Save to Files.";
}
document.addEventListener("click",function(event){
 const button=event.target&&event.target.closest?event.target.closest("#paymentTemplateBtn"):null;
 if(!button)return;
 event.preventDefault();
 event.stopPropagation();
 downloadPaymentTemplateFromDevice();
},true);

window.addEventListener("deal-dhamaka-data-updated",render);
})();
