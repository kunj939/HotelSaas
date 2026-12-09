const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let orders=[];const actor={id:5,role:'owner',full_name:'Test owner',email:'owner@example.test',active_restaurant_id:1,outlets:[{id:1,name:'Test kitchen',slug:'test-kitchen'}]};
 await page.route('**/*',async route=>{
 const url=new URL(route.request().url());if(url.hostname!=='tablebloom.test')return route.abort();
 if(url.pathname==='/api/index.php'){
 const key=url.searchParams.get('route');let data={};
 if(key==='bootstrap')data={csrf:'test',actor,app_url:'https://tablebloom.test'};
 if(key==='owner/overview')data={restaurant:{name:'Test kitchen',subscription_ends:'2099-01-01',table_count:5,ordering_enabled:1},stats:{}};
 if(key==='owner/orders')data={orders};
 return route.fulfill({json:data});
 }
 const file=path.join(process.cwd(),'public',url.pathname==='/'?'index.html':url.pathname.slice(1));
 if(!fs.existsSync(file))return route.fulfill({status:404,body:'not found'});
 const ext=path.extname(file);return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wav':'audio/wav'})[ext]||'application/octet-stream'});
 });
 await page.goto('https://tablebloom.test/#/owner');await page.locator('.sidebar [data-nav="orders"]').click();
 await page.locator('#voice-toggle').click();await page.waitForFunction(()=>S.voiceReady);
 assert.equal(await page.locator('#voice-toggle').getAttribute('aria-pressed'),'true');
 await page.waitForFunction(()=>voicePlayback.audio.currentTime>0.1);
 assert(await page.evaluate(()=>voicePlayback.audio.duration>2));
 await page.waitForFunction(()=>!voicePlayback.busy);
 await page.evaluate(()=>{window.clipStarts=0;voicePlayback.audio.addEventListener('play',()=>window.clipStarts++)});
 await page.locator('.sidebar [data-nav="more"]').click();
 orders=[{id:101,status:'new',token_no:8,table_no:4,items:[{quantity:1,dish_name:'Soup'}],total:100}];
 await page.evaluate(()=>checkNewOrders());await page.waitForFunction(()=>window.clipStarts===1);
 assert.match(await page.evaluate(()=>voicePlayback.audio.src),/new-order.wav$/);
 await page.evaluate(()=>checkNewOrders());assert.equal(await page.evaluate(()=>window.clipStarts),1);
 await page.locator('#ask-no').click();await page.locator('.sidebar [data-nav="orders"]').click();await page.locator('#voice-toggle').click();
 assert(await page.evaluate(()=>voicePlayback.audio.paused&&!S.voiceReady&&!S.voice));
 assert.deepEqual(errors,[]);console.log('PASS: real WAV playback and timing in Chrome; new order from More; no duplicate; OFF stops audio.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
