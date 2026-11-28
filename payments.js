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
function normalizeOrderDate(value){
 const raw=String(value??"").trim();if(!raw)return "";
 if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
 let m=raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
 if(m)return `${m[3]}-${String(m[2]).padStart(2,"0")}-${String(m[1]).padStart(2,"0")}`;
 const d=new Date(raw);return Number.isNaN(d.getTime())?"":d.toISOString().slice(0,10);
}
function dateLabel(value){
 const raw=normalizeOrderDate(value);if(!raw)return "Not provided";
 const d=new Date(raw+"T00:00:00");return d.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"});
}

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let selected=new Set();
let selectedContactFilters=new Set();
function data(){try{return JSON.parse(localStorage.getItem(DATA_KEY)||"{}")}catch(_){return {}}}
function rows(){return (data().activity||[]).filter(a=>a?.type==="dd_payment"&&a.payment).map(a=>a.payment)}
function contacts(){return data().contacts||[]}
function persist(list){
 const d=data(), other=(d.activity||[]).filter(a=>a?.type!=="dd_payment");
 d.activity=other.concat(list.map(x=>({id:"payment-"+x.id,type:"dd_payment",payment:x,time:Date.now()})));
 localStorage.setItem(DATA_KEY,JSON.stringify(d));
 window.dispatchEvent(new Event("deal-dhamaka-data-updated"));
}
function renderPaymentContactOptions(options){
 const list=$("paymentContactOptions"),select=$("paymentContactFilter"),toggle=$("paymentContactToggle");
 if(!list||!select||!toggle)return;
 const allSelected=selectedContactFilters.size===0;
 toggle.innerHTML=`${allSelected?"All contacts":`${selectedContactFilters.size} contacts selected`} <span>${list.hidden?"⌄":"⌃"}</span>`;
 list.innerHTML=`<label class="payment-contact-option payment-contact-all"><input type="checkbox" data-contact-all ${allSelected?"checked":""}> <b>All contacts</b></label>`+
  (options.length?options.map(([id,name])=>`<label class="payment-contact-option"><input type="checkbox" data-contact-filter="${esc(id)}" ${selectedContactFilters.has(String(id))?"checked":""}> <span>${esc(name)}</span></label>`).join(""):'<div class="payment-contact-empty">No contacts available</div>');
 const allBox=list.querySelector("[data-contact-all]");
 allBox.onchange=()=>{selectedContactFilters.clear();select.value="";render();};
 list.querySelectorAll("[data-contact-filter]").forEach(box=>box.onchange=()=>{
  const id=String(box.dataset.contactFilter);
  if(box.checked)selectedContactFilters.add(id);else selectedContactFilters.delete(id);
  select.value=selectedContactFilters.size===1?[...selectedContactFilters][0]:"";
  render();
 });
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
 const contactSelect=$("paymentContactFilter");if(contactSelect){
  const options=[...new Map(all.filter(x=>x.contactId).map(x=>[String(x.contactId),x.contactName])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  const validIds=new Set(options.map(x=>x[0]));
  selectedContactFilters=new Set([...selectedContactFilters].filter(id=>validIds.has(id)));
  contactSelect.innerHTML='<option value="">All contacts</option>'+options.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join("");
  contactSelect.value=selectedContactFilters.size===1?[...selectedContactFilters][0]:"";
  renderPaymentContactOptions(options);
 }
 const list=all.filter(x=>{
  const match=filter==="all"||(filter==="pending"&&x.status!=="Paid")||(filter==="paid"&&x.status==="Paid")||(filter==="unmatched"&&!x.contactId);
  const day=String(x.paidAt||x.importedAt||"").slice(0,10);
  return match&&(!query||norm([x.contactName,x.brandName,x.productName,x.remarks].join(" ")).includes(query))&&(!dateFilter||day===dateFilter)&&(selectedContactFilters.size===0||selectedContactFilters.has(String(x.contactId)));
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
    <small>Order date: ${esc(dateLabel(x.orderDate))}</small><small>Product amount: ${money(x.amount)} · Campaign support Charges: ${money(rowCharge(x))}</small>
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
  return (!dateFilter||day===dateFilter)&&(selectedContactFilters.size===0||selectedContactFilters.has(String(g.contactId)))&&(!query||text.includes(query));
 });
 renderLatestPaidReceipt();
 renderPaidHistory(groups);
}
function renderLatestPaidReceipt(){
 const box=$("latestPaidReceipt");if(!box)return;
 const latest=receiptGroups()[0];
 if(!latest){box.innerHTML='<p class="hint">No completed payments yet. Your latest receipt will appear here after a payment is marked paid.</p>';return;}
 const calc=paymentBreakdown(latest.items);
 const paidAt=new Date(latest.paidAt||latest.items[0]?.paidAt||Date.now());
 const stamp=paidAt.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})+" · "+paidAt.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
 const orderDates=[...new Set(latest.items.map(x=>normalizeOrderDate(x.orderDate)).filter(Boolean))];
 const orderText=orderDates.length===1?dateLabel(orderDates[0]):orderDates.length?orderDates.map(dateLabel).join(" · "):"Not provided";
 const lines=latest.items.map(x=>`<div class="latest-paid-line"><span>${esc(x.brandName||x.productName||"Brand")}</span><b>${money(x.amount)}</b></div>`).join("");
 box.innerHTML=`<div class="item latest-paid-card">
  <div class="latest-paid-top"><div><b>${esc(latest.contact.name)}</b><small>Latest payment · ${esc(stamp)}</small></div><span class="latest-paid-status">PAID</span></div>
  <div class="latest-paid-meta"><span>Order date</span><b>${esc(orderText)}</b></div>
  ${lines}
  <div class="latest-paid-total"><span>Net amount paid</span><strong>${money(calc.net)}</strong></div>
  <button class="primary full" type="button" data-share-latest-receipt="${esc(latest.batchKey)}">Share latest receipt</button>
 </div>`;
 const btn=box.querySelector("[data-share-latest-receipt]");
 if(btn)btn.onclick=()=>shareReceipt(btn.dataset.shareLatestReceipt);
}
function renderPaidHistory(groups){
 const box=$("paymentReceipts");if(!box)return;
 const template=$("receiptTemplateSelect");
 if(template){
  const saved=localStorage.getItem("dealDhamakaReceiptTemplateV1")||"luxury";
  if(template.value!==saved)template.value=saved;
 }
 box.innerHTML=groups.length?groups.map((g,i)=>{
  const calc=paymentBreakdown(g.items),dt=new Date(g.paidAt||g.items[0]?.paidAt||Date.now());
  const stamp=dt.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})+" · "+dt.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
  const brands=g.items.map(x=>`<div class="receipt-brand-line"><span>${esc(x.brandName||x.productName||"Brand")}</span><b>${money(x.amount)}</b></div>`).join("");
  const orderDates=[...new Set(g.items.map(x=>normalizeOrderDate(x.orderDate)).filter(Boolean))];
  const orderText=orderDates.length===1?dateLabel(orderDates[0]):orderDates.length?orderDates.map(dateLabel).join(" · "):"Not provided";
  return `<div class="item paid-receipt-card"><div class="sectionhead"><b>${esc(g.contact.name)}</b><span>${i===0?"LATEST PAYMENT":"PAYMENT HISTORY"}</span></div><small>Paid: ${stamp}</small><small>Order date: ${esc(orderText)}</small>${brands}<div class="receipt-summary-line">Brand count: ${calc.brandCount} · Total: ${money(calc.gross)}</div><div class="receipt-summary-line">Campaign support Charges: −${money(calc.charges)} · <b>Net paid: ${money(calc.net)}</b></div><button class="secondary" type="button" data-receipt="${esc(g.batchKey)}">${i===0?"Share latest receipt":"View / Share receipt"}</button></div>`;
 }).join(""):'<p class="hint">No paid receipts yet. Mark a payment as paid to see it here.</p>';
 box.querySelectorAll("[data-receipt]").forEach(e=>e.onclick=()=>shareReceipt(e.dataset.receipt));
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
function importRows(records,fileName){
 const cs=contacts(), old=rows(), added=[], unmatched=[];
 records.forEach((r,i)=>{
  const get=(...names)=>{const k=Object.keys(r).find(key=>names.some(n=>norm(n)===norm(key)));return k?String(r[k]??"").trim():"";};
  const name=get("Contact Name","Name","Contact","Recipient","Customer");
  const amount=Number(get("Pending Amount","Amount","Payment Amount","Payable Amount").replace(/[₹,\s]/g,""));
  if(!name||!Number.isFinite(amount)||amount<=0)return;
  const c=cs.find(x=>norm(x.name)===norm(name));
  if(!c)unmatched.push(name);
  added.push({id:`pay-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`,contactId:c?.id||"",contactName:name,upiId:c?.upiId||"",brandName:get("Brand Name","Brand"),amount,orderDate:normalizeOrderDate(get("Order Date","OrderDate","Purchase Date","Date")),remarks:get("Remarks","Description","Narration"),status:"Pending",chargeEnabled:false,importedAt:new Date().toISOString(),sourceFile:fileName});
 });
 if(!added.length){$("paymentImportStatus").textContent="No valid rows found. Required columns: Contact Name, Brand Name and Pending Amount.";return;}
 persist(old.concat(added));
 $("paymentImportStatus").textContent=`Imported ${added.length} payment rows. Unmatched contacts: ${[...new Set(unmatched)].join(", ")||"None"}.`;
 render();
}
async function importFile(){
 const f=$("paymentExcelFile").files[0];if(!f){alert("Choose an Excel or CSV file first.");return;}
 try{
  if(/\.csv$/i.test(f.name)){
   const text=await f.text(), lines=text.split(/\r?\n/).filter(Boolean);
   const parse=line=>{const out=[];let v="",q=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'&&line[i+1]==='"'){v+='"';i++;}else if(ch==='"')q=!q;else if(ch===","&&!q){out.push(v);v="";}else v+=ch;}out.push(v);return out;};
   const heads=parse(lines.shift()).map(x=>x.replace(/^\uFEFF/,"").trim());
   importRows(lines.map(l=>Object.fromEntries(parse(l).map((v,i)=>[heads[i],v]))),f.name);
  }else{
   if(!window.XLSX)throw Error("Excel reader did not load. Reload the page or import a CSV.");
   const wb=XLSX.read(await f.arrayBuffer(),{type:"array"}), ws=wb.Sheets[wb.SheetNames[0]];
   importRows(XLSX.utils.sheet_to_json(ws,{defval:""}),f.name);
  }
 }catch(e){$("paymentImportStatus").textContent="Import failed: "+e.message;}
}
function exportCsv(){
 const head=["Contact Name","WhatsApp Number","UPI ID","Brand Name","Order Date","Total Product Amount","Campaign support Charges","Net Payable","Remarks","Status","Paid At","Imported At"];
 const lines=[head,...rows().map(x=>[x.contactName,(contacts().find(c=>String(c.id)===String(x.contactId))||{}).phone||"",x.upiId,x.brandName||x.productName||"",x.orderDate||"",x.amount,rowCharge(x),Number(x.amount)-rowCharge(x),x.remarks,x.status,x.paidAt,x.importedAt])].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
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
function receiptText(contact,items){
 const calc=paymentBreakdown(items),stamp=new Date();
 const paidStamp=new Date(items[0]?.paidAt||stamp);
 const date=paidStamp.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
 const time=paidStamp.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
 return `Deals by TA — Payment Summary\nTo: ${contact.name||"Contact"}\nDate: ${date} | Time: ${time}\n${items.map(x=>`${x.brandName||x.productName||"Brand"}: ${money(x.amount)}`).join("\n")}\nBrand count: ${calc.brandCount}\nTotal product amount: ${money(calc.gross)}\nCampaign support Charges: -${money(calc.charges)}\nNET AMOUNT PAID: ${money(calc.net)}`;
}
async function shareReceipt(batchKey){
 const group=receiptGroups().find(g=>String(g.batchKey)===String(batchKey));
 if(!group){alert("No paid entries found for this contact.");return;}
 const {contact,items}=group;
 const paidAt=new Date(group.paidAt||items[0]?.paidAt||Date.now());
 const dateText=paidAt.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"});
 const timeText=paidAt.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",hour12:true});
 const orderDates=[...new Set(items.map(x=>normalizeOrderDate(x.orderDate)).filter(Boolean))];
 const orderText=orderDates.length===1?dateLabel(orderDates[0]):orderDates.length?orderDates.map(dateLabel).join(" · "):"Not provided";
 const template=localStorage.getItem("dealDhamakaReceiptTemplateV1")||$("receiptTemplateSelect")?.value||"luxury";
 const themes={
  luxury:{bg1:"#10151d",bg2:"#1b2028",panel:"#171d25",accent:"#c7b28a",text:"#f2eee6",muted:"#b8b5ad",line:"#625744",title:"PAYMENT RECEIPT"},
  minimal:{bg1:"#f4f5f8",bg2:"#e9edf3",panel:"#ffffff",accent:"#344a67",text:"#172235",muted:"#667085",line:"#cbd3df",title:"PAYMENT CONFIRMATION"},
  vibrant:{bg1:"#17102b",bg2:"#28133c",panel:"#201634",accent:"#ff8eaa",text:"#fff4fb",muted:"#d1bdd8",line:"#79518a",title:"DEALS BY TA · PAID"}
 };
 const theme=themes[template]||themes.luxury;
 const width=900, top=54, rowH=66, footer=510, height=top+630+items.length*rowH+footer;
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d");if(!ctx){alert("Could not prepare receipt image on this device.");return;}
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,theme.bg1);bg.addColorStop(1,theme.bg2);
 ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 const roundRect=(x,y,w,h,r)=>{ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();};
 roundRect(34,34,width-68,height-68,24);ctx.fillStyle=theme.panel;ctx.fill();ctx.strokeStyle=theme.accent;ctx.lineWidth=2;ctx.stroke();
 ctx.strokeStyle=template==="minimal"?"#dce2eb":"rgba(255,255,255,.12)";ctx.lineWidth=1;roundRect(49,49,width-98,height-98,18);ctx.stroke();
 ctx.fillStyle=theme.accent;ctx.fillRect(76,82,74,4);
 ctx.fillStyle=theme.text;ctx.font="600 43px Georgia, 'Times New Roman', serif";ctx.fillText("Deals by TA",76,151);
 ctx.fillStyle=theme.accent;ctx.font="600 20px Arial, sans-serif";ctx.letterSpacing="3px";ctx.fillText(theme.title,76,194);ctx.letterSpacing="0px";
 ctx.fillStyle=theme.text;ctx.font="600 30px Arial, sans-serif";ctx.fillText(String(contact.name||"Contact").slice(0,34),76,270);
 ctx.fillStyle=theme.muted;ctx.font="21px Arial, sans-serif";ctx.fillText("WhatsApp  "+String(contact.phone||"—"),76,309);
 const metaY=365;ctx.fillStyle=theme.accent;ctx.font="bold 17px Arial";ctx.fillText("ORDER DATE",76,metaY);ctx.fillText("PAYMENT DATE",475,metaY);
 ctx.fillStyle=theme.text;ctx.font="21px Arial";ctx.fillText(orderText.slice(0,32),76,metaY+34);ctx.fillText(dateText,475,metaY+34);
 ctx.fillStyle=theme.accent;ctx.font="bold 17px Arial";ctx.fillText("PAYMENT TIME",76,metaY+88);
 ctx.fillStyle=theme.text;ctx.font="21px Arial";ctx.fillText(timeText,76,metaY+120);
 let y=metaY+165;
 ctx.strokeStyle=theme.line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(76,y);ctx.lineTo(width-76,y);ctx.stroke();
 y+=47;ctx.fillStyle=theme.accent;ctx.font="bold 18px Arial";ctx.fillText("BRAND / PRODUCT",76,y);ctx.textAlign="right";ctx.fillText("AMOUNT",width-76,y);ctx.textAlign="left";
 y+=22;ctx.strokeStyle=theme.line;ctx.beginPath();ctx.moveTo(76,y);ctx.lineTo(width-76,y);ctx.stroke();
 for(const item of items){
  y+=48;ctx.fillStyle=theme.text;ctx.font="23px Arial";let brand=String(item.brandName||item.productName||"Brand");
  while(ctx.measureText(brand).width>490&&brand.length>4)brand=brand.slice(0,-4)+"…";
  ctx.fillText(brand,76,y);ctx.textAlign="right";ctx.fillText(money(item.amount),width-76,y);ctx.textAlign="left";
  y+=18;ctx.strokeStyle=theme.line;ctx.beginPath();ctx.moveTo(76,y);ctx.lineTo(width-76,y);ctx.stroke();
 }
 const calc=paymentBreakdown(items);
 y+=40;ctx.fillStyle=theme.accent;ctx.font="bold 18px Arial";ctx.fillText(`BRAND COUNT: ${calc.brandCount}`,76,y);
 y+=48;ctx.fillStyle=theme.text;ctx.font="22px Arial";ctx.fillText("TOTAL PRODUCT AMOUNT",76,y);ctx.textAlign="right";ctx.fillText(money(calc.gross),width-76,y);ctx.textAlign="left";
 y+=46;ctx.fillStyle=theme.accent;ctx.font="22px Arial";ctx.fillText("Campaign support Charges",76,y);ctx.textAlign="right";ctx.fillText("− "+money(calc.charges),width-76,y);ctx.textAlign="left";
 y+=50;ctx.fillStyle=theme.accent;ctx.font="bold 23px Arial";ctx.fillText("NET AMOUNT PAID",76,y);ctx.textAlign="right";ctx.fillStyle=theme.text;ctx.font="bold 34px Arial";ctx.fillText(money(calc.net),width-76,y+3);ctx.textAlign="left";
 y+=76;ctx.strokeStyle=theme.line;ctx.beginPath();ctx.moveTo(76,y);ctx.lineTo(width-76,y);ctx.stroke();
 y+=48;ctx.fillStyle=theme.muted;ctx.font="19px Arial";ctx.fillText("Thank you for your trust.",76,y);ctx.textAlign="right";ctx.fillStyle=theme.accent;ctx.font="italic 21px Georgia, serif";ctx.fillText("Deals by TA",width-76,y);ctx.textAlign="left";
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));if(!blob){alert("Could not prepare receipt image on this device.");return;}
 const safeName=String(contact.name||"contact").replace(/[^a-z0-9]+/gi,"-");
 const file=new File([blob],`Deals-by-TA-Receipt-${safeName}.png`,{type:"image/png"});
 // Share the image only. No caption/text is passed to the iOS share sheet.
 if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
  try{await navigator.share({files:[file],title:"Deals by TA payment receipt"});return;}
  catch(e){if(e.name==="AbortError")return;}
 }
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 alert("Receipt image downloaded. Open WhatsApp, select the recipient and attach this image. No message text has been prefilled.");
}

