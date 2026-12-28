(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const data=()=>{try{return JSON.parse(localStorage.getItem('dealDhamakaAgentV2')||'{}');}catch(_){return {};}};
const go=p=>window.showPage&&window.showPage(p);
const inr=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const cache={};
function panel(id,parent,html,before){
  if(!parent)return;let el=$(id);
  if(!el){el=document.createElement('div');el.id=id;parent.insertBefore(el,before||parent.firstChild);delete cache[id];}
  if(cache[id]!==html){cache[id]=html;el.innerHTML=html;}return el;
}
const tiles=a=>'<div class="tiles">'+a.map(([n,l,p])=>p?'<button type="button" data-go="'+p+'"><b>'+n+'</b>'+l+'</button>':'<div><b>'+n+'</b>'+l+'</div>').join('')+'</div>';
function home(d,pay){
  const viz=$('viz');if(!viz||!window.ddInsights)return;
  const i=window.ddInsights({products:d.products||[],shares:d.shares||[]},Date.now());
  const waiting=pay.filter(x=>x.status==='Pending').length;
  const cards=(d.products||[]).filter(p=>p.dealStatus!=='closed').slice(0,8).map(p=>{
    const all=Number(p.allottedQty)||0,used=(d.shares||[]).filter(s=>String(s.productId)===String(p.id)).length;
    const days=p.dealEndDate?Math.ceil((new Date(p.dealEndDate+'T23:59:59')-Date.now())/864e5)-1:null;
    return '<article><b>'+esc(p.name||p.brand)+'</b><div class="meter"><i style="width:'+(all?Math.min(100,used/all*100):0)+'%"></i></div><small>'+(all?Math.max(0,all-used)+' units left':'No unit limit set')+'<br>'+(days===null?'No end date':days<0?'End date passed':days===0?'Ends today':days+' days left')+'</small></article>';
  }).join('');
  panel('today',viz.parentNode,'<h3>Today</h3>'+tiles([[i.pending.length,'follow-ups','dashboard'],[i.ending.length,'ending or overdue','products'],[waiting,'payment lines due','payments']])+(cards?'<h3>Active deals</h3><div class="swipe">'+cards+'</div>':''),viz);
}
function finance(pay){
  const sum=a=>a.reduce((t,x)=>t+(Number(x.amount)||0),0),paid=pay.filter(x=>x.status==='Paid');
  const months=[...Array(6)].map((_,i)=>{const m=new Date();m.setDate(1);m.setMonth(m.getMonth()-5+i);
    return [m.toLocaleDateString('en-IN',{month:'short'}),sum(paid.filter(x=>{const t=new Date(x.paidAt);return t.getMonth()===m.getMonth()&&t.getFullYear()===m.getFullYear();}))];});
  const max=Math.max(1,...months.map(m=>m[1]));
  panel('money',$('payments'),tiles([[inr(sum(pay.filter(x=>x.status==='Pending'))),'pending'],[inr(sum(paid)),'paid'],[paid.length,'paid lines']])+'<div class="vz"><h3>Paid product amount, 6 months</h3><div class="bars">'+months.map(([l,v])=>'<div><span>'+(v?inr(v):'0')+'</span><i style="height:'+v/max*75+'%"></i>'+l+'</div>').join('')+'</div></div>');
}
function orders(d){
  const s=d.shares||[],o=s.filter(x=>x.ordered).length;
  ['history','tracking','recipients'].forEach(id=>panel(id+'Sum',$(id),'<div class="vz">'+o+' ordered, '+(s.length-o)+' not marked ordered<div class="meter"><i style="width:'+(s.length?o/s.length*100:0)+'%"></i></div></div>'));
}
function avatar(el){
  const n=el.querySelector('h3')?.textContent.trim()||'?',a=document.createElement('div');
  a.className='avatar';const w=n.split(/\s+/);a.textContent=(w[0][0]+(w.length>1?w[w.length-1][0]:'')).toUpperCase();a.style.background='hsl('+[...n].reduce((h,c)=>h+c.charCodeAt(0),0)%360+' 70% 70%)';
  el.querySelector('h3')?.before(a);
}
let follow=false;
function lists(d){
  document.querySelectorAll('#contactsList .item').forEach(el=>{
    const n=c=>Number(el.querySelector(c+' strong')?.textContent)||0,s=n('.contact-shared-count'),o=n('.contact-ordered-count');
    if(!el.dataset.ui){el.dataset.ui=1;avatar(el);el.querySelector('.contact-main')?.insertAdjacentHTML('beforeend','<div class="meter"><i style="width:'+(s?Math.min(100,o/s*100):0)+'%"></i></div><small>'+o+' of '+s+' ordered</small>');}
    el.style.display=follow&&s<=o?'none':'';
  });
  document.querySelectorAll('#productsList .item').forEach(el=>{
    if(el.dataset.ui)return;el.dataset.ui=1;avatar(el);
    const ids=[...el.querySelectorAll('button')].flatMap(b=>Object.values(b.dataset));
    const p=(d.products||[]).find(p=>ids.includes(String(p.id)));if(!p||!Number(p.allottedQty))return;
    const used=(d.shares||[]).filter(s=>String(s.productId)===String(p.id)).length;
    el.querySelector('h3').insertAdjacentHTML('afterend','<div class="meter"><i style="width:'+Math.min(100,used/p.allottedQty*100)+'%"></i></div><small>'+used+' of '+esc(p.allottedQty)+' shared</small>');
  });
  const l=$('contactsList');
  if(l&&!$('chip')){const b=document.createElement('button');b.id='chip';b.type='button';b.className='secondary chip';b.textContent='Needs follow-up';b.onclick=()=>{follow=!follow;b.classList.toggle('on',follow);lists(data());};l.before(b);}
}
function share(){
  const n=id=>document.querySelectorAll('#'+id+' input:checked').length,p=n('sendProducts'),c=n('sendContacts'),msg=$('message');
  panel('steps',$('send'),'<div class="steps"><div class="'+(p?'on':'')+'">Deals: '+p+'</div><div class="'+(c?'on':'')+'">People: '+c+'</div><div class="'+(p&&c?'on':'')+'">Send</div></div>',$('send')?.children[1]);
  if(msg){let b=$('bubble');if(!b){b=document.createElement('div');b.id='bubble';b.className='bubble';(msg.closest('label')||msg).after(b);}const t=msg.value||'Your WhatsApp preview appears here.';if(b.textContent!==t)b.textContent=t;}
}
function search(){
  const o=document.createElement('div');o.id='find';
  o.innerHTML='<button type="button" class="hbtn" aria-label="Close search">✕</button><input type="search" placeholder="Search products and people"><div></div>';
  document.body.appendChild(o);const input=o.querySelector('input'),out=o.lastChild,d=data();
  o.querySelector('button').onclick=()=>o.remove();
  input.oninput=()=>{const q=input.value.trim().toLowerCase();out.textContent='';if(!q)return;
    [['products','productSearch',d.products||[]],['contacts','contactSearch',d.contacts||[]]].forEach(([page,box,list])=>
      list.filter(x=>[x.name,x.brand,x.phone].join(' ').toLowerCase().includes(q)).slice(0,6).forEach(x=>{
        const b=document.createElement('button');b.type='button';b.className='hit';b.textContent=(page==='products'?'Product: ':'Person: ')+(x.name||x.brand);
        b.onclick=()=>{o.remove();if(page==='contacts'&&window.ddPerson)return window.ddPerson(x.id);go(page);const f=$(box);if(f){f.value=x.name||x.brand;f.dispatchEvent(new Event('input',{bubbles:true}));}};out.appendChild(b);
      }));
    if(!out.children.length)out.textContent='No match. Try a name, brand or number.';};
  input.focus();
}
const top=document.querySelector('.topbar');
[['⌕','Search',search],['☰','More screens',()=>go('more')],['⚙','Settings',()=>go('settings')]].forEach(([i,l,f])=>{
  const b=document.createElement('button');b.type='button';b.className='hbtn';b.textContent=i;b.setAttribute('aria-label',l);b.onclick=f;top?.appendChild(b);});
const names={products:'Deals',contacts:'People',payments:'Finance'};
document.querySelectorAll('.tabbar button').forEach(b=>{const s=b.querySelector('span');if(s&&names[b.dataset.page])s.textContent=names[b.dataset.page];});
document.addEventListener('click',e=>{const t=e.target.closest('[data-go]');if(!t)return;
  if(t.dataset.go==='dashboard')$('actionCenter')?.scrollIntoView();else go(t.dataset.go);});
function tick(){if(document.hidden)return;const d=data(),pay=(d.activity||[]).filter(a=>a&&a.type==='dd_payment'&&a.payment).map(a=>a.payment);
  home(d,pay);finance(pay);orders(d);lists(d);share();}
tick();setInterval(tick,1000);
// Add avatars and meters as soon as the list redraws, so card heights do not shift later.
if($('contactsList'))new MutationObserver(()=>lists(data())).observe($('contactsList'),{childList:true});
})();
