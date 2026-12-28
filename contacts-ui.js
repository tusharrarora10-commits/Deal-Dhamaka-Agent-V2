// Compact contact cards + floating search that keeps your place in the list.
(()=>{
const list=document.getElementById('contactsList'),page=document.getElementById('contacts');
if(!list||!page)return;
const open=new Set();
const idOf=el=>el.querySelector('[data-edit]')?.dataset.edit;
function decorate(){
  list.querySelectorAll('.contact-list-item').forEach(el=>{
    const id=idOf(el);el.classList.toggle('open',open.has(id));
    if(el.querySelector('.dd-chat'))return;
    const phone=(state.contacts.find(c=>String(c.id)===id)?.phone||'').replace(/\D/g,'');
    if(!phone)return;
    const a=document.createElement('a');a.className='dd-chat';a.textContent='Chat';a.target='_blank';a.rel='noopener';
    a.href='https://wa.me/'+(phone.length===10?'91':'')+phone;
    el.querySelector('.contact-main').appendChild(a);
  });
}
new MutationObserver(decorate).observe(list,{childList:true});
list.addEventListener('click',e=>{
  const el=e.target.closest('.contact-list-item');
  if(!el||e.target.closest('a,button'))return;
  const id=idOf(el);open.has(id)?open.delete(id):open.add(id);el.classList.toggle('open',open.has(id));
});

const fab=document.createElement('button');
fab.id='ddFab';fab.type='button';fab.textContent='⌕';fab.setAttribute('aria-label','Search contacts');fab.hidden=true;
document.body.appendChild(fab);
const update=()=>{fab.hidden=!page.offsetParent||!!document.getElementById('ddFind');};
addEventListener('scroll',update,{passive:true});
new MutationObserver(update).observe(page,{attributes:true});
function show(id){
  const find=()=>[...list.querySelectorAll('.contact-list-item')].find(el=>idOf(el)===id);
  let el=find();
  const box=document.getElementById('contactSearch');
  if(!el&&box.value){box.value='';box.dispatchEvent(new Event('input',{bubbles:true}));el=find();}
  if(!el||el.style.display==='none'){window.ddPerson?.(id);return;}
  open.add(id);el.classList.add('open');el.scrollIntoView({block:'center'});
}
fab.onclick=()=>{
  const o=document.createElement('div');o.id='ddFind';
  o.innerHTML='<div class="row"><input type="search" class="search" placeholder="Search name, number or referrer"><button type="button" class="mini">Close</button></div><div class="out"></div>';
  document.body.appendChild(o);update();
  const input=o.querySelector('input'),out=o.querySelector('.out');
  const close=()=>{o.remove();update();};
  o.querySelector('button').onclick=close;
  input.oninput=()=>{
    const q=input.value.trim().toLowerCase();out.textContent='';if(!q)return;
    state.contacts.filter(c=>[c.name,c.phone,c.category].join(' ').toLowerCase().includes(q)).slice(0,20).forEach(c=>{
      const b=document.createElement('button');b.type='button';b.textContent=[c.name,c.category].filter(Boolean).join(' · ');
      b.onclick=()=>{close();show(String(c.id));};out.appendChild(b);
    });
    if(!out.children.length)out.textContent='No contact found.';
  };
  input.focus();
};
decorate();update();
})();
