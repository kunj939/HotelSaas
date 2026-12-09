/* Standalone design sample. In-memory fixtures only; no accounts, APIs or storage. */
'use strict';
(() => {
  const root = document.querySelector('#sample-app');
  const dialog = document.querySelector('#sample-dialog');
  const icons = {
    home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
    orders: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h4"/>',
    menu: '<path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18M18 3c-3 3-4 8-1 9h3V3h-2ZM20 12v9"/>',
    tables: '<rect x="3" y="7" width="18" height="5" rx="1"/><path d="M5 12v8M19 12v8M8 3v4M16 3v4M4 17h16"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    leaf: '<path d="M19 4C9 2 2 7 5 15s17 4 14-11Z"/><path d="m4 21 11-12M9 16v-5m0 5h5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4M12 17h.01"/>',
    phone: '<path d="m7 3 3 5-3 2c1 4 3 6 7 7l2-3 5 3c0 3-2 4-4 4C9 20 4 15 3 7c0-2 1-4 4-4Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    store: '<path d="m4 3-2 6v3a3 3 0 0 0 5 2 3 3 0 0 0 5 0 3 3 0 0 0 5 0 3 3 0 0 0 5-2V9l-2-6ZM2 9h20M4 15v6h16v-6M10 21v-6h4v6"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    reset: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    reports: '<path d="M4 3v18h17M8 16v-4M13 16V7M18 16v-6"/>',
    posters: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 16 3-4 3 3 2-2 2 3M8 7h8"/>',
    outlets: '<path d="M3 21V9h8v12M13 21V3h8v18M1 21h22M6 12h2M6 16h2M16 7h2M16 11h2M16 15h2"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
    receipt: '<path d="M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2ZM9 9h6M9 13h6"/>',
    bell: '<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5ZM10 21h4"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
    online: '<path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 17a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1"/>',
    billing: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
    qr: '<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM19 15h2v6h-6v-2"/>',
  };
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.menu}</svg>`;
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => '₹' + new Intl.NumberFormat('en-IN', {maximumFractionDigits: 0}).format(value);
  const presets = {
    menu: {orders:false,tables:false,reports:false,posters:false,online:false,outlets:false},
    counter: {orders:true,tables:false,reports:false,posters:false,online:false,outlets:false},
    dinein: {orders:true,tables:true,reports:false,posters:false,online:false,outlets:false},
  };
  const initial = () => ({
    language:'en', view:'owner', page:'home', filter:'all', channel:'all', search:'', accepting:true, onlineLinkCreated:false,
    features:{...presets.dinein},
    menu:[
      {id:1,name:'Paneer butter masala',hi:'पनीर बटर मसाला',price:260,category:'Main course',categoryHi:'मेन कोर्स',emoji:'🥘',tone:'',available:true},
      {id:2,name:'Garlic naan',hi:'गार्लिक नान',price:45,category:'Breads',categoryHi:'रोटी',emoji:'🫓',tone:'',available:true},
      {id:3,name:'Veg biryani',hi:'वेज बिरयानी',price:220,category:'Rice',categoryHi:'चावल',emoji:'🍚',tone:'green',available:true},
      {id:4,name:'Masala chai',hi:'मसाला चाय',price:40,category:'Drinks',categoryHi:'पेय',emoji:'☕',tone:'pink',available:true},
      {id:5,name:'Gulab jamun',hi:'गुलाब जामुन',price:80,category:'Desserts',categoryHi:'मिठाई',emoji:'🍮',tone:'pink',available:false},
      {id:6,name:'Fresh lime soda',hi:'नींबू सोडा',price:60,category:'Drinks',categoryHi:'पेय',emoji:'🍋',tone:'green',available:true},
    ],
    orders:[
      {id:1042,table:4,status:'new',age:2,paid:false,items:[{dish:1,qty:1},{dish:2,qty:2}]},
      {id:1041,table:2,status:'new',age:4,paid:false,items:[{dish:3,qty:2},{dish:6,qty:2}]},
      {id:1040,table:7,status:'preparing',age:8,paid:false,items:[{dish:4,qty:2},{dish:2,qty:2}]},
      {id:1039,table:1,status:'ready',age:12,paid:false,items:[{dish:1,qty:1},{dish:2,qty:3}]},
    ],
  });
  let state = initial();
  let toastTimer;
  let returnFocus;
  const t = (en, hi) => state.language === 'hi' ? hi : en;
  const dishName = dish => state.language === 'hi' ? dish.hi : dish.name;
  const orderTotal = order => order.items.reduce((sum, item) => sum + state.menu.find(d => d.id === item.dish).price * item.qty, 0);
  const liveOrders = () => state.orders.filter(o => o.status !== 'served');
  const newOrders = () => state.orders.filter(o => o.status === 'new');
  const statusName = status => ({new:t('New','नया'),preparing:t('Preparing','बन रहा है'),ready:t('Ready','तैयार'),served:t('Served','परोस दिया')})[status];
  const features = () => [
    {key:'orders',name:t('Orders & tokens','ऑर्डर और टोकन'),description:t('Receive orders and move them through the kitchen.','ऑर्डर लें और रसोई में उनका स्टेटस बदलें।'),icon:'orders'},
    {key:'tables',name:t('Tables & bills','टेबल और बिल'),description:t('See occupied tables and close their bills. Requires orders.','भरी हुई टेबल देखें और बिल पूरा करें। ऑर्डर सुविधा ज़रूरी है।'),icon:'tables'},
    {key:'reports',name:t('Sales reports','बिक्री की रिपोर्ट'),description:t('A simple look at orders and popular dishes.','ऑर्डर और पसंदीदा डिश की आसान रिपोर्ट।'),icon:'reports'},
    {key:'posters',name:t('Party posters','पार्टी पोस्टर'),description:t('Optional. Download a party poster only when the restaurant needs it.','वैकल्पिक। ज़रूरत होने पर ही पार्टी पोस्टर की सुविधा दें।'),icon:'posters',optional:true},
    {key:'online',name:t('Online ordering link','ऑनलाइन ऑर्डर लिंक'),description:t('Optional. Create a separate customer ordering link and online order filter. Requires orders.','वैकल्पिक। ग्राहकों के लिए अलग ऑर्डर लिंक और ऑनलाइन ऑर्डर फ़िल्टर। ऑर्डर सुविधा ज़रूरी है।'),icon:'online',optional:true},
    {key:'outlets',name:t('Multiple outlets','एक से ज़्यादा आउटलेट'),description:t('For owners who manage more than one location.','उनके लिए जिनकी एक से ज़्यादा शाखाएँ हैं।'),icon:'outlets'},
  ];
  const pageName = page => ({home:t('Dashboard','डैशबोर्ड'),orders:t('Orders','ऑर्डर'),menu:t('Menu','मेन्यू'),tables:t('Tables & bills','टेबल और बिल'),more:t('Settings','सेटिंग्स'),reports:t('Analytics','रिपोर्ट'),posters:t('Party posters','पार्टी पोस्टर'),online:t('Online order link','ऑनलाइन ऑर्डर लिंक'),outlets:t('My outlets','मेरे आउटलेट'),billing:t('Billing','बिलिंग')})[page] || t('Dashboard','डैशबोर्ड');
  const allowed = page => ['home','menu','more','billing'].includes(page) || state.features[page] === true;
  const navItems = (mobile=false) => mobile?['home',...(state.features.orders?['orders']:[]),'menu',...(state.features.tables?['tables']:[]),'more']:['home',...(state.features.outlets?['outlets']:[]),...(state.features.orders?['orders']:[]),'menu',...(state.features.tables?['tables']:[]),...(state.features.reports?['reports']:[]),'billing',...(state.features.posters?['posters']:[]),...(state.features.online?['online']:[]),'more'];
  function nav(mobile = false) {
    return `<nav class="${mobile?'mobile-nav':'side-nav'}" aria-label="${t(mobile?'Mobile navigation':'Main navigation',mobile?'मोबाइल नेविगेशन':'मुख्य नेविगेशन')}">${navItems(mobile).map(page => `<button type="button" class="nav-button ${state.page === page || (mobile&&page === 'more' && ['reports','posters','online','outlets','billing'].includes(state.page))?'active':''}" data-page="${page}" ${state.page===page?'aria-current="page"':''}>${icon(page==='more'?'settings':page)}<span>${pageName(page)}</span>${page==='orders'&&newOrders().length?`<span class="count">${newOrders().length}</span>`:''}</button>`).join('')}</nav>`;
  }
  function quick(iconName, title, subtitle, action, value='') {
    return `<button type="button" class="quick-action" data-action="${action}" ${value?`data-value="${esc(value)}"`:''}><span class="quick-icon">${icon(iconName)}</span><span><b>${title}</b><small>${subtitle}</small></span>${icon('chevron')}</button>`;
  }
  function pageHeading(title, subtitle, action = '') {
    return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div><div class="heading-tools"><button class="restaurant-chip" data-action="restaurant-details">${icon('store')}<span><small>${t('Sample restaurant','सैंपल रेस्टोरेंट')}</small><b>Gulmohar Kitchen</b></span></button><button class="language" data-action="language" aria-label="${t('Switch to Hindi','अंग्रेज़ी में बदलें')}">${t('हिंदी','English')}</button>${action}</div></div>`;
  }
  function orderRows(orders) {
    if (!orders.length) return `<div class="empty">${icon('check')}<h3>${t('All caught up.','सब काम पूरा हो गया।')}</h3><p>${t('Orders will appear here when they come in.','नए ऑर्डर यहाँ दिखाई देंगे।')}</p></div>`;
    return `<div class="order-list">${orders.map(order => {
      const count = order.items.reduce((n,i) => n+i.qty,0);
      const next = {new:t('Accept order','ऑर्डर लें'),preparing:t('Mark ready','तैयार है'),ready:t('Mark served','परोस दिया')}[order.status];
      const hasTable=state.features.tables&&order.table>0;
      return `<div class="order-row"><div class="table-icon">${hasTable?String(order.table).padStart(2,'0'):'#'+String(order.id).slice(-2)}</div><div class="order-info"><div class="order-title"><b>${hasTable?t('Table '+order.table,'टेबल '+order.table):t('Token #'+order.id,'टोकन #'+order.id)}</b><span class="badge ${order.status}">${statusName(order.status)}</span></div><p><button class="btn plain order-detail" data-action="order-details" data-value="${order.id}" aria-label="${t('View order #','ऑर्डर देखें #')}${order.id}">#${order.id}</button> · ${count} ${t('items','आइटम')} · ${order.age} ${t('min ago','मिनट पहले')}</p></div><div class="order-price">${money(orderTotal(order))}<small>${t('Pay at restaurant','रेस्टोरेंट पर भुगतान')}</small></div>${next?`<button class="btn small ${order.status==='new'?'primary':''}" data-action="advance-order" data-value="${order.id}">${next}</button>`:`<span class="muted">${icon('check')}</span>`}</div>`;
    }).join('')}<div class="order-list-foot">${icon('clock')}${t('Sample orders. Try accepting one to see how it works.','सैंपल ऑर्डर हैं। एक ऑर्डर लेकर देखें कि यह कैसे काम करता है।')}</div></div>`;
  }
  function home() {
    const total=4865+state.orders.reduce((sum,o)=>sum+orderTotal(o),0);
    const summary=(label,value,note='')=>`<article class="summary-card"><div class="summary-label">${label}</div><div class="summary-value">${value}</div>${note?`<p>${note}</p>`:''}</article>`;
    const status=state.features.orders?`<button class="summary-switch" data-action="accepting" role="switch" aria-checked="${state.accepting}" aria-label="${t('Accept new orders','नए ऑर्डर लेना')}">${state.accepting?t('Accepting','चालू'):t('Paused','बंद')}</button>`:t('View only','सिर्फ़ मेन्यू');
    const cards=state.features.orders?[
      summary(t('Today’s orders','आज के ऑर्डर'),14+state.orders.length),
      summary(t('Live orders','चालू ऑर्डर'),liveOrders().length),
      summary(t('Order value','ऑर्डर की राशि'),money(total),t('Not confirmed payment collection','प्राप्त भुगतान की पुष्टि नहीं')),
      summary(t('Menu status','मेन्यू की स्थिति'),status),
    ]:[
      summary(t('Your dishes','आपकी डिश'),state.menu.length),
      summary(t('Available','उपलब्ध'),state.menu.filter(d=>d.available).length),
      summary(t('Sold out','खत्म'),state.menu.filter(d=>!d.available).length),
      summary(t('Menu status','मेन्यू की स्थिति'),status),
    ];
    return pageHeading(t('Good evening, Amit 👋','नमस्ते, अमित 👋'),t('Here is how your restaurant is doing today.','आज आपके रेस्टोरेंट का हाल, एक नज़र में।'))+`
      <div class="summary-grid">${cards.join('')}</div>
      <section class="card home-actions"><h2>${t('Quick actions','झटपट काम')}</h2><div class="action-row">
        ${state.features.orders?`<button class="btn primary" data-page="orders">${icon('orders')}${t('View live orders','चालू ऑर्डर देखें')}</button>`:''}
        <button class="btn soft" data-action="add-dish">${icon('plus')}${t('Add a dish','डिश जोड़ें')}</button>
        <button class="btn" data-action="download-qr">${icon('qr')}${t('Download QR','QR डाउनलोड करें')}</button>
        ${state.features.posters?`<button class="btn gold" data-page="posters">${icon('posters')}${t('Party poster','पार्टी पोस्टर')}</button>`:''}
        ${state.features.online?`<button class="btn" data-page="online">${icon('online')}${t('Create online order link','ऑनलाइन ऑर्डर लिंक बनाएँ')}</button>`:''}
      </div><div class="outlet-summary"><b>Gulmohar Kitchen</b><p>${state.features.tables?t('8 tables · Table service','8 टेबल · टेबल सर्विस'):state.features.orders?t('Counter ordering · Tokens','काउंटर ऑर्डर · टोकन'):t('Digital menu','डिजिटल मेन्यू')} · ${t('Sample subscription till 31 Dec 2026','सैंपल सब्सक्रिप्शन 31 दिसंबर 2026 तक')}</p></div></section>`;
  }
  function orders() {
    if(!state.features.online)state.channel='all';
    const shown=state.orders.filter(o=>(state.filter==='all'||o.status===state.filter)&&(state.channel!=='online'||o.channel==='online'));
    return pageHeading(t('Orders','ऑर्डर'),t('Accept, prepare and track every order.','हर ऑर्डर लें, तैयार करें और उसका स्टेटस देखें।'))+`
      <section class="card order-queue"><div class="section-head"><h2>${t('Order queue','ऑर्डर की सूची')}</h2><button class="btn small soft" data-action="add-order">${icon('plus')}${t('Add order','ऑर्डर जोड़ें')}</button></div>
      <div class="queue-toolbar">${state.features.online?`<div class="queue-channels" aria-label="${t('Order channel','ऑर्डर का प्रकार')}">${['all','online'].map(c=>`<button class="filter-button ${state.channel===c?'active':''}" data-channel="${c}" aria-pressed="${state.channel===c}">${c==='all'?t('All orders','सभी ऑर्डर'):t('Online orders','ऑनलाइन ऑर्डर')}</button>`).join('')}</div>`:''}
      <div class="tabs" aria-label="${t('Order status','ऑर्डर की स्थिति')}">${['all','new','preparing','ready','served'].map(f=>`<button class="filter-button ${state.filter===f?'active':''}" data-filter="${f}" aria-pressed="${state.filter===f}">${f==='all'?t('All statuses','सभी स्थिति'):statusName(f)}${f==='new'?' · '+newOrders().length:''}</button>`).join('')}</div></div>${orderRows(shown)}</section>`;
  }
  function dishRow(dish) {
    return `<article class="dish"><div class="dish-art ${dish.tone}" aria-hidden="true">${dish.emoji}</div><div class="order-info"><h3><span class="veg" aria-label="${t('Vegetarian','शाकाहारी')}"></span>${esc(dishName(dish))}</h3><p>${money(dish.price)} <span class="muted">· ${esc(state.language==='hi'?dish.categoryHi:dish.category)}</span></p></div><button class="toggle" role="switch" aria-checked="${dish.available}" aria-label="${t('Availability: ','उपलब्धता: ')+esc(dishName(dish))}" data-action="toggle-dish" data-value="${dish.id}"><span class="toggle-label">${dish.available?t('Available','उपलब्ध'):t('Sold out','खत्म')}</span><span class="switch-track"></span></button></article>`;
  }
  function filteredDishes() {
    return state.menu.filter(d=>`${d.name} ${d.hi} ${d.category}`.toLowerCase().includes(state.search.toLowerCase()));
  }
  function menuList() {
    return filteredDishes().map(dishRow).join('') || `<div class="empty"><h3>${t('No dishes found','कोई डिश नहीं मिली')}</h3><p>${t('Try searching for another dish.','किसी दूसरी डिश का नाम खोजें।')}</p></div>`;
  }
  function menu() {
    return pageHeading(t('A menu that’s easy to manage.','मेन्यू बदलना अब आसान।'),t('Keep prices clear and let guests know what’s available.','कीमतें साफ रखें और मेहमानों को बताएँ क्या उपलब्ध है।'),`<button class="btn primary" data-action="add-dish">${icon('plus')}${t('Add a dish','डिश जोड़ें')}</button>`)+`<div class="search">${icon('search')}<input type="search" id="dish-search" aria-label="${t('Search dishes','डिश खोजें')}" placeholder="${t('Find a dish…','डिश का नाम खोजें…')}" value="${esc(state.search)}"></div><div class="menu-list" id="menu-list">${menuList()}</div>`;
  }
  function tables() {
    return pageHeading(t('A place for every guest.','हर मेहमान के लिए जगह।'),t('Tap a table to see its bill. Mark it paid when payment is received.','टेबल का बिल देखें। भुगतान मिलने पर ही बिल पूरा करें।'))+`<div class="tables-grid">${Array.from({length:8},(_,i)=>{
      const number=i+1,open=state.orders.filter(o=>o.table===number&&!o.paid),total=open.reduce((n,o)=>n+orderTotal(o),0);
      return `<article class="table-card ${open.length?'':'free'}"><div class="row between"><h3>${t('Table ','टेबल ')}${number}</h3><span class="badge ${open.length?'':'ready'}">${open.length?t('Occupied','भरी हुई'):t('Available','खाली')}</span></div><div><div class="big-number">${open.length?money(total):'—'}</div><p>${open.length?`${open.length} ${t('open order(s)','खुले ऑर्डर')}`:t('Ready for the next guests','अगले मेहमानों के लिए तैयार')}</p></div>${open.length?`<button class="btn" data-action="table-bill" data-value="${number}">${icon('receipt')}${t('View bill','बिल देखें')}</button>`:`<button class="btn" data-action="add-order" data-value="${number}">${icon('plus')}${t('Add an order','ऑर्डर जोड़ें')}</button>`}</article>`;
    }).join('')}</div>`;
  }
  function more() {
    return pageHeading(t('Settings','सेटिंग्स'),t('Your restaurant details and enabled tools.','आपके रेस्टोरेंट की जानकारी और चालू सुविधाएँ।'))+`<div class="more-grid">${quick('store',t('Restaurant details','रेस्टोरेंट की जानकारी'),t('Name, hours and contact information.','नाम, समय और संपर्क की जानकारी।'),'restaurant-details')}${quick('eye',t('Preview menu','मेन्यू देखें'),t('See what your guests will see.','देखें मेहमानों को क्या दिखेगा।'),'preview-menu')}${quick('receipt',t('Your subscription','आपका सब्सक्रिप्शन'),t('Sample plan · Active until 31 Dec 2026','सैंपल प्लान · 31 दिसंबर 2026 तक चालू'),'navigate','billing')}${features().filter(f=>['reports','posters','online','outlets'].includes(f.key)&&state.features[f.key]).map(f=>quick(f.icon,f.name,f.description,'navigate',f.key)).join('')}${quick('help',t('Need a hand?','मदद चाहिए?'),t('Your onboarding admin is here to help.','आपका एडमिन मदद के लिए है।'),'help')}</div><div class="wide-note">${icon('settings')}<span>${t('Only tools enabled for this restaurant appear here. Try “Admin controls” above to change them.','यहाँ सिर्फ़ आपके रेस्टोरेंट की चालू सुविधाएँ दिखती हैं। ऊपर “एडमिन कंट्रोल” से बदलकर देखें।')}</span></div>`;
  }
  function reports() {
    return pageHeading(t('A little clarity on your day.','आज के काम की साफ तस्वीर।'),t('Illustrative weekly figures for this sample restaurant.','इस सैंपल रेस्टोरेंट के लिए उदाहरण की साप्ताहिक रिपोर्ट।'))+`<section class="card"><div class="row between"><h2>${t('Orders this week','इस हफ़्ते के ऑर्डर')}</h2><span class="badge ready">${t('Sample data','सैंपल डेटा')}</span></div><div class="report-bars">${[18,25,21,32,28,42,18].map((n,i)=>`<div class="bar-column"><b>${n}</b><svg class="bar" viewBox="0 0 50 50" preserveAspectRatio="none" height="${n*2.5}" aria-hidden="true"><rect width="50" height="50" fill="currentColor" stroke="none"/></svg><span>${t(['Thu','Fri','Sat','Sun','Mon','Tue','Wed'][i],['गुरु','शुक्र','शनि','रवि','सोम','मंगल','बुध'][i])}</span></div>`).join('')}</div><p class="admin-note">${t('Popular dish: Paneer butter masala · Order value is not confirmed payment collection.','सबसे लोकप्रिय: पनीर बटर मसाला · ऑर्डर की राशि, प्राप्त भुगतान की पुष्टि नहीं है।')}</p></section>`;
  }
  function billing() {
    return pageHeading(t('Billing','बिलिंग'),t('Your subscription and renewal details.','आपके सब्सक्रिप्शन और रिन्यूअल की जानकारी।'))+`<section class="card billing-card"><div class="row between wrap"><div><h2>${t('Your subscription','आपका सब्सक्रिप्शन')}</h2><p class="admin-note">Gulmohar Kitchen · ${t('Sample account','सैंपल अकाउंट')}</p></div><span class="badge ready">${t('Active','चालू')}</span></div><div class="outlet-summary"><b>${t('Active until 31 December 2026','31 दिसंबर 2026 तक चालू')}</b><p>${t('Sample subscription. No payment or renewal is connected.','सैंपल सब्सक्रिप्शन। कोई भुगतान या रिन्यूअल जुड़ा नहीं है।')}</p></div></section>`;
  }
  const guestUrl = mode => new URL('guest.html?mode='+mode,location.href).href;
  function online() {
    return pageHeading(t('Online ordering link','ऑनलाइन ऑर्डर लिंक'),t('A separate link for customers ordering from outside the restaurant.','रेस्टोरेंट के बाहर से ऑर्डर करने वाले ग्राहकों के लिए अलग लिंक।'))+`<section class="card online-link-card"><h2>${t('Customer order link','ग्राहकों का ऑर्डर लिंक')}</h2><p class="admin-note">${t('This optional feature has been enabled by your admin. Table QR ordering remains separate.','यह वैकल्पिक सुविधा आपके एडमिन ने चालू की है। टेबल QR ऑर्डर अलग रहेंगे।')}</p>${state.onlineLinkCreated?`<label class="field">${t('Sample online order link','सैंपल ऑनलाइन ऑर्डर लिंक')}<input id="online-link" class="link-input" readonly value="${esc(guestUrl('online'))}"></label><div class="action-row"><button class="btn primary" data-action="copy-online-link">${t('Copy link','लिंक कॉपी करें')}</button><a class="btn" href="${esc(guestUrl('online'))}" target="_blank" rel="noopener">${icon('eye')}${t('Open customer preview','ग्राहक का पेज देखें')}</a></div>`:`<button class="btn primary create-link-button" data-action="create-online-link">${icon('online')}${t('Create online order link','ऑनलाइन ऑर्डर लिंक बनाएँ')}</button>`}<div class="sample-explainer">${t('Preview only: this link shows a sample menu and checkout. It does not send real orders. This private preview requires access through your ChatGPT account.','सिर्फ़ प्रीव्यू: इस लिंक पर सैंपल मेन्यू और चेकआउट है। इससे असली ऑर्डर नहीं जाते। इस निजी प्रीव्यू के लिए आपके ChatGPT अकाउंट का एक्सेस चाहिए।')}</div></section><section class="card online-link-card"><h2>${t('Online orders in your queue','आपकी सूची में ऑनलाइन ऑर्डर')}</h2><p class="admin-note">${t('Try a sample online order to see the separate filter in Orders.','एक सैंपल ऑनलाइन ऑर्डर डालकर ऑर्डर पेज का अलग फ़िल्टर देखें।')}</p><button class="btn soft create-link-button" data-action="sample-online-order">${icon('plus')}${t('Add a sample online order','सैंपल ऑनलाइन ऑर्डर जोड़ें')}</button></section>`;
  }
  function copyOnlineLink() {
    const field=document.querySelector('#online-link');
    if(!field)return;
    const fallback=()=>{field.focus();field.select();toast(t('Select and copy the link from the field.','दिए गए बॉक्स से लिंक चुनकर कॉपी करें।'));};
    if(!navigator.clipboard?.writeText){fallback();return;}
    navigator.clipboard.writeText(field.value).then(()=>toast(t('Sample link copied.','सैंपल लिंक कॉपी हो गया।'))).catch(fallback);
  }
  function downloadQR() {
    const svg=LocalQR.svg(guestUrl('menu'),true);
    modal(t('Menu QR · Sample','मेन्यू QR · सैंपल'),`<div class="qr-preview">${svg}</div><p class="dialog-copy">${t('This QR opens the sample guest menu. Your restaurant’s real QR codes are unchanged.','यह QR सैंपल गेस्ट मेन्यू खोलता है। आपके असली रेस्टोरेंट के QR नहीं बदले हैं।')}</p><p class="admin-note">${t('The hosted preview requires your ChatGPT account.','होस्ट किए गए प्रीव्यू के लिए आपके ChatGPT अकाउंट का एक्सेस चाहिए।')}</p>`);
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    const a=document.createElement('a');a.href=url;a.download='gulmohar-sample-menu-qr.svg';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function posters() {
    return pageHeading(t('Party posters','पार्टी पोस्टर'),t('An optional tool enabled by your admin.','आपके एडमिन द्वारा चालू की गई वैकल्पिक सुविधा।'))+`<section class="service-card"><div class="eyebrow">Gulmohar Kitchen</div><h2>${t('A party worth<br>getting together for.','मिलकर मनाएँ<br>खास पल।')}</h2><p>${t('Celebrate with your people at Gulmohar Kitchen.','गुलमोहर किचन में अपनों के साथ जश्न मनाएँ।')}</p><button class="btn light" data-action="download-poster">${icon('download')}${t('Download party poster','पार्टी पोस्टर डाउनलोड करें')}</button><div class="hero-art">${icon('leaf')}</div></section>`;
  }
  function outlets() {
    return pageHeading(t('Your places, together.','आपकी सभी शाखाएँ।'),t('An example outlet list. This sample contains one restaurant.','उदाहरण की सूची। इस सैंपल में एक रेस्टोरेंट है।'))+`<section class="card"><div class="row"><div class="avatar">GK</div><div><h3>Gulmohar Kitchen</h3><p class="admin-note">${t('Main location · Sample restaurant','मुख्य शाखा · सैंपल रेस्टोरेंट')}</p></div></div><button class="btn primary" data-page="home">${t('Open dashboard','डैशबोर्ड खोलें')}</button></section>`;
  }
  function admin() {
    const activePreset = Object.entries(presets).find(([,p])=>Object.keys(p).every(k=>p[k]===state.features[k]))?.[0];
    return pageHeading(t('Their restaurant. Their tools.','हर रेस्टोरेंट की अपनी सुविधाएँ।'),t('A simple setup for a simpler working day.','आसान सेटअप, आसान रोज़ का काम।'))+`
      <div class="admin-intro"><div class="row"><div class="avatar">GK</div><div><h3>Gulmohar Kitchen</h3><p>${t('Assigned to Ravi · Owner: Amit · Sample restaurant','रवि को असाइन किया गया · मालिक: अमित · सैंपल रेस्टोरेंट')}</p></div></div><span class="badge ready">${t('Preview only','सिर्फ़ सैंपल')}</span></div>
      <div class="admin-columns"><div class="stack"><section class="card"><div class="eyebrow muted">${t('Step 01 · A useful starting point','पहला कदम · शुरुआत चुनें')}</div><h2 class="admin-section-title">${t('What does this restaurant need?','रेस्टोरेंट को क्या चाहिए?')}</h2><div class="preset-grid">${[
        ['menu','menu',t('Just a menu','सिर्फ़ मेन्यू'),t('A digital menu, without orders.','डिजिटल मेन्यू, बिना ऑर्डर के।')],
        ['counter','store',t('Café / takeaway','कैफ़े / टेकअवे'),t('Menu, orders and simple tokens.','मेन्यू, ऑर्डर और आसान टोकन।')],
        ['dinein','tables',t('Dine-in restaurant','टेबल सर्विस'),t('Orders, tables and running bills.','ऑर्डर, टेबल और खुले बिल।')],
      ].map(([key,ico,title,description])=>`<button class="preset ${activePreset===key?'active':''}" data-preset="${key}" aria-pressed="${activePreset===key}">${icon(ico)}<b>${title}</b><p>${description}</p></button>`).join('')}</div></section>
      <section class="card"><div class="eyebrow muted">${t('Step 02 · Make it their own','दूसरा कदम · ज़रूरत के हिसाब से बदलें')}</div><h2 class="admin-section-title">${t('Only switch on what’s useful.','सिर्फ़ काम की सुविधाएँ चालू करें।')}</h2><div class="feature-list"><div class="feature-row"><span class="quick-icon">${icon('menu')}</span><div class="order-info"><b>${t('Menu management','मेन्यू मैनेजमेंट')}</b><p>${t('Dishes, prices and availability.','डिश, कीमत और उपलब्धता।')}</p></div><span class="always-on">${t('Always included','हमेशा शामिल')}</span></div>${features().filter(f=>!f.optional).map(f=>`<div class="feature-row"><span class="quick-icon">${icon(f.icon)}</span><div class="order-info"><b>${f.name}</b><p>${f.description}</p></div><button class="toggle" data-feature="${f.key}" role="switch" aria-checked="${state.features[f.key]}" aria-label="${f.name}"><span class="switch-track"></span></button></div>`).join('')}</div><div class="optional-features"><h3>${t('Optional extras','वैकल्पिक सुविधाएँ')}</h3><p>${t('Off by default. Enable only when this restaurant asks for them.','शुरू में बंद। रेस्टोरेंट को चाहिए तभी चालू करें।')}</p>${features().filter(f=>f.optional).map(f=>`<div class="feature-row"><span class="quick-icon">${icon(f.icon)}</span><div class="order-info"><b>${f.name}</b><p>${f.description}</p></div><button class="toggle" data-feature="${f.key}" role="switch" aria-checked="${state.features[f.key]}" aria-label="${f.name}"><span class="switch-track"></span></button></div>`).join('')}</div><p class="admin-note">${t('Changes apply immediately to this sample. Turning a tool off keeps the sample orders and menu intact. Refreshing the page resets everything.','बदलाव इस सैंपल में तुरंत दिखेंगे। सुविधा बंद करने पर ऑर्डर और मेन्यू नहीं मिटते। पेज रीफ़्रेश करने पर सैंपल रीसेट होगा।')}</p></section></div>
      <aside class="card admin-preview"><div class="eyebrow muted">${t('Owner’s view','मालिक का पैनल')}</div><h2 class="admin-section-title">${t('Less on the screen.<br>More room to work.','स्क्रीन पर कम भीड़।<br>काम करना आसान।')}</h2><p>${t('Only enabled tools appear in the sidebar. Mobile users can find extras in Settings.','साइडबार में सिर्फ़ चालू सुविधाएँ दिखेंगी। मोबाइल पर अतिरिक्त सुविधाएँ सेटिंग्स में हैं।')}</p><div class="preview-nav">${navItems().map(p=>`<div>${icon(p)}${pageName(p)}</div>`).join('')}</div><button class="btn primary" data-view="owner">${t('Try the owner’s dashboard','मालिक का पैनल देखें')}</button><div class="permission-note">${icon('shield')}<span>${t('Proposed team access: assigned restaurants and allowed tools. Pricing and payments remain with the Super Admin. This sample does not create real permissions.','प्रस्तावित टीम एक्सेस: असाइन किए गए रेस्टोरेंट और अनुमत सुविधाएँ। कीमत और भुगतान सुपर एडमिन के पास। यह सैंपल असली परमिशन नहीं बनाता।')}</span></div></aside></div>`;
  }
  function render() {
    if (!allowed(state.page)) state.page='home';
    document.documentElement.lang=state.language;
    const pages={home,orders,menu,tables,more,reports,posters,online,outlets,billing};
    root.innerHTML=`<div class="preview-bar"><div class="preview-label"><span class="dot"></span><b>DESIGN PREVIEW</b><span>${t('Sample data · No live account connected','सैंपल डेटा · कोई असली अकाउंट जुड़ा नहीं है')}</span></div><div class="preview-controls"><div class="segmented" aria-label="${t('Preview mode','प्रीव्यू मोड')}"><button data-view="owner" class="${state.view==='owner'?'active':''}" aria-pressed="${state.view==='owner'}">${t('Restaurant view','रेस्टोरेंट का पैनल')}</button><button data-view="admin" class="${state.view==='admin'?'active':''}" aria-pressed="${state.view==='admin'}">${t('Admin controls','एडमिन कंट्रोल')}</button></div><button class="reset" data-action="reset">${icon('reset')}${t('Reset','रीसेट')}</button></div></div>
      <div class="shell"><aside class="sidebar"><div class="brand"><div class="brand-mark" aria-hidden="true">✳</div><div class="brand-name">TableBloom<small>RESTAURANT STUDIO</small></div></div><div class="restaurant-card"><div class="avatar">GK</div><div><b>Gulmohar Kitchen</b><small>${t('Your sample restaurant','आपका सैंपल रेस्टोरेंट')}</small></div></div><div><p class="nav-label">${state.view==='admin'?t('WORKSPACE','वर्कस्पेस'):t('YOUR EVERYDAY','रोज़ का काम')}</p>${state.view==='owner'?nav():`<nav class="side-nav" aria-label="${t('Admin navigation','एडमिन नेविगेशन')}"><button class="nav-button active" data-view="admin" aria-current="page">${icon('settings')}${t('Restaurant setup','रेस्टोरेंट सेटअप')}</button><button class="nav-button" data-view="owner">${icon('eye')}${t('Preview dashboard','पैनल देखें')}</button></nav>`}</div><div class="sidebar-bottom"><div class="help-card">${icon('help')}<h3>${t('A little help?','कुछ मदद चाहिए?')}</h3><p>${t('Your admin is just a<br>conversation away.','आपका एडमिन<br>मदद के लिए मौजूद है।')}</p><button data-action="help">${t('Get in touch','संपर्क करें')} </button></div><div class="profile"><div class="avatar">${state.view==='admin'?'RS':'AS'}</div><div><b>${state.view==='admin'?'Ravi Sharma':'Amit Sharma'}</b><small>${state.view==='admin'?t('Onboarding admin · Sample','ऑनबोर्डिंग एडमिन · सैंपल'):t('Restaurant owner','रेस्टोरेंट मालिक')}</small></div></div></div></aside>
      <main class="main" id="main" tabindex="-1">
      ${state.view==='admin'?admin():pages[state.page]()}<footer class="footer"><span><span class="flower">✳</span> ${t('A little simpler. A little calmer.','थोड़ा आसान। थोड़ा सुकून।')}</span><span>${t('TableBloom concept · Everything here is sample data','TableBloom कॉन्सेप्ट · यहाँ सब सैंपल डेटा है')}</span></footer></main></div>${state.view==='owner'?nav(true):''}`;
  }
  function toast(message) {
    const el=document.querySelector('#toast');
    clearTimeout(toastTimer);el.textContent=message;el.classList.add('show');
    toastTimer=setTimeout(()=>el.classList.remove('show'),3500);
  }
  function modal(title, body) {
    returnFocus=document.activeElement;
    dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close-dialog" aria-label="${t('Close','बंद करें')}">${icon('close')}</button></div>${body}`;
    if(!dialog.open)dialog.showModal();
  }
  function closeModal() { dialog.close(); }
  dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus()});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeModal()}});
  function previewMenu() {
    modal(t('A look at your guest menu','मेहमानों का मेन्यू'),`<div class="eyebrow muted">Gulmohar Kitchen · ${t('Sample','सैंपल')}</div><p class="dialog-copy">${state.features.orders?(state.accepting?t('Sample ordering is open.','सैंपल ऑर्डर लेना चालू है।'):t('New orders are paused. Guests can still browse the menu.','नए ऑर्डर बंद हैं। मेहमान मेन्यू देख सकते हैं।')):t('Browse-only menu. Ordering is not enabled.','सिर्फ़ मेन्यू देखने की सुविधा। ऑर्डर लेना चालू नहीं है।')}</p><div class="mini-menu">${state.menu.map(d=>`<div><span>${esc(dishName(d))}${!d.available?`<small>${t('Sold out','खत्म')}</small>`:''}</span><b>${money(d.price)}</b></div>`).join('')}</div>`);
  }
  function addDish() {
    modal(t('Something new on the menu?','मेन्यू में कुछ नया?'),`<p class="dialog-copy">${t('Add a vegetarian dish to this sample menu.','सैंपल मेन्यू में शाकाहारी डिश जोड़ें।')}</p><form id="add-dish-form"><label class="field">${t('Dish name','डिश का नाम')}<input name="name" required maxlength="80" placeholder="${t('e.g. Dal makhani','जैसे दाल मखनी')}"></label><label class="field">${t('Price (₹)','कीमत (₹)')}<input name="price" type="number" min="1" max="10000" step="1" required placeholder="180"></label><div class="dialog-actions"><button class="btn" type="button" data-action="close-dialog">${t('Cancel','रद्द करें')}</button><button class="btn primary" type="submit">${t('Add to menu','मेन्यू में जोड़ें')}</button></div></form>`);
  }
  function addOrder(table) {
    if(!state.features.orders)return;
    const available=state.menu.filter(d=>d.available);
    if(!available.length){toast(t('Make a dish available in Menu first.','पहले मेन्यू में कोई डिश उपलब्ध करें।'));return;}
    modal(t('Add a sample order','सैंपल ऑर्डर जोड़ें'),`<form id="add-order-form">${state.features.tables?`<label class="field">${t('Table','टेबल')}<select name="table">${Array.from({length:8},(_,i)=>`<option value="${i+1}" ${+table===i+1?'selected':''}>${t('Table ','टेबल ')}${i+1}</option>`).join('')}</select></label>`:''}<label class="field">${t('Dish','डिश')}<select name="dish">${available.map(d=>`<option value="${d.id}">${esc(dishName(d))} · ${money(d.price)}</option>`).join('')}</select></label><label class="field">${t('Quantity','मात्रा')}<input name="qty" type="number" value="1" min="1" max="20" step="1" required></label><p class="admin-note">${t('This creates a sample staff-entered order, including when guest QR ordering is paused.','यह स्टाफ़ का सैंपल ऑर्डर है। मेहमानों के QR ऑर्डर बंद होने पर भी इसे जोड़ सकते हैं।')}</p><div class="dialog-actions"><button class="btn" type="button" data-action="close-dialog">${t('Cancel','रद्द करें')}</button><button class="btn primary" type="submit">${t('Add order','ऑर्डर जोड़ें')}</button></div></form>`);
  }
  function bill(table) {
    if(!state.features.tables)return;
    const open=state.orders.filter(o=>o.table===+table&&!o.paid);
    const total=open.reduce((n,o)=>n+orderTotal(o),0);
    if(!open.length)return;
    const allServed=open.every(o=>o.status==='served');
    modal(t('Table '+table+' · Sample bill','टेबल '+table+' · सैंपल बिल'),`<div class="mini-menu">${open.flatMap(o=>o.items).map(i=>{const d=state.menu.find(d=>d.id===i.dish);return `<div><span>${i.qty} × ${esc(dishName(d))}</span><b>${money(d.price*i.qty)}</b></div>`}).join('')}</div><div class="receipt-total"><span>${t('Total','कुल')}</span><span>${money(total)}</span></div><p class="admin-note">${allServed?t('Confirm only after receiving payment. This changes sample data only.','भुगतान मिलने पर ही पुष्टि करें। सिर्फ़ सैंपल डेटा बदलेगा।'):t('Serve the remaining orders before closing this sample bill.','यह सैंपल बिल बंद करने से पहले बाकी ऑर्डर परोसें।')}</p><div class="dialog-actions"><button class="btn" data-action="close-dialog">${t('Close','बंद करें')}</button><button class="btn primary" data-action="pay-table" data-value="${table}" ${allServed?'':'disabled'}>${t('Payment received','भुगतान मिल गया')}</button></div>`);
  }
  function downloadPoster() {
    if(!state.features.posters)return;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#244d3b"/><rect x="40" y="40" width="1000" height="1270" rx="30" fill="none" stroke="#b5c59d"/><circle cx="540" cy="420" r="170" fill="none" stroke="#adc69b"/><circle cx="540" cy="420" r="140" fill="none" stroke="#adc69b"/><text x="540" y="470" font-family="Georgia,serif" font-size="130" fill="#e7edc8" text-anchor="middle">G</text><g fill="#e7edc8" text-anchor="middle" font-family="Arial,sans-serif"><text x="540" y="160" font-size="24" letter-spacing="7">GULMOHAR KITCHEN</text><text x="540" y="750" font-size="85">Let’s celebrate.</text><text x="540" y="855" font-size="85">Together.</text><text x="540" y="960" font-size="26">Your next party at Gulmohar Kitchen.</text><text x="540" y="1200" font-size="18" letter-spacing="3">TABLEBLOOM · SAMPLE PARTY POSTER</text></g></svg>`;
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    const a=document.createElement('a');a.href=url;a.download='gulmohar-sample-poster.svg';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    toast(t('Sample poster downloaded.','सैंपल पोस्टर डाउनलोड हो गया।'));
  }
  function info(action) {
    const content={
      help:[t('You’ve got a helping hand.','मदद आपके साथ है।'),t('Ravi is the assigned onboarding admin in this sample. In the finished product, this is where the owner can contact their admin. No message is sent from this preview.','इस सैंपल में रवि आपके एडमिन हैं। असली प्रोडक्ट में यहाँ से अपने एडमिन से संपर्क कर सकेंगे। इस प्रीव्यू से कोई मैसेज नहीं जाता।')],
      subscription:[t('Your sample subscription','आपका सैंपल सब्सक्रिप्शन'),t('Active until 31 December 2026. This is an illustrative subscription status. No payment or renewal is connected.','31 दिसंबर 2026 तक चालू। यह उदाहरण का सब्सक्रिप्शन है। कोई भुगतान या रिन्यूअल जुड़ा नहीं है।')],
      'restaurant-details':[t('Gulmohar Kitchen','गुलमोहर किचन'),t('A fictional neighbourhood restaurant with 8 tables. Sample opening hours: 11 AM – 11 PM. Owner: Amit Sharma. Admin: Ravi Sharma.','8 टेबल वाला काल्पनिक रेस्टोरेंट। सैंपल समय: सुबह 11 से रात 11 बजे तक। मालिक: अमित शर्मा। एडमिन: रवि शर्मा।')],
    }[action];
    modal(content[0],`<p class="dialog-copy">${content[1]}</p><div class="dialog-actions"><button class="btn primary" data-action="close-dialog">${t('Got it','ठीक है')}</button></div>`);
  }
  function navigate(page) {
    if(!allowed(page))return;
    state.page=page;state.view='owner';render();
    document.querySelector('#main').focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }
  function redrawKeepingFocus(attribute,value) {
    render();
    root.querySelector(`[${attribute}="${value}"]`)?.focus({preventScroll:true});
  }
  document.addEventListener('click', event => {
    const b=event.target.closest('button');if(!b)return;
    if(b.dataset.view){state.view=b.dataset.view;state.page='home';redrawKeepingFocus('data-view',state.view);return;}
    if(b.dataset.page){navigate(b.dataset.page);return;}
    if(b.dataset.preset){
      state.features={...presets[b.dataset.preset]};state.page='home';redrawKeepingFocus('data-preset',b.dataset.preset);
      toast(t('Sample setup updated. Try the restaurant view.','सैंपल सेटअप अपडेट हो गया। रेस्टोरेंट का पैनल देखें।'));return;
    }
    if(b.dataset.feature){
      const key=b.dataset.feature;state.features[key]=!state.features[key];
      if(key==='orders'&&!state.features.orders){state.features.tables=false;state.features.online=false;state.channel='all';}
      if((key==='tables'||key==='online')&&state.features[key])state.features.orders=true;
      if(key==='online'&&!state.features.online){state.channel='all';state.onlineLinkCreated=false;}
      redrawKeepingFocus('data-feature',key);toast(t('Sample features updated.','सैंपल सुविधाएँ अपडेट हो गईं।'));return;
    }
    if(b.dataset.channel){if(!state.features.online)return;state.channel=b.dataset.channel;redrawKeepingFocus('data-channel',state.channel);return;}
    if(b.dataset.filter){state.filter=b.dataset.filter;redrawKeepingFocus('data-filter',state.filter);return;}
    const action=b.dataset.action,value=b.dataset.value;
    if(action==='navigate'){navigate(value);return;}
    if(action==='language'){state.language=state.language==='en'?'hi':'en';redrawKeepingFocus('data-action','language');return;}
    if(action==='reset'){clearTimeout(toastTimer);state=initial();render();toast(t('A fresh sample. Ready to explore.','सैंपल रीसेट हो गया। फिर से देखें।'));return;}
    if(action==='close-dialog'){closeModal();return;}
    if(action==='accepting'&&state.features.orders){state.accepting=!state.accepting;redrawKeepingFocus('data-action','accepting');toast(state.accepting?t('Sample guest orders are open.','सैंपल मेहमान ऑर्डर चालू हैं।'):t('Sample guest orders paused. Existing orders stay open.','सैंपल मेहमान ऑर्डर बंद। पुराने ऑर्डर खुले रहेंगे।'));return;}
    if(action==='preview-menu'){previewMenu();return;}
    if(action==='add-dish'){addDish();return;}
    if(action==='add-order'){addOrder(value);return;}
    if(action==='toggle-dish'){
      const dish=state.menu.find(d=>d.id===+value);if(!dish)return;dish.available=!dish.available;
      render();root.querySelector(`[data-action="toggle-dish"][data-value="${value}"]`)?.focus({preventScroll:true});
      toast(dishName(dish)+' · '+(dish.available?t('Available','उपलब्ध'):t('Sold out','खत्म')));return;
    }
    if(action==='advance-order'&&state.features.orders){
      const order=state.orders.find(o=>o.id===+value);if(!order)return;
      order.status=({new:'preparing',preparing:'ready',ready:'served'})[order.status]||order.status;
      render();const next=root.querySelector(`[data-action="advance-order"][data-value="${value}"]`);(next||root.querySelector('#main')).focus({preventScroll:true});
      toast(`#${order.id} · ${statusName(order.status)}`);return;
    }
    if(action==='order-details'&&state.features.orders){
      const o=state.orders.find(o=>o.id===+value);if(!o)return;
      modal(t('Order #','ऑर्डर #')+o.id,`<p class="dialog-copy">${statusName(o.status)}</p><div class="mini-menu">${o.items.map(i=>{const d=state.menu.find(d=>d.id===i.dish);return `<div><span>${i.qty} × ${esc(dishName(d))}</span><b>${money(d.price*i.qty)}</b></div>`}).join('')}</div><div class="receipt-total"><span>${t('Total','कुल')}</span><span>${money(orderTotal(o))}</span></div>`);return;
    }
    if(action==='table-bill'){bill(value);return;}
    if(action==='pay-table'&&state.features.tables){
      const orders=state.orders.filter(o=>o.table===+value&&!o.paid);if(!orders.length||orders.some(o=>o.status!=='served'))return;
      orders.forEach(o=>o.paid=true);closeModal();render();toast(t('Sample bill paid. Table is available.','सैंपल बिल का भुगतान हो गया। टेबल अब खाली है।'));return;
    }
    if(action==='download-poster'){downloadPoster();return;}
    if(action==='download-qr'){downloadQR();return;}
    if(action==='create-online-link'&&state.features.online){state.onlineLinkCreated=true;render();document.querySelector('#online-link')?.focus();return;}
    if(action==='copy-online-link'&&state.features.online){copyOnlineLink();return;}
    if(action==='sample-online-order'&&state.features.online){
      const dish=state.menu.find(d=>d.available);if(!dish){toast(t('Make a dish available first.','पहले कोई डिश उपलब्ध करें।'));return;}
      state.orders.unshift({id:Math.max(...state.orders.map(o=>o.id))+1,table:0,status:'new',channel:'online',age:0,paid:false,items:[{dish:dish.id,qty:1}]});
      state.channel='online';state.filter='all';navigate('orders');toast(t('Sample online order added.','सैंपल ऑनलाइन ऑर्डर जुड़ गया।'));return;
    }
    if(['help','subscription','restaurant-details'].includes(action))info(action);
  });
  document.addEventListener('input',event=>{
    if(event.target.id==='dish-search'){state.search=event.target.value;document.querySelector('#menu-list').innerHTML=menuList();}
  });
  document.addEventListener('submit',event=>{
    if(!['add-dish-form','add-order-form'].includes(event.target.id))return;
    event.preventDefault();const form=event.target;if(!form.reportValidity())return;
    const data=new FormData(form);
    if(form.id==='add-dish-form'){
      const name=String(data.get('name')).trim(),price=Number(data.get('price'));
      if(!name||!Number.isInteger(price)||price<1||price>10000)return;
      state.menu.push({id:Math.max(...state.menu.map(d=>d.id))+1,name,hi:name,price,category:'New dishes',categoryHi:'नई डिश',emoji:'🍽️',tone:'green',available:true});
      state.search='';closeModal();navigate('menu');toast(t('New dish added to the sample menu.','नई डिश सैंपल मेन्यू में जुड़ गई।'));
    }else if(state.features.orders){
      const dish=Number(data.get('dish')),qty=Number(data.get('qty')),table=state.features.tables?Number(data.get('table')):0;
      if(!state.menu.some(d=>d.id===dish&&d.available)||!Number.isInteger(qty)||qty<1||qty>20||(state.features.tables&&(!Number.isInteger(table)||table<1||table>8)))return;
      state.orders.unshift({id:Math.max(...state.orders.map(o=>o.id))+1,table,status:'new',age:0,paid:false,items:[{dish,qty}]});
      state.filter='all';closeModal();navigate('orders');toast(t('Sample order added.','सैंपल ऑर्डर जुड़ गया।'));
    }
  });
  render();
})();
