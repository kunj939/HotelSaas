/* Independent guest preview. No accounts, customer details, payments or real orders. */
'use strict';
(() => {
  const online=new URLSearchParams(location.search).get('mode')==='online';
  const dishes=[['Paneer butter masala',260],['Garlic naan',45],['Veg biryani',220],['Masala chai',40],['Fresh lime soda',60]];
  const quantities=dishes.map(()=>0);
  const money=value=>'₹'+new Intl.NumberFormat('en-IN').format(value);
  const root=document.querySelector('#guest-app');
  root.innerHTML=`<div class="guest-banner">TableBloom sample preview · No real orders or payments</div><header class="guest-heading"><div class="brand-mark" aria-hidden="true">✳</div><h1>Gulmohar Kitchen</h1><p>${online?'Online ordering · Sample checkout':'Our menu · Sample QR menu'}</p></header><section class="guest-menu" aria-label="Sample menu">${dishes.map(([name,price],id)=>`<article class="guest-dish"><div><h2>${name}</h2><p>${money(price)}</p></div>${online?`<span class="guest-quantity"><button data-quantity="${id}" data-change="-1" aria-label="Remove one ${name}" disabled>−</button><span id="quantity-${id}" aria-live="polite">0</span><button data-quantity="${id}" data-change="1" aria-label="Add one ${name}">+</button></span>`:''}</article>`).join('')}</section>${online?`<section class="guest-total"><div class="row between"><b>Sample total</b><b id="guest-total" aria-live="polite">₹0</b></div><button class="btn primary" id="sample-checkout" disabled>Try sample checkout</button><p>This is a design preview. Items selected here are not sent to any restaurant.</p></section><section class="guest-confirmation" id="guest-confirmation" role="status" hidden><h2>Sample checkout complete</h2><p>No real order was placed and no payment was taken.</p></section>`:''}`;
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-quantity')){
      const id=Number(button.dataset.quantity),change=Number(button.dataset.change);
      quantities[id]=Math.max(0,Math.min(20,quantities[id]+change));
      document.querySelector('#quantity-'+id).textContent=String(quantities[id]);
      root.querySelector(`[data-quantity="${id}"][data-change="-1"]`).disabled=quantities[id]===0;
      root.querySelector(`[data-quantity="${id}"][data-change="1"]`).disabled=quantities[id]===20;
      document.querySelector('#guest-total').textContent=money(quantities.reduce((n,qty,i)=>n+qty*dishes[i][1],0));
      document.querySelector('#sample-checkout').disabled=!quantities.some(Boolean);
      document.querySelector('#guest-confirmation').hidden=true;
    }else if(button.id==='sample-checkout'&&quantities.some(Boolean)){
      const result=document.querySelector('#guest-confirmation');result.hidden=false;result.scrollIntoView({behavior:'auto',block:'nearest'});
    }
  });
})();
