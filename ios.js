(function(){
'use strict';
const P={dashboard:'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',contacts:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-5 15-5 16 0',products:'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',send:'M21 3L10 14M21 3l-7 18-4-7-7-4z',payments:'M7 4h11M7 9h11M8 4c8 0 8 10 0 10H7l8 7',settings:'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 104 0 2 2 0 10-4 0M6 17a2 2 0 104 0 2 2 0 10-4 0',more:'M5 12h.01M12 12h.01M19 12h.01'};
document.querySelectorAll('.tabbar button').forEach(b=>{
  const d=P[b.dataset.page],s=b.querySelector('span');if(!d||!s)return;
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';b.appendChild(s);
});
const top=document.querySelector('.topbar');
if(top){const i=new Image();i.src='deals-by-ta-logo.png';i.alt='Deals by TA';i.className='brandmark';top.prepend(i);}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let last='';
function render(){
  const anchor=document.getElementById('actionCenter')||document.getElementById('advancedDashboard');if(!anchor)return;
  let shares=[];try{shares=JSON.parse(localStorage.getItem('dealDhamakaAgentV2')||'{}').shares||[];}catch(_){}
  const ordered=shares.filter(s=>s.ordered).length,pct=shares.length?Math.round(ordered/shares.length*100):0;
  const days=[...Array(7)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);
    return {l:d.toLocaleDateString('en-IN',{weekday:'narrow'}),n:shares.filter(s=>new Date(s.time).toDateString()===d.toDateString()).length};});
  const max=Math.max(1,...days.map(d=>d.n));
  const brands={};shares.forEach(s=>{const k=s.brand||'Other';brands[k]=(brands[k]||0)+1;});
  const top4=Object.entries(brands).sort((a,b)=>b[1]-a[1]).slice(0,4);
  const html='<div class="vz hero"><div class="ring" style="--p:'+pct+'" role="img" aria-label="'+pct+'% of shares ordered"><b>'+pct+'%</b></div><div><h3>All-time orders</h3><p>'+ordered+' ordered</p><p>'+(shares.length-ordered)+' not marked ordered</p></div></div>'+
   '<div class="vz"><h3>Shares, last 7 days</h3><div class="bars">'+days.map(d=>'<div><span>'+d.n+'</span><i style="height:'+Math.round(d.n/max*85)+'%"></i>'+d.l+'</div>').join('')+'</div></div>'+
   '<div class="vz"><h3>Most shared brands</h3>'+(top4.map(([k,n])=>'<div class="brand">'+esc(k)+' ('+n+')<i style="width:'+Math.round(n/top4[0][1]*100)+'%"></i></div>').join('')||'<p>Share a deal to see brands here.</p>')+'</div>';
  if(html===last&&document.getElementById('viz'))return;last=html;
  let box=document.getElementById('viz');if(!box){box=document.createElement('div');box.id='viz';anchor.before(box);}box.innerHTML=html;
}
render();setInterval(()=>{if(!document.hidden)render();},4000);
document.querySelector('.tabbar')?.addEventListener('click',()=>setTimeout(render,50));
let seen=false;try{seen=!!localStorage.getItem('ddIosHint');}catch(_){}
if(/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone&&!seen){
  const h=document.createElement('div');h.id='iosHint';h.className='vz';
  h.innerHTML='<span>To install: tap Share in Safari, then “Add to Home Screen”.</span><button type="button" class="secondary">Got it</button>';
  h.querySelector('button').onclick=()=>{h.remove();try{localStorage.setItem('ddIosHint','1');}catch(_){}};
  document.querySelector('main')?.prepend(h);
}
})();
