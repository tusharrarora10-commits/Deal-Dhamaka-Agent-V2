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
  const name=String(c.name||'').trim(),lower=name.toLowerCase();
  const shares=(d.shares||[]).filter(s=>String(s.contactId)===String(c.id)),pending=shares.filter(s=>!s.ordered),done=shares.length-pending.length;
  const lines=(d.activity||[]).filter(a=>a&&a.type==='dd_payment'&&a.payment).map(a=>a.payment)
    .filter(p=>p.contactId?String(p.contactId)===String(c.id):String(p.contactName||'').trim().toLowerCase()===lower);
  const of=st=>lines.filter(p=>p.status===st),sum=a=>'₹'+a.reduce((t,p)=>t+(Number(p.amount)||0),0).toLocaleString('en-IN');
  const pct=shares.length?Math.round(done/shares.length*100):0,w=name.split(/\s+/);
  const initials=((w[0]||'?')[0]+(w.length>1?w[w.length-1][0]:'')).toUpperCase();
  $('find')?.remove();$('person')?.remove();
  const o=el('div');o.id='person';o.setAttribute('role','dialog');o.setAttribute('aria-label','Person card');
  const hero=el('div',null,'pc-hero');
  hero.innerHTML='<svg class="pc-art" viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><circle cx="40" cy="40" r="110" fill="#ff5fa2" opacity=".55"/><circle cx="360" cy="70" r="130" fill="#ffb020" opacity=".5"/><circle cx="220" cy="300" r="140" fill="#2fd3b5" opacity=".45"/><path d="M0 215C80 160 150 270 250 215S350 170 390 200V300H0Z" fill="#101a35" opacity=".65"/><g fill="none" stroke="#fff" stroke-width="2" opacity=".45"><path d="M28 180q25-35 50 0t50 0"/><circle cx="330" cy="190" r="14"/><path d="M300 30l8 18 18 8-18 8-8 18-8-18-18-8 18-8z"/></g></svg>';
  const close=el('button','✕','pc-x');close.type='button';close.setAttribute('aria-label','Close person card');close.onclick=()=>o.remove();
  const ring=el('div',null,'pc-ring');ring.style.setProperty('--p',pct);ring.append(el('b',initials));
  hero.append(close,ring,el('h2',name),el('p',c.phone||'No number saved'),el('p',done+' of '+shares.length+' deals ordered ('+pct+'%)'));
  const stats=el('div',null,'pc-stats');
  [[pending.length,'Pending orders'],[sum(of('Pending')),'Pending product amount'],[sum(of('Paid')),'Paid amount'],[of('Paid').length,'Paid lines']].forEach(([v,l])=>{const t=el('div');t.append(el('b',v),el('small',l));stats.append(t);});
  const grid=el('div',null,'pc-grid');
  const action=(icon,label,color,fn,keep)=>{const b=el('button');b.type='button';const i=el('span',icon);i.style.background=color;b.append(i,label);b.onclick=()=>{if(!keep)o.remove();fn(b);};grid.append(b);};
  const open=u=>window.open(u,'_blank','noopener');
  const copy=text=>b=>{const t=b.lastChild;(navigator.clipboard?navigator.clipboard.writeText(text):Promise.reject()).then(()=>{t.textContent='Copied ✓';},()=>prompt('Copy this:',text));};
  let n=String(c.phone||'').replace(/\D/g,'');if(n.length===10)n='91'+n;
  const profile=String(c.amazonProfileUrl||c.amazonProfile||'').trim();
  if(n){action('💬','WhatsApp','#1f9d63',()=>open('https://wa.me/'+n));action('📞','Call','#2f6fed',()=>{location.href='tel:+'+n;});}
  if(n&&pending.length)action('⏰','Follow up','#c2571a',()=>open('https://wa.me/'+n+'?text='+encodeURIComponent('Hi '+name+', have you placed the order for '+[...new Set(pending.map(s=>s.productName||s.brand||'the deal'))].join(', ')+'?')));
  action('🚀','Share deal','#a8327a',()=>{window.showPage('send');const f=$('sendContactSearch');if(f){f.value=name;f.dispatchEvent(new Event('input',{bubbles:true}));}});
  action('🧾','Receipts','#6b4bd6',()=>{window.showPage('paid-history');const b=[...document.querySelectorAll('[data-paid-person]')].find(b=>b.dataset.paidPerson===String(c.id));
    if(!b)return alert('No paid receipts found for '+name+' yet.');b.click();b.scrollIntoView();});
  action('💰','Payments','#8a6418',()=>window.showPage('payments'));
  action('🕒','Timeline','#0f7c86',()=>{window.showPage('contacts');const f=$('contactSearch');if(f){f.value=name;f.dispatchEvent(new Event('input',{bubbles:true}));}
    document.querySelector('[data-timeline="'+CSS.escape(String(c.id))+'"]')?.click();});
  action('✏️','Edit person','#48577d',()=>window.addContact(c));
  if(/^https?:\/\//i.test(profile)){action('🛒','Amazon profile','#b45309',()=>open(profile));action('🔗','Copy profile','#355c9a',copy(profile),true);}
  if(c.upiId)action('🏦','Copy UPI ID','#22735a',copy(c.upiId),true);
  if(c.phone)action('📋','Copy number','#5b4b8a',copy(String(c.phone)),true);
  o.append(hero,stats,el('h3','Go to'),grid);
  if(pending.length){o.append(el('h3','Waiting for order'));const chips=el('div',null,'pc-chips');pending.forEach(s=>chips.append(el('span',s.productName||s.brand||'Deal')));o.append(chips);}
  document.body.appendChild(o);
};
document.addEventListener('click',e=>{
  const copy=e.target.closest('[data-copy]'),person=e.target.closest('[data-person]');
  if(copy)copyProduct(copy.dataset.copy);else if(person)window.ddPerson(person.dataset.person);
});
})();
