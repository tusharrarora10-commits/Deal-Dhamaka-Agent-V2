/* Action Center: read-only over app data; adds no records and changes none. */
(function(){
'use strict';
const KEY='dealDhamakaAgentV2', DAY=864e5;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function read(){try{const x=JSON.parse(localStorage.getItem(KEY)||'{}');return {products:x.products||[],shares:x.shares||[]};}catch(_){return {products:[],shares:[]};}}
function insights(data,now){
  const live=new Map(data.products.map(p=>[String(p.id),p]));
  const open=data.products.filter(p=>p.dealStatus!=='closed');
  const today=new Date(now);today.setHours(0,0,0,0);
  const ending=open.filter(p=>p.dealEndDate).map(p=>({p,days:Math.round((new Date(p.dealEndDate+'T00:00:00')-today)/DAY)}))
    .filter(x=>x.days<=3).sort((a,b)=>a.days-b.days);
  const low=open.map(p=>({p,left:Number(p.allottedQty||0)-data.shares.filter(s=>String(s.productId)===String(p.id)).length}))
    .filter(x=>Number(x.p.allottedQty)>0&&x.left<=2);
  const pending=data.shares.filter(s=>{const p=live.get(String(s.productId));return !s.ordered&&p&&p.dealStatus!=='closed';})
    .map(s=>({s,age:Math.floor((now-new Date(s.time).getTime())/DAY)})).filter(x=>x.age>=2).sort((a,b)=>b.age-a.age);
  return {ending,low,pending};
}
function waLink(s){
  let n=String(s.phone||'').replace(/\D/g,'');if(n.length===10)n='91'+n;
  const text='Hi '+(s.contactName||'')+', just checking on the '+(s.productName||s.brand||'deal')+' deal. Have you placed the order?';
  return n?'https://wa.me/'+n+'?text='+encodeURIComponent(text):'';
}
function csv(rows){
  const cell=v=>{let t=String(v??'');if(/^[=+\-@]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
  return [['Contact','Phone','Product','Days pending']].concat(rows.map(x=>[x.s.contactName,x.s.phone,x.s.productName,x.age])).map(r=>r.map(cell).join(',')).join('\r\n');
}
function download(rows){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff'+csv(rows)],{type:'text/csv'}));
  a.download='pending-followups.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
let last='';
function render(){
  const anchor=document.getElementById('advancedDashboard');if(!anchor)return;
  let box=document.getElementById('actionCenter');
  if(!box){box=document.createElement('div');box.id='actionCenter';anchor.before(box);last='';}
  const d=insights(read(),Date.now());
  const row=(t,sub,link)=>'<li><div><b>'+esc(t)+'</b><small>'+esc(sub)+'</small></div>'+(link?'<a target="_blank" rel="noopener" href="'+esc(link)+'">Follow up</a>':'')+'</li>';
  const group=(title,items)=>'<details'+(items.length?' open':'')+'><summary>'+title+' ('+items.length+')</summary><ul>'+(items.slice(0,8).join('')||'<li><small>Nothing to do</small></li>')+'</ul></details>';
  const html='<h3>Action Center</h3>'+
    group('Pending orders, 2+ days',d.pending.map(x=>row(x.s.contactName||'Unknown',(x.s.productName||'')+' · '+x.age+' days',waLink(x.s))))+
    group('Deals ending or overdue',d.ending.map(x=>row(x.p.name||x.p.brand,x.days<0?'End date passed':x.days===0?'Ends today':'Ends in '+x.days+' days')))+
    group('Low stock',d.low.map(x=>row(x.p.name||x.p.brand,x.left+' left')))+
    (d.pending.length?'<button type="button" id="acExport">Export all pending (CSV)</button>':'');
  if(html===last)return;last=html;box.innerHTML=html;
  const b=document.getElementById('acExport');if(b)b.onclick=()=>download(insights(read(),Date.now()).pending);
}
if(typeof module!=='undefined')module.exports={insights,waLink,csv};
if(typeof document==='undefined')return;
window.ddInsights=insights;
const style=document.createElement('style');
style.textContent='#actionCenter{background:#111a2e;color:#eef2ff;border-radius:14px;padding:14px;margin:11px 0}#actionCenter h3{margin:0 0 6px}#actionCenter summary{padding:8px 0;font-weight:700}#actionCenter ul{list-style:none;margin:0;padding:0}#actionCenter li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;border-top:1px solid #26324d}#actionCenter small{display:block;color:#a9b4cc}#actionCenter a,#actionCenter button{background:#1f9d63;color:#fff;border:0;border-radius:9px;padding:8px 11px;text-decoration:none;white-space:nowrap}';
document.head.appendChild(style);
render();setInterval(()=>{if(!document.hidden)render();},4000);
})();
