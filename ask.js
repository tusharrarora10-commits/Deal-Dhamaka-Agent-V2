// Ask Your App: set commands in English/Hinglish. Nothing changes until you confirm.
(()=>{
const low=s=>String(s||'').toLowerCase().trim();
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text||'';if(cls)e.className=cls;return e;};
const sharesOf=c=>state.shares.filter(s=>String(s.contactId)===String(c.id));
const label=s=>s.productName||state.products.find(p=>String(p.id)===String(s.productId))?.name||s.brand||'Deal';
const wa=(c,text)=>{let p=String(c.phone||'').replace(/\D/g,'');if(p.length===10)p='91'+p;return 'https://wa.me/'+p+'?text='+encodeURIComponent(text);};
function people(q){
  const words=q.split(/[^a-z0-9]+/);
  const full=state.contacts.filter(c=>low(c.name)&&q.includes(low(c.name)));
  return full.length?full:state.contacts.filter(c=>words.includes(low(c.name).split(/\s+/)[0]));
}
function run(q,out){
  out.textContent='';q=low(q);if(!q)return;
  const say=t=>out.appendChild(el('p',t));
  const button=(t,fn)=>{const b=el('button',t,'askbtn');b.type='button';b.onclick=fn;out.appendChild(b);};
  const link=(t,href)=>{const a=el('a',t,'askbtn');a.href=href;a.target='_blank';a.rel='noopener';out.appendChild(a);};
  // 1. Who has not ordered?
  if(/not ordered|hasn'?t ordered|pending|order nahi/.test(q)){
    const list=state.contacts.map(c=>[c,sharesOf(c).filter(s=>!s.ordered)]).filter(x=>x[1].length);
    say('Pending orders: '+list.length+' people. Tap a name to open the reminder.');
    list.forEach(([c,p])=>link(c.name+' · '+p.length+' pending',wa(c,`Hi ${c.name}, have you placed the order for ${p.map(label).join(', ')}?`)));
    return;
  }
  // 2. Send <deal> to <n> best buyers
  const m=q.match(/^(?:send|share)\s+(.+?)\s+to\s+(?:my\s+)?(\d+)?\s*(?:best|top)/);
  if(m){
    const deals=state.products.filter(p=>low(p.name+' '+p.brand).includes(m[1]));
    if(!deals.length)return say('No deal matches "'+m[1]+'".');
    say('Which deal?');
    deals.slice(0,6).forEach(p=>button(p.name||p.brand,()=>{
      const n=Number(m[2]||5);
      const best=state.contacts.map(c=>{const s=sharesOf(c),o=s.filter(x=>x.ordered).length;return{c,o,s:s.length,had:s.some(x=>String(x.productId)===String(p.id))};})
        .filter(x=>!x.had&&x.o>0&&x.o===x.s).sort((a,b)=>b.o-a.o).slice(0,n);
      out.textContent='';
      if(!best.length)return say('Nobody with a clean order record is left for this deal.');
      say(best.map(x=>`${x.c.name} (${x.o} of ${x.s})`).join(', '));
      button('Review and send',()=>{
        document.getElementById('ddAsk').remove();showPage('send');
        const tick=(a,id)=>{const i=[...document.querySelectorAll(`[${a}]`)].find(i=>i.getAttribute(a)===String(id));if(i&&!i.checked)i.click();return !!i;};
        if(!tick('data-product',p.id))return alert('This deal is not on the Share list. Check the brand filter or deal status.');
        const missed=best.filter(x=>!tick('data-contact',x.c.id)).map(x=>x.c.name);
        if(missed.length)alert('Not eligible or hidden, so not selected: '+missed.join(', '));
      });
    }));
    return;
  }
  // 3. <name> ordered
  if(/order(ed)?\b/.test(q)){
    const found=people(q);
    if(!found.length)return say('I could not find that name.');
    found.forEach(c=>{
      const p=sharesOf(c).filter(s=>!s.ordered);
      say(p.length?c.name+': tap the deal to mark it ordered.':c.name+' has no pending orders.');
      p.forEach(s=>button('✓ '+label(s),e=>{toggleOrdered(s.id,true);renderContacts();e.target.textContent='Marked ordered: '+label(s);e.target.disabled=true;}));
    });
    return;
  }
  say('Try: "Asha ordered", "Who has not ordered", or "Send Ortho Joy to 5 best buyers".');
}
const fab=el('button','🎤 Ask');fab.id='ddAskFab';fab.type='button';document.body.appendChild(fab);
fab.onclick=()=>{
  if(document.getElementById('ddAsk'))return;
  const o=el('div');o.id='ddAsk';
  o.innerHTML='<form><input type="search" placeholder="Asha ne order kar diya" aria-label="Command"><button>Go</button><button type="button">Close</button></form><div></div>';
  document.body.appendChild(o);
  const input=o.querySelector('input'),out=o.lastChild;
  o.querySelector('form').onsubmit=e=>{e.preventDefault();input.blur();run(input.value,out);};
  o.querySelector('[type=button]').onclick=()=>o.remove();
  input.focus();
};
})();
