const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div id="app"></div><div id="toast"></div>'}));
 await page.goto('https://tablebloom.test');
 await page.addStyleTag({content:fs.readFileSync('public/assets/styles.css','utf8').replace(/@import[^;]+;/g,'')});
 let source=fs.readFileSync('public/assets/app.js','utf8');
 const start=source.indexOf('(async()=>{try{let b=await api(\'bootstrap\')');
 const end=source.indexOf('})();',start)+5;assert(start>0&&end>start);
 source=source.slice(0,start)+source.slice(end);
 await page.addScriptTag({content:source});
 await page.evaluate(()=>{S.actor={full_name:'Test Owner',email:'test@example.com',outlets:[]};loadDashboard=async()=>{window.destination=S.ownerTab};openOwnerOutlets=async()=>{window.destination='outlets'};});
 for(const width of [1280,375,320]){
 await page.setViewportSize({width,height:900});
 await page.evaluate(()=>{S.ownerTab='more';ownerMore()});
 const nav=width>660?'.sidebar .nav-list':'.mobile-menu';
 assert.deepEqual(await page.locator(nav+' [data-nav]').evaluateAll(es=>es.map(e=>e.dataset.nav)),['overview','orders','menu','more']);
 assert.equal(await page.locator(nav+' .active').getAttribute('data-nav'),'more');
 for(const tab of ['outlets','analytics','billing','posters','settings']){
 await page.locator('.admin-main [data-nav="'+tab+'"]').click();
 assert.equal(await page.evaluate(()=>window.destination),tab);
 await page.evaluate(tab=>{S.ownerTab=tab;adminLayout('owner','Test','Test','')},tab);
 assert.equal(await page.locator(nav+' .active').getAttribute('data-nav'),'more');
 await page.evaluate(()=>{S.ownerTab='more';ownerMore()});
 }
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+width);
 }
 assert.deepEqual(await page.evaluate(()=>navs('admin').map(x=>x[0])),['overview','restaurants','team','subscriptions','pricing','health']);
 assert.deepEqual(await page.evaluate(()=>navs('agent').map(x=>x[0])),['overview']);
 assert.deepEqual(errors,[]);console.log('PASS: desktop/mobile four-item nav; all five More links; active parent; admin/agent unchanged.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
