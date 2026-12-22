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
function rowCharge(x){if(x.status==="Cancelled"||x.deletedAt)return 0;if(x.status==="Paid"&&Number.isFinite(Number(x.appliedCharge)))return Number(x.appliedCharge);const enabled=x.chargeEnabled===undefined?x.status==="Paid":x.chargeEnabled===true;return enabled?campaignCharge(x.amount):0;}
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
function renderLatestReceiptSummaries(groups){
 const old=document.querySelector(".payment-latest-receipts");if(old)old.remove();
 if(!groups.length)return;
 const latestByContact=new Map();
 groups.forEach(g=>{
  const key=String(g.contactId),prev=latestByContact.get(key);
  if(!prev||new Date(g.paidAt||0)>new Date(prev.paidAt||0))latestByContact.set(key,g);
 });
 const latest=[...latestByContact.values()].sort((a,b)=>new Date(b.paidAt||0)-new Date(a.paidAt||0));
 const block=document.createElement("section");block.className="payment-latest-receipts card";
 block.innerHTML='<h3>Latest payment receipt summary</h3><p class="hint">Most recent paid receipt for the selected contact</p>'+latest.map(g=>{
  const b=paymentBreakdown(g.items),d=new Date(g.paidAt||Date.now());
  const orderDates=[...new Set(g.items.map(x=>formatPaymentDate(x.orderDate)).filter(x=>x!=="Not recorded"))];
  return `<article class="payment-latest-receipt">
   <div class="payment-latest-head"><b>${esc(g.contact?.name||"Contact")}</b><small>${d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})} · ${b.brandCount} entries</small></div>
   <div class="payment-latest-brands">${g.items.map(x=>`<span>${esc(x.brandName||x.productName||"Product")} · ${money(x.amount)}</span>`).join("")}</div>
   <div class="payment-latest-total"><span>Order date <b>${esc(orderDates.length===0?"Not recorded":orderDates.length===1?orderDates[0]:"Multiple order dates")}</b></span><span>Product amount <b>${money(b.gross)}</b></span><span>Campaign support Charges <b>− ${money(b.charges)}</b></span><span class="net">Net amount paid <b>${money(b.net)}</b></span></div>
   <button class="secondary full" type="button" data-inline-receipt="${esc(g.batchKey)}">View / share latest receipt</button>
  </article>`;
 }).join("");
 const queue=$("paymentQueue");if(queue)queue.after(block);
 block.querySelectorAll("[data-inline-receipt]").forEach(btn=>btn.onclick=()=>shareReceipt(btn.dataset.inlineReceipt));
}
function render(){
 const stored=rows(), all=stored.filter(x=>x.status!=="Cancelled"&&!x.deletedAt), filter=$("paymentFilter")?.value||"all", query=norm($("paymentSearch")?.value), dateFilter=$("paymentDateFilter")?.value||"", contactFilter=$("paymentContactFilter")?.value||"";
 const pending=all.filter(x=>x.status!=="Paid"), paid=all.filter(x=>x.status==="Paid");
 const pb=paymentBreakdown(pending), paidB=paymentBreakdown(paid), allB=paymentBreakdown(all);
 const master=$("paymentChargeMaster");if(master){master.checked=pending.length>0&&pending.every(x=>x.chargeEnabled===true);master.indeterminate=pending.some(x=>x.chargeEnabled===true)&&!master.checked;}
 const brands=[...new Set(pending.map(x=>String(x.brandName||x.productName||"Unspecified brand").trim()))].sort((a,b)=>a.localeCompare(b));
 const brandBox=$("paymentBrandCharges");if(brandBox){brandBox.innerHTML=brands.length?brands.map(brand=>{const items=pending.filter(x=>String(x.brandName||x.productName||"Unspecified brand").trim()===brand),checked=items.every(x=>x.chargeEnabled===true),mixed=items.some(x=>x.chargeEnabled===true)&&!checked;return `<label class="payment-brand-choice"><input type="checkbox" data-charge-brand="${esc(brand)}" ${checked?'checked':''} data-mixed="${mixed}"><span><b>${esc(brand)}</b><small>${items.length} pending · potential charge ${money(items.reduce((sum,x)=>sum+campaignCharge(x.amount),0))}</small></span></label>`;}).join(""):'<p class="hint">Import payment rows to select charges brand-wise.</p>';brandBox.querySelectorAll('[data-charge-brand]').forEach(input=>{input.indeterminate=input.dataset.mixed==='true';input.onchange=()=>{const brand=input.dataset.chargeBrand;persist(rows().map(x=>x.status!=="Paid"&&String(x.brandName||x.productName||"Unspecified brand").trim()===brand?{...x,chargeEnabled:input.checked}:x));render();};});}
 $("paymentPendingTotal").textContent=money(pb.gross);
 if($("paymentImportedTotal"))$("paymentImportedTotal").textContent=money(allB.gross);
 $("paymentPendingCount").textContent=pending.length;
 $("paymentPaidTotal").textContent=money(paidB.net);
 if($("paymentCampaignCharges"))$("paymentCampaignCharges").textContent=money(allB.charges);
 if($("paymentNetPayable"))$("paymentNetPayable").textContent=money(pb.net);
 $("paymentUnmatchedCount").textContent=all.filter(x=>!x.contactId).length;
 const contactSelect=$("paymentContactFilter");if(contactSelect){
  const current=contactSelect.value;
  // In Pending mode, list only contacts that actually have pending payment rows.
  const contactSource=filter==="pending"?pending:filter==="paid"?paid:all;
  const options=[...new Map(contactSource.filter(x=>x.contactId).map(x=>[String(x.contactId),x.contactName])).entries()].sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
  const validCurrent=options.some(([id])=>id===String(current));
  contactSelect.innerHTML='<option value="">All contacts</option>'+options.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join("");
  contactSelect.value=validCurrent?current:"";
 }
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
    ${x.orderDate?`<small>Order date: ${esc(formatPaymentDate(x.orderDate))}</small>`:""}
    ${x.paidAt?`<small>Payment date: ${esc(new Date(x.paidAt).toLocaleString("en-IN"))}</small>`:""}
   </div>
   <div class="payment-actions">
    ${x.status!=="Paid"?`<button class="primary" type="button" data-pay-one="${esc(x.id)}" ${!x.upiId?"disabled":""}>Pay with CRED</button><button class="secondary" type="button" data-pay-other="${esc(x.id)}" ${!x.upiId?"disabled":""}>Other UPI</button><button class="secondary" type="button" data-mark-paid="${esc(x.id)}">Mark paid</button><button class="danger" type="button" data-delete-payment="${esc(x.id)}" aria-label="Delete pending payment row">Delete</button>`:`<small>Paid</small>`}
   </div>
  </div>`;
 }).join(""):'<p class="hint">No payment rows match this filter.</p>';
$("paymentQueue").querySelectorAll("[data-payment-details]").forEach(e=>e.onclick=()=>{const panel=$("paymentQueue").querySelector(`[data-payment-detail-panel="${CSS.escape(e.dataset.paymentDetails)}"]`);if(panel){panel.hidden=!panel.hidden;e.textContent=panel.hidden?"Details":"Hide";}});
document.querySelectorAll("[data-inline-receipt]").forEach(e=>e.onclick=()=>shareReceipt(e.dataset.inlineReceipt));
 $("paymentQueue").querySelectorAll("[data-pay-select]").forEach(e=>e.onchange=()=>{e.checked?selected.add(e.dataset.paySelect):selected.delete(e.dataset.paySelect);});
 $("paymentQueue").querySelectorAll("[data-pay-one]").forEach(e=>e.onclick=()=>pay([e.dataset.payOne]));
 $("paymentQueue").querySelectorAll("[data-pay-other]").forEach(e=>e.onclick=()=>pay([e.dataset.payOther],"other"));
 $("paymentQueue").querySelectorAll("[data-mark-paid]").forEach(e=>e.onclick=()=>markPaid([e.dataset.markPaid]));
 $("paymentQueue").querySelectorAll("[data-delete-payment]").forEach(e=>e.onclick=()=>deletePendingPayment(e.dataset.deletePayment));
 const groups=receiptGroups().filter(g=>{
  const day=String(g.paidAt||"").slice(0,10);
  const text=norm([g.contact?.name,...g.items.map(x=>x.brandName||x.productName||"")].join(" "));
  return (!dateFilter||day===dateFilter)&&(!contactFilter||String(g.contactId)===contactFilter)&&(!query||text.includes(query));
 });
 // Only show the latest receipt belonging to the currently selected contact.
 // If no contact is selected, keep this section hidden rather than listing every contact.
 const selectedContactId=$("paymentContactFilter")?.value||"";
 renderLatestReceiptSummaries(selectedContactId
  ? receiptGroups().filter(g=>String(g.contactId)===String(selectedContactId))
  : []);
 renderPaidHistory();
}
function deletePendingPayment(id){
 const current=rows(),row=current.find(x=>String(x.id)===String(id));
 if(!row)return;
 if(row.status==="Paid"){alert("Paid payment rows are protected. Use the refund workflow if a paid order was cancelled or refunded.");return;}
 if(row.status==="Cancelled"||row.deletedAt)return;
 const label=[row.contactName,row.brandName||row.productName||"Payment"].filter(Boolean).join(" · ");
 if(!confirm(`Delete this pending payment row?\\n\\n${label} — ${money(row.amount)}\\n\\nIt will be removed from the active queue and totals. The cancellation will sync to your other devices.`))return;
 selected.delete(String(row.id));
 persist(current.map(x=>String(x.id)===String(row.id)?{...x,status:"Cancelled",deletedAt:new Date().toISOString(),cancellationReason:"Manually deleted from payment queue"}:x));
 render();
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
 const cs=contacts(),paid=rows().filter(x=>String(x.status||"").trim().toLowerCase()==="paid"),groups=new Map();
 paid.forEach(x=>{
  // Older imported/legacy paid rows may have a contact name but no current contactId.
  const matched=cs.find(c=>x.contactId&&String(c.id)===String(x.contactId))||cs.find(c=>norm(c.name)===norm(x.contactName));
  const resolvedId=matched?String(matched.id):String(x.contactId||("legacy-name-"+norm(x.contactName)));
  const d=new Date(x.paidAt||x.importedAt||Date.now()),legacyMinute=Number.isNaN(d.getTime())?"unknown":d.toISOString().slice(0,16);
  const batchKey=String(x.paymentBatchId||("legacy-"+resolvedId+"-"+legacyMinute)),key=resolvedId+"|"+batchKey;
  if(!groups.has(key))groups.set(key,{contactId:resolvedId,batchKey,items:[],paidAt:x.paidAt||x.importedAt||"",contact:matched||{id:resolvedId,name:x.contactName||"Former contact",phone:x.phone||""}});
  const g=groups.get(key);g.items.push(x);if(String(x.paidAt||"")>String(g.paidAt||""))g.paidAt=x.paidAt;
 });
 return [...groups.values()].sort((a,b)=>new Date(b.paidAt||0)-new Date(a.paidAt||0));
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
 const {contact,items}=group,calc=paymentBreakdown(items);
 const paidStamp=new Date(group.paidAt||items[0]?.paidAt||Date.now());
 const date=paidStamp.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"});
 const time=paidStamp.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
 // Approved Deals by TA receipt: deep navy, double champagne-gold frame,
 // original circular logo, and dynamic Order Date | Brand | Amount table.
 const W=1064, rowH=items.length>16?56:68;
 const tableTop=520, firstRowY=tableTop+70;
 const summaryY=firstRowY+items.length*rowH+8;
 const footerLineY=summaryY+54+46+56+80;
 const H=Math.max(1479,footerLineY+270);
 const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext("2d");if(!ctx){alert("Could not prepare receipt image.");return;}
 const navy="#081326",gold="#e8c46f",innerGold="#b8944d",muted="#c1cad8",white="#f7f5f0";
 ctx.fillStyle=navy;ctx.fillRect(0,0,W,H);
 const rr=(x,y,w,h,r)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);};
 rr(22,22,W-44,H-44,30);ctx.strokeStyle=gold;ctx.lineWidth=5;ctx.stroke();
 rr(40,40,W-80,H-80,25);ctx.strokeStyle=innerGold;ctx.lineWidth=1.8;ctx.stroke();
 const sans="Arial, Helvetica, sans-serif",serif="Georgia, 'Times New Roman', serif";
 const txt=(v,x,y,size,color=white,weight="400",align="left",family=sans)=>{
  ctx.font=weight+" "+size+"px "+family;ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="alphabetic";
  ctx.fillText(String(v??""),x,y);
 };
 // Header
 ctx.fillStyle=gold;ctx.fillRect(78,83,94,7);
 txt("Deals by TA",78,166,55,white,"700","left",serif);
 txt("P A Y M E N T  S U M M A R Y",80,208,21,gold,"700");
 const logo=new Image();
 await new Promise(resolve=>{logo.onload=resolve;logo.onerror=resolve;logo.src="deals-by-ta-logo.png";});
 if(logo.complete&&logo.naturalWidth)ctx.drawImage(logo,724,58,270,270);
 // Contact details
 txt(contact.name||"Customer",80,310,36,white,"700");
 txt("WhatsApp  "+String(contact.phone||"—"),80,354,25,muted);
 // Payment date and time
 txt("PAYMENT DATE",80,414,20,gold,"700");txt(date,80,458,27,white);
 txt("PAYMENT TIME",560,414,20,gold,"700");txt(time,560,458,27,white);
 ctx.beginPath();ctx.moveTo(78,500);ctx.lineTo(986,500);ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.stroke();
 // Three-column product table
 txt("ORDER DATE",80,tableTop,21,gold,"700");
 txt("BRAND",360,tableTop,21,gold,"700");
 txt("AMOUNT",986,tableTop,21,gold,"700","right");
 ctx.beginPath();ctx.moveTo(78,tableTop+25);ctx.lineTo(986,tableTop+25);ctx.strokeStyle="#718096";ctx.lineWidth=1.2;ctx.stroke();
 let y=firstRowY;
 const dateFont=items.length>16?20:23, itemFont=items.length>16?21:24;
 items.forEach(it=>{
  const orderDate=formatPaymentDate(it.orderDate);
  const label=String(it.brandName||it.productName||"Product").trim();
  const maxChars=items.length>16?34:42;
  txt(orderDate,80,y,dateFont,white,"400");
  txt(label.length>maxChars?label.slice(0,maxChars-1)+"…":label,360,y,itemFont,white,"400");
  txt(money(it.amount),986,y,itemFont,white,"400","right");
  y+=rowH;
  ctx.beginPath();ctx.moveTo(78,y-26);ctx.lineTo(986,y-26);ctx.strokeStyle="#39485d";ctx.lineWidth=1;ctx.stroke();
 });
 y=summaryY;
 ctx.beginPath();ctx.moveTo(78,y-18);ctx.lineTo(986,y-18);ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.stroke();
 txt("BRAND COUNT: "+calc.brandCount,80,y+12,23,gold,"700");y+=54;
 txt("TOTAL PRODUCT AMOUNT",80,y,25,white,"400");txt(money(calc.gross),986,y,25,white,"400","right");y+=46;
 txt("Campaign support Charges",80,y,24,gold,"400");txt("− "+money(calc.charges),986,y,24,gold,"400","right");y+=56;
 txt("NET AMOUNT PAID",80,y,30,gold,"700");txt(money(calc.net),986,y,39,white,"700","right");y+=80;
 ctx.beginPath();ctx.moveTo(78,y);ctx.lineTo(986,y);ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.stroke();y+=58;
 txt("Thank you for your trust.",80,y,24,white,"400");
 txt("Deals by TA",986,y,28,gold,"italic","right",serif);y+=43;
 txt("A payment summary prepared for your records",80,y,18,muted);
 const art=(window.ddReceiptAlt&&window.ddReceiptAlt({contact,items,calc,date,time,logo}))||canvas;
 const blob=await new Promise(resolve=>art.toBlob(resolve,"image/png"));
 if(!blob){alert("Could not prepare receipt image.");return;}
 const safeName=String(contact.name||"contact").replace(/[^a-z0-9]+/gi,"-");
 const file=new File([blob],`Deals-by-TA-Payment-Summary-${safeName}.png`,{type:"image/png"});
 if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
  try{await navigator.share({files:[file]});return;}catch(e){if(e.name==="AbortError")return;}
 }
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 const phone=String(contact.phone||"").replace(/\D/g,"");if(phone)window.open("https://wa.me/"+phone,"_blank");
 alert("Payment summary downloaded. WhatsApp opened; attach the image before sending.");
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
