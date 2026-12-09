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
  };
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.menu}</svg>`;
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => '₹' + new Intl.NumberFormat('en-IN', {maximumFractionDigits: 0}).format(value);
  const presets = {
    menu: {orders:false,tables:false,reports:false,posters:false,outlets:false},
    counter: {orders:true,tables:false,reports:false,posters:false,outlets:false},
    dinein: {orders:true,tables:true,reports:false,posters:false,outlets:false},
  };
  const initial = () => ({
    language:'en', view:'owner', page:'home', filter:'all', search:'', accepting:true,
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
    {key:'posters',name:t('Promotional posters','प्रचार के पोस्टर'),description:t('A little help spreading the word.','रेस्टोरेंट के प्रचार के लिए पोस्टर।'),icon:'posters'},
    {key:'outlets',name:t('Multiple outlets','एक से ज़्यादा आउटलेट'),description:t('For owners who manage more than one location.','उनके लिए जिनकी एक से ज़्यादा शाखाएँ हैं।'),icon:'outlets'},
  ];
  const pageName = page => ({home:t('Home','होम'),orders:t('Orders','ऑर्डर'),menu:t('Menu','मेन्यू'),tables:t('Tables & bills','टेबल और बिल'),more:t('More','और'),reports:t('Reports','रिपोर्ट'),posters:t('Posters','पोस्टर'),outlets:t('Outlets','आउटलेट')})[page] || t('Home','होम');
  const allowed = page => ['home','menu','more'].includes(page) || state.features[page] === true;
  const navItems = () => ['home',...(state.features.orders?['orders']:[]),'menu',...(state.features.tables?['tables']:[]),'more'];
  function nav(mobile = false) {
    return `<nav class="${mobile?'mobile-nav':'side-nav'}" aria-label="${t(mobile?'Mobile navigation':'Main navigation',mobile?'मोबाइल नेविगेशन':'मुख्य नेविगेशन')}">${navItems().map(page => `<button type="button" class="nav-button ${state.page === page || (page === 'more' && ['reports','posters','outlets'].includes(state.page))?'active':''}" data-page="${page}" ${state.page===page?'aria-current="page"':''}>${icon(page)}<span>${pageName(page)}</span>${page==='orders'&&newOrders().length?`<span class="count">${newOrders().length}</span>`:''}</button>`).join('')}</nav>`;
  }
  function quick(iconName, title, subtitle, action, value='') {
    return `<button type="button" class="quick-action" data-action="${action}" ${value?`data-value="${esc(value)}"`:''}><span class="quick-icon">${icon(iconName)}</span><span><b>${title}</b><small>${subtitle}</small></span>${icon('chevron')}</button>`;
  }
  function pageHeading(title, subtitle, action = '') {
    return `<div class="page-heading"><div><div class="eyebrow">${t('Gulmohar Kitchen · Sample restaurant','गुलमोहर किचन · सैंपल रेस्टोरेंट')}</div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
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
    const count = newOrders().length;
    const total = 4865+state.orders.reduce((sum,o)=>sum+orderTotal(o),0);
    const summary=(label,value,note,symbol,extra='')=>`<article class="summary-card ${extra}"><div class="summary-label">${label}<span class="summary-icon">${icon(symbol)}</span></div><div class="summary-value">${value}</div><p>${note}</p></article>`;
    const summaryItems=state.features.orders?[
      summary(t('Today’s orders','आज के ऑर्डर'),14+state.orders.length,t('A good day in the making','आज मिले कुल ऑर्डर'),'orders'),
      summary(t('Live orders','चालू ऑर्डर'),liveOrders().length,t('In your kitchen right now','अभी रसोई में काम चल रहा है'),'clock'),
      summary(t('Order value','ऑर्डर की राशि'),money(total),t('Payment collection not confirmed','प्राप्त भुगतान की पुष्टि नहीं'),'receipt'),
      summary(t('Ordering status','ऑर्डर की स्थिति'),state.accepting?t('Accepting','चालू'):t('Paused','बंद'),state.accepting?t('Guests can place new orders','मेहमान नए ऑर्डर दे सकते हैं'):t('Existing orders stay open','पुराने ऑर्डर खुले हैं'),'store','status-summary'),
    ]:[
      summary(t('Your dishes','आपकी डिश'),state.menu.length,t('On your digital menu','आपके डिजिटल मेन्यू में'),'menu'),
      summary(t('Available','उपलब्ध'),state.menu.filter(d=>d.available).length,t('Ready for your guests','मेहमानों के लिए तैयार'),'check'),
      summary(t('Sold out','खत्म'),state.menu.filter(d=>!d.available).length,t('Easy to switch back on','एक टैप में फिर चालू करें'),'clock'),
      summary(t('Menu mode','मेन्यू का प्रकार'),t('View only','सिर्फ़ मेन्यू'),t('Ordering is not enabled','ऑर्डर की सुविधा बंद है'),'store','status-summary'),
    ];
    const noticeTitle=!state.features.orders?t('Your menu is ready to welcome guests.','आपका मेन्यू मेहमानों के लिए तैयार है।'):count?t(`${count} new ${count===1?'order is':'orders are'} waiting.`,`${count} नए ऑर्डर आपका इंतज़ार कर रहे हैं।`):t('All new orders are taken care of.','सभी नए ऑर्डर ले लिए गए हैं।');
    return pageHeading(t('Good evening, Amit.','नमस्ते, अमित।'),t('Here’s how your restaurant is doing today.','आज आपके रेस्टोरेंट का हाल, एक नज़र में।'),`<button class="btn" data-action="preview-menu">${icon('eye')}${t('View your menu','अपना मेन्यू देखें')}</button>`)+`
      <div class="summary-grid">${summaryItems.join('')}</div>
      <section class="service-notice"><div class="notice-icon">${icon(state.features.orders&&count?'bell':'check')}</div><div class="notice-copy"><h2>${noticeTitle}</h2><p>${state.features.orders?t('A quick look now keeps your service running smoothly.','ऑर्डर पर एक नज़र डालें और सर्विस आसान रखें।'):t('Keep dishes, prices and availability up to date.','डिश, कीमत और उपलब्धता अपडेट रखें।')}</p></div><button class="btn primary" data-page="${state.features.orders?'orders':'menu'}">${t(state.features.orders?'View live orders':'Manage menu',state.features.orders?'चालू ऑर्डर देखें':'मेन्यू बदलें')}</button></section>
      <div class="content-grid"><section class="dashboard-panel orders-panel"><div class="section-head"><div><h2>${state.features.orders?t('Live orders','चालू ऑर्डर'):t('From your menu','आपके मेन्यू से')}</h2><p>${state.features.orders?t('Every table, a little closer to served.','हर टेबल के ऑर्डर पर नज़र रखें।'):t('Your dishes, just a tap away.','आपकी डिश, एक टैप पर।')}</p></div><button class="text-link" data-page="${state.features.orders?'orders':'menu'}">${t('View all','सभी देखें')}</button></div>${state.features.orders?orderRows(liveOrders().slice(0,3)):`<div class="menu-list">${state.menu.slice(0,3).map(dishRow).join('')}</div>`}</section>
      <section class="dashboard-panel actions-panel"><div class="section-head"><div><h2>${t('Quick actions','झटपट काम')}</h2><p>${t('The little things, made easier.','रोज़ के काम, अब और आसान।')}</p></div></div><div class="quick-list">${quick('plus',t('Add a dish','नई डिश जोड़ें'),t('Bring something new to the menu.','मेन्यू में कुछ नया जोड़ें।'),'add-dish')}${quick('menu',t('Manage availability','डिश चालू या बंद करें'),t('Sold out? Switch a dish off.','खत्म हो गई? डिश बंद करें।'),'navigate','menu')}${state.features.tables?quick('tables',t('Tables & bills','टेबल और बिल'),t('Open tables and their running bills.','खुली टेबल और उनके बिल।'),'navigate','tables'):quick('eye',t('Preview your menu','अपना मेन्यू देखें'),t('See what your guests will see.','देखें मेहमानों को क्या दिखेगा।'),'preview-menu')}</div></section></div>
      <div class="service-footer"><span class="service-footer-icon">${icon('leaf')}</span><div><b>${t('Made for the way you work.','आपके काम के हिसाब से।')}</b><p>${t('Your dashboard shows only the tools your restaurant needs.','आपके पैनल में सिर्फ़ आपके काम की सुविधाएँ दिखती हैं।')}</p></div><button class="text-link" data-action="help">${t('Need a hand?','मदद चाहिए?')}</button></div>`;
  }
  function orders() {
    const shown = state.orders.filter(o => state.filter==='all'||o.status===state.filter);
    return pageHeading(t('Every order, under control.','हर ऑर्डर, आपके सामने।'),t('Accept it. Prepare it. Serve it with a smile.','ऑर्डर लें। तैयार करें। खुशी से परोसें।'),`<button class="btn primary" data-action="add-order">${icon('plus')}${t('Add an order','ऑर्डर जोड़ें')}</button>`)+`<div class="tabs" aria-label="${t('Filter orders','ऑर्डर फ़िल्टर')}">${['all','new','preparing','ready','served'].map(s=>`<button class="filter-button ${state.filter===s?'active':''}" data-filter="${s}" aria-pressed="${state.filter===s}">${s==='all'?t('All orders','सभी ऑर्डर'):statusName(s)}${s==='new'?' · '+newOrders().length:''}</button>`).join('')}</div>`+orderRows(shown);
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
    return pageHeading(t('A few more helpful things.','कुछ और काम की चीज़ें।'),t('Everything else, neatly out of the way.','बाकी सुविधाएँ, एक जगह पर।'))+`<div class="more-grid">${quick('store',t('Restaurant details','रेस्टोरेंट की जानकारी'),t('Name, hours and contact information.','नाम, समय और संपर्क की जानकारी।'),'restaurant-details')}${quick('receipt',t('Your subscription','आपका सब्सक्रिप्शन'),t('Sample plan · Active until 31 Dec 2026','सैंपल प्लान · 31 दिसंबर 2026 तक चालू'),'subscription')}${features().filter(f=>['reports','posters','outlets'].includes(f.key)&&state.features[f.key]).map(f=>quick(f.icon,f.name,f.description,'navigate',f.key)).join('')}${quick('help',t('Need a hand?','मदद चाहिए?'),t('Your onboarding admin is here to help.','आपका एडमिन मदद के लिए है।'),'help')}</div><div class="wide-note">${icon('settings')}<span>${t('Only tools enabled for this restaurant appear here. Try “Admin controls” above to change them.','यहाँ सिर्फ़ आपके रेस्टोरेंट की चालू सुविधाएँ दिखती हैं। ऊपर “एडमिन कंट्रोल” से बदलकर देखें।')}</span></div>`;
  }
  function reports() {
    return pageHeading(t('A little clarity on your day.','आज के काम की साफ तस्वीर।'),t('Illustrative weekly figures for this sample restaurant.','इस सैंपल रेस्टोरेंट के लिए उदाहरण की साप्ताहिक रिपोर्ट।'))+`<section class="card"><div class="row between"><h2>${t('Orders this week','इस हफ़्ते के ऑर्डर')}</h2><span class="badge ready">${t('Sample data','सैंपल डेटा')}</span></div><div class="report-bars">${[18,25,21,32,28,42,18].map((n,i)=>`<div class="bar-column"><b>${n}</b><svg class="bar" viewBox="0 0 50 50" preserveAspectRatio="none" height="${n*2.5}" aria-hidden="true"><rect width="50" height="50" fill="currentColor" stroke="none"/></svg><span>${t(['Thu','Fri','Sat','Sun','Mon','Tue','Wed'][i],['गुरु','शुक्र','शनि','रवि','सोम','मंगल','बुध'][i])}</span></div>`).join('')}</div><p class="admin-note">${t('Popular dish: Paneer butter masala · Order value is not confirmed payment collection.','सबसे लोकप्रिय: पनीर बटर मसाला · ऑर्डर की राशि, प्राप्त भुगतान की पुष्टि नहीं है।')}</p></section>`;
  }
  function posters() {
    return pageHeading(t('Good food deserves a little buzz.','अच्छे खाने की बात फैलाएँ।'),t('An example of an optional tool, added only when you need it.','एक अतिरिक्त सुविधा, जो ज़रूरत पर ही दिखाई देती है।'))+`<section class="service-card"><div class="eyebrow">Gulmohar Kitchen</div><h2>${t('Good food.<br>Great company.','स्वादिष्ट खाना।<br>अपनों का साथ।')}</h2><p>${t('Freshly made. Happily served.','ताज़ा खाना। दिल से परोसा।')}</p><button class="btn light" data-action="download-poster">${icon('download')}${t('Download sample poster','सैंपल पोस्टर डाउनलोड करें')}</button><div class="hero-art">${icon('leaf')}</div></section>`;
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
      <section class="card"><div class="eyebrow muted">${t('Step 02 · Make it their own','दूसरा कदम · ज़रूरत के हिसाब से बदलें')}</div><h2 class="admin-section-title">${t('Only switch on what’s useful.','सिर्फ़ काम की सुविधाएँ चालू करें।')}</h2><div class="feature-list"><div class="feature-row"><span class="quick-icon">${icon('menu')}</span><div class="order-info"><b>${t('Menu management','मेन्यू मैनेजमेंट')}</b><p>${t('Dishes, prices and availability.','डिश, कीमत और उपलब्धता।')}</p></div><span class="always-on">${t('Always included','हमेशा शामिल')}</span></div>${features().map(f=>`<div class="feature-row"><span class="quick-icon">${icon(f.icon)}</span><div class="order-info"><b>${f.name}</b><p>${f.description}</p></div><button class="toggle" data-feature="${f.key}" role="switch" aria-checked="${state.features[f.key]}" aria-label="${f.name}"><span class="switch-track"></span></button></div>`).join('')}</div><p class="admin-note">${t('Changes apply immediately to this sample. Turning a tool off keeps the sample orders and menu intact. Refreshing the page resets everything.','बदलाव इस सैंपल में तुरंत दिखेंगे। सुविधा बंद करने पर ऑर्डर और मेन्यू नहीं मिटते। पेज रीफ़्रेश करने पर सैंपल रीसेट होगा।')}</p></section></div>
      <aside class="card admin-preview"><div class="eyebrow muted">${t('Owner’s view','मालिक का पैनल')}</div><h2 class="admin-section-title">${t('Less on the screen.<br>More room to work.','स्क्रीन पर कम भीड़।<br>काम करना आसान।')}</h2><p>${t('Here’s the navigation this owner will see. Extra tools stay inside More.','मालिक को ये विकल्प दिखेंगे। अतिरिक्त सुविधाएँ “और” में रहेंगी।')}</p><div class="preview-nav">${navItems().map(p=>`<div>${icon(p)}${pageName(p)}</div>`).join('')}${features().filter(f=>['reports','posters','outlets'].includes(f.key)&&state.features[f.key]).map(f=>`<div>${icon(f.icon)}${f.name}</div>`).join('')}</div><button class="btn primary" data-view="owner">${t('Try the owner’s dashboard','मालिक का पैनल देखें')}</button><div class="permission-note">${icon('shield')}<span>${t('Proposed team access: assigned restaurants and allowed tools. Pricing and payments remain with the Super Admin. This sample does not create real permissions.','प्रस्तावित टीम एक्सेस: असाइन किए गए रेस्टोरेंट और अनुमत सुविधाएँ। कीमत और भुगतान सुपर एडमिन के पास। यह सैंपल असली परमिशन नहीं बनाता।')}</span></div></aside></div>`;
  }
  function render() {
    if (!allowed(state.page)) state.page='home';
    document.documentElement.lang=state.language;
    const pages={home,orders,menu,tables,more,reports,posters,outlets};
    root.innerHTML=`<div class="preview-bar"><div class="preview-label"><span class="dot"></span><b>DESIGN PREVIEW</b><span>${t('Sample data · No live account connected','सैंपल डेटा · कोई असली अकाउंट जुड़ा नहीं है')}</span></div><div class="preview-controls"><div class="segmented" aria-label="${t('Preview mode','प्रीव्यू मोड')}"><button data-view="owner" class="${state.view==='owner'?'active':''}" aria-pressed="${state.view==='owner'}">${t('Restaurant view','रेस्टोरेंट का पैनल')}</button><button data-view="admin" class="${state.view==='admin'?'active':''}" aria-pressed="${state.view==='admin'}">${t('Admin controls','एडमिन कंट्रोल')}</button></div><button class="reset" data-action="reset">${icon('reset')}${t('Reset','रीसेट')}</button></div></div>
      <div class="shell"><aside class="sidebar"><div class="brand"><div class="brand-mark" aria-hidden="true">✳</div><div class="brand-name">TableBloom<small>RESTAURANT STUDIO</small></div></div><div class="restaurant-card"><div class="avatar">GK</div><div><b>Gulmohar Kitchen</b><small>${t('Your sample restaurant','आपका सैंपल रेस्टोरेंट')}</small></div></div><div><p class="nav-label">${state.view==='admin'?t('WORKSPACE','वर्कस्पेस'):t('YOUR EVERYDAY','रोज़ का काम')}</p>${state.view==='owner'?nav():`<nav class="side-nav" aria-label="${t('Admin navigation','एडमिन नेविगेशन')}"><button class="nav-button active" data-view="admin" aria-current="page">${icon('settings')}${t('Restaurant setup','रेस्टोरेंट सेटअप')}</button><button class="nav-button" data-view="owner">${icon('eye')}${t('Preview dashboard','पैनल देखें')}</button></nav>`}</div><div class="sidebar-bottom"><div class="help-card">${icon('help')}<h3>${t('A little help?','कुछ मदद चाहिए?')}</h3><p>${t('Your admin is just a<br>conversation away.','आपका एडमिन<br>मदद के लिए मौजूद है।')}</p><button data-action="help">${t('Get in touch','संपर्क करें')} </button></div><div class="profile"><div class="avatar">${state.view==='admin'?'RS':'AS'}</div><div><b>${state.view==='admin'?'Ravi Sharma':'Amit Sharma'}</b><small>${state.view==='admin'?t('Onboarding admin · Sample','ऑनबोर्डिंग एडमिन · सैंपल'):t('Restaurant owner','रेस्टोरेंट मालिक')}</small></div></div></div></aside>
      <main class="main" id="main" tabindex="-1"><header class="topbar"><div class="breadcrumb">${icon('store')}<span>Gulmohar Kitchen</span><span class="crumb-divider">/</span><b class="crumb-page">${state.view==='admin'?t('Setup','सेटअप'):pageName(state.page)}</b></div><div class="topbar-actions">${state.view==='owner'&&state.features.orders?`<button class="status-button ${state.accepting?'':'paused'}" data-action="accepting" role="switch" aria-checked="${state.accepting}" aria-label="${t('Accept new orders','नए ऑर्डर लेना')}"><span class="status-dot"></span>${state.accepting?t('Taking orders','ऑर्डर चालू'):t('Orders paused','ऑर्डर बंद')}${icon('down')}</button>`:''}<button class="language" data-action="language" aria-label="${t('Switch to Hindi','अंग्रेज़ी में बदलें')}">${t('हिंदी','English')}</button></div></header>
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
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#244d3b"/><rect x="40" y="40" width="1000" height="1270" rx="30" fill="none" stroke="#b5c59d"/><circle cx="540" cy="420" r="170" fill="none" stroke="#adc69b"/><circle cx="540" cy="420" r="140" fill="none" stroke="#adc69b"/><text x="540" y="470" font-family="Georgia,serif" font-size="130" fill="#e7edc8" text-anchor="middle">G</text><g fill="#e7edc8" text-anchor="middle" font-family="Arial,sans-serif"><text x="540" y="160" font-size="24" letter-spacing="7">GULMOHAR KITCHEN</text><text x="540" y="750" font-size="85">Good food.</text><text x="540" y="855" font-size="85">Great company.</text><text x="540" y="960" font-size="26">Freshly made. Happily served.</text><text x="540" y="1200" font-size="18" letter-spacing="3">TABLEBLOOM · SAMPLE POSTER</text></g></svg>`;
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
      if(key==='orders'&&!state.features.orders)state.features.tables=false;
      if(key==='tables'&&state.features.tables)state.features.orders=true;
      redrawKeepingFocus('data-feature',key);toast(t('Sample features updated.','सैंपल सुविधाएँ अपडेट हो गईं।'));return;
    }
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
