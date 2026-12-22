(function(){
'use strict';
const $=id=>document.getElementById(id);
const data=()=>{try{return JSON.parse(localStorage.getItem('dealDhamakaAgentV2')||'{}');}catch(_){return {};}};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
function copyProduct(id){
  const p=(data().products||[]).find(p=>String(p.id)===String(id));if(!p)return;
  const c=JSON.parse(JSON.stringify(p));
  ['id','createdAt','updatedAt','closedAt','dealStatus','dealEndDate'].forEach(k=>delete c[k]);
  c.dealStartDate=new Date().toLocaleDateString('en-CA');
  window.addProduct(c);
  const t=$('modalTitle');if(t)t.textContent='Copy product';
}
window.ddPerson=function(id){
  const d=data(),c=(d.contacts||[]).find(c=>String(c.id)===String(id));if(!c)return;
  const name=String(c.name||'').trim().toLowerCase();
  const pending=(d.shares||[]).filter(s=>String(s.contactId)===String(c.id)&&!s.ordered);
  const due=(d.activity||[]).filter(a=>a&&a.type==='dd_payment'&&a.payment&&a.payment.status==='Pending').map(a=>a.payment)
    .filter(p=>p.contactId?String(p.contactId)===String(c.id):String(p.contactName||'').trim().toLowerCase()===name);
  const amount=due.reduce((t,p)=>t+(Number(p.amount)||0),0);
  $('find')?.remove();
  const o=el('div');o.id='find';
  const close=el('button','✕','hbtn');close.type='button';close.setAttribute('aria-label','Close person card');close.onclick=()=>o.remove();
  o.append(close,el('h2',c.name),el('p',c.phone||'No number saved'),
    el('h3','Pending product amount: ₹'+amount.toLocaleString('en-IN')),el('h3','Pending orders: '+pending.length));
  pending.slice(0,10).forEach(s=>o.append(el('p',s.productName||s.brand||'Deal')));
  if(pending.length>10)o.append(el('p','and '+(pending.length-10)+' more'));
  const action=(label,fn)=>{const b=el('button',label,'hit');b.type='button';b.onclick=()=>{o.remove();fn();};o.append(b);};
  action('Share deal',()=>{window.showPage('send');const f=$('sendContactSearch');if(f){f.value=c.name;f.dispatchEvent(new Event('input',{bubbles:true}));}});
  let n=String(c.phone||'').replace(/\D/g,'');if(n.length===10)n='91'+n;
  if(n&&pending.length)action('Follow up on WhatsApp',()=>window.open('https://wa.me/'+n+'?text='+encodeURIComponent('Hi '+c.name+', have you placed the order for '+[...new Set(pending.map(s=>s.productName||s.brand||'the deal'))].join(', ')+'?'),'_blank'));
  action('Receipts',()=>{window.showPage('paid-history');const b=[...document.querySelectorAll('[data-paid-person]')].find(b=>b.dataset.paidPerson===String(c.id));
    if(!b)return alert('No paid receipts found for '+c.name+' yet.');b.click();b.scrollIntoView();});
  document.body.appendChild(o);
};
document.addEventListener('click',e=>{
  const copy=e.target.closest('[data-copy]'),person=e.target.closest('[data-person]');
  if(copy)copyProduct(copy.dataset.copy);else if(person)window.ddPerson(person.dataset.person);
});
})();