// Expose receipt sharing immediately so a contact timeline can share without
// requiring the user to open the Payments tab first.
window.sharePaymentReceipt = shareReceipt;
window.renderPayments=render;
document.addEventListener("DOMContentLoaded",()=>{
 if(!$("payments"))return;
 $("paymentImportBtn").addEventListener("click",importFile);
 $("paymentExportBtn").addEventListener("click",exportCsv);
 $("receiptTemplateSelect")?.addEventListener("change",e=>localStorage.setItem("dealDhamakaReceiptTemplateV1",e.target.value));
 $("paymentFilter").addEventListener("change",render);
 $("paymentSearch").addEventListener("input",render);
 $("paymentDateFilter")?.addEventListener("change",render);
 $("paymentContactFilter")?.addEventListener("change",render);
 const contactToggle=$("paymentContactToggle"),contactOptions=$("paymentContactOptions");
 contactToggle?.addEventListener("click",()=>{
  contactOptions.hidden=!contactOptions.hidden;
  contactToggle.setAttribute("aria-expanded",String(!contactOptions.hidden));
  const opts=[...$("paymentContactFilter").options].slice(1).map(o=>[o.value,o.textContent]);
  renderPaymentContactOptions(opts);
 });
 document.addEventListener("pointerdown",e=>{
  if(!e.target.closest(".payment-contact-picker")&&contactOptions){
   contactOptions.hidden=true;
   contactToggle?.setAttribute("aria-expanded","false");
  }
 });
 $("paymentChargeMaster")?.addEventListener("change",e=>{const checked=e.target.checked;persist(rows().map(x=>x.status!=="Paid"?{...x,chargeEnabled:checked}:x));render();});
 const actionRow=document.createElement("div");actionRow.className="payment-bulk-actions";
 const b=document.createElement("button");b.id="paySelectedBtn";b.className="primary full";b.type="button";b.textContent="Pay selected with CRED (same contact)";b.addEventListener("click",()=>pay([...selected],"cred"));
 const markBtn=document.createElement("button");markBtn.id="markSelectedPaidBtn";markBtn.className="secondary full";markBtn.type="button";markBtn.textContent="Mark selected as paid";markBtn.addEventListener("click",()=>{const ids=rows().filter(x=>selected.has(x.id)&&x.status!=="Paid").map(x=>x.id);if(!ids.length){alert("Select one or more pending payment rows first.");return;}markPaid(ids);});
 actionRow.append(b,markBtn);$("paymentQueue").before(actionRow);
 const fallback=document.createElement("p");fallback.id="credPaymentFallback";fallback.className="hint";fallback.hidden=true;$("paymentQueue").before(fallback);
 render();
});
window.addEventListener("deal-dhamaka-data-updated",render);
})();
