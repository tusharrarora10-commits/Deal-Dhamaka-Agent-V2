/* Extra receipt designs. "classic" keeps the original drawing in payments.js. */
(function(){
'use strict';
const KEY='ddReceiptDesign';
const rs=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)||0);
const day=v=>{const d=new Date(v||'');return isNaN(d)?(v||'not recorded'):d.toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'});};
const get=()=>{try{return localStorage.getItem(KEY)||'classic';}catch(_){return 'classic';}};
window.ddReceiptAlt=function({contact,items,calc,date,time,logo}){
  const kind=get();if(!['success','ticket','thanks'].includes(kind))return null;
  const W=1064,rows=items.length*76,H=(kind==='success'?1120:kind==='ticket'?1150:1140)+rows;
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');if(!x)return null;
  const box=(l,t,w,h,r,f)=>{x.beginPath();x.roundRect(l,t,w,h,r);x.fillStyle=f;x.fill();};
  const dot=(l,t,r,f)=>{x.beginPath();x.arc(l,t,r,0,7);x.fillStyle=f;x.fill();};
  const txt=(v,l,t,size,color,align='left',weight=400,serif=false,max=900)=>{
    x.font=weight+' '+size+'px '+(serif?'Georgia, serif':'Arial, sans-serif');x.fillStyle=color;x.textAlign=align;x.fillText(String(v??''),l,t,max);};
  const dash=(t,color)=>{x.setLineDash([12,10]);x.beginPath();x.moveTo(110,t);x.lineTo(954,t);x.strokeStyle=color;x.lineWidth=2;x.stroke();x.setLineDash([]);};
  const pic=(l,t,s)=>{if(logo&&logo.naturalWidth)x.drawImage(logo,l,t,s,s);};
  const name=contact.name||'Customer',phone='WhatsApp '+(contact.phone||'—'),when=date+', '+time;
  const list=(y,ink,soft)=>{
    items.forEach(it=>{
      txt(it.brandName||it.productName||'Product',110,y,28,ink,'left',700,false,560);
      txt('Ordered '+day(it.orderDate),110,y+28,19,soft);
      txt(rs(it.amount),954,y+8,28,ink,'right');y+=76;});
    y+=10;dash(y,soft);y+=46;
    txt('Items: '+calc.brandCount,110,y,24,soft);y+=40;
    txt('Total product amount',110,y,26,ink);txt(rs(calc.gross),954,y,26,ink,'right');y+=42;
    txt('Campaign support Charges',110,y,26,ink);txt('− '+rs(calc.charges),954,y,26,ink,'right');
    return y+40;
  };
  if(kind==='success'){
    box(0,0,W,H,0,'#0f9d67');box(55,150,954,H-205,44,'#ffffff');
    dot(532,150,92,'#ffffff');dot(532,150,70,'#0f9d67');
    x.beginPath();x.moveTo(498,150);x.lineTo(522,176);x.lineTo(570,124);x.strokeStyle='#fff';x.lineWidth=14;x.lineCap='round';x.stroke();
    txt('Payment successful',532,310,40,'#14291f','center',700);
    txt(rs(calc.net),532,420,96,'#0f9d67','center',700);
    txt('Net amount paid to '+name,532,470,28,'#5c6b64','center');
    txt(phone,532,510,23,'#5c6b64','center');txt(when,532,548,23,'#5c6b64','center');
    dash(590,'#b9c6c0');const y=list(650,'#14291f','#66756e');
    pic(442,y,180);txt('Thank you for your trust.',532,y+215,26,'#14291f','center');
  }else if(kind==='ticket'){
    box(0,0,W,H,0,'#0b1328');box(60,60,944,H-120,40,'#fffaf0');
    pic(100,95,170);txt('Deals by TA',300,170,52,'#14203a','left',700,true);txt('Payment receipt',300,220,28,'#8a6418');
    txt(name,110,345,42,'#14203a','left',700,false,844);txt(phone,110,387,24,'#667085');txt(when,110,425,24,'#667085');
    dash(470,'#c9a45a');const y=list(535,'#14203a','#667085')+20;
    dot(60,y,32,'#0b1328');dot(1004,y,32,'#0b1328');dash(y,'#c9a45a');
    txt('NET AMOUNT PAID',532,y+75,28,'#8a6418','center',700);txt(rs(calc.net),532,y+175,90,'#14203a','center',700);
    txt('Thank you for your trust.',532,y+250,24,'#667085','center');
  }else{
    box(0,0,W,H,0,'#f6efe1');box(0,0,W,500,0,'#2f4a36');
    pic(422,45,220);txt('Thank you, '+name+'!',532,350,54,'#fff6df','center',700,true,960);
    txt('Here is your payment summary.',532,400,26,'#d9e4d6','center');
    txt(phone+'  |  '+when,532,450,23,'#d9e4d6','center');
    box(60,540,944,H-600,30,'#fffdf7');const y=list(610,'#263a2c','#6b7568')+20;
    box(90,y,884,120,22,'#2f4a36');txt('Net amount paid',125,y+73,32,'#fff6df');txt(rs(calc.net),939,y+80,54,'#ffd98a','right',700);
    txt('Shop · Review · Get Refunded',532,y+190,28,'#8a6418','center',700,true);
  }
  return c;
};
['payments','paid-history'].forEach(id=>{
  const page=document.getElementById(id);if(!page)return;
  const label=document.createElement('label');label.textContent='Receipt design';label.style.cssText='display:grid;gap:6px;margin:10px 0';
  const sel=document.createElement('select');sel.style.cssText='min-height:44px;font-size:16px';
  [['classic','Classic navy and gold'],['success','Success card'],['ticket','Golden ticket'],['thanks','Thank-you card']].forEach(([v,t])=>sel.add(new Option(t,v)));
  sel.value=get();sel.onfocus=()=>{sel.value=get();};
  sel.onchange=()=>{try{localStorage.setItem(KEY,sel.value);}catch(_){}};
  label.appendChild(sel);page.children[0]?.after(label);
});
})();
