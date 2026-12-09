<?php
declare(strict_types=1);
require_once __DIR__.'/menu_template.php';
// Hostinger-compatible JSON API. Requires PHP 8.2+ and PDO MySQL.
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header_remove('X-Powered-By');
$configFile = __DIR__.'/config.local.php';
if (!is_file($configFile)) {
 http_response_code(503); echo json_encode(['error'=>'Setup required: copy api/config.example.php to api/config.local.php.']); exit;
}
$c = require $configFile;
if (!is_array($c)) { http_response_code(500); echo '{"error":"Invalid config"}'; exit; }
$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
if (session_status() !== PHP_SESSION_ACTIVE) {
 session_name('rq_session');
 // Keep dashboards signed in through a working day (PHP's default drops idle sessions after 24 minutes).
 ini_set('session.gc_maxlifetime','43200');
 session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>$secure,'httponly'=>true,'samesite'=>'Lax']);
 session_start();
}
if (!isset($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24));
require __DIR__.'/db.php';
require __DIR__.'/admin_accounts.php';
require __DIR__.'/images.php';
require __DIR__.'/payu.php';
function respond($data,int $status=200):never { http_response_code($status); echo json_encode($data,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);exit; }
function fail(string $message,int $code=400):never { respond(['error'=>$message],$code); }
function body():array { $x=json_decode(file_get_contents('php://input') ?: '{}',true);if(!is_array($x))fail('Invalid JSON');return $x; }
function val($v,int $max=200):string { return trim(mb_substr((string)($v??''),0,$max)); }
function hexcolor($v,string $default):string {$x=val($v,7);return preg_match('/^#[0-9a-fA-F]{6}$/D',$x)?$x:$default;}
function num($v,float $min=0,float $max=999999):float {if(!is_numeric($v)||!is_finite((float)$v)) fail('Invalid numeric value');$n=(float)$v;if($n<$min||$n>$max) fail('Value out of range');return round($n,2);}
function actor():?array {
 if(!isset($_SESSION['uid']))return null;
 $extra=adminAccountsReady()?'username,auth_version,':'';
 $a=one('SELECT id,restaurant_id,role,full_name,email,'.$extra.'active FROM users WHERE id=?',[(int)$_SESSION['uid']]);
 if(!$a||!$a['active']||(int)($a['auth_version']??0)!==(int)($_SESSION['auth_version']??0))return null;
 unset($a['auth_version']);return $a;
}
function requireRole(string ...$roles):array {$a=actor();if(!$a||!in_array($a['role'],$roles,true))fail('Please sign in with the required account',401);return $a;}
// Restaurants this owner/staff login may open. users.restaurant_id is the home restaurant; owners can be linked to more.
function outlets(array $a):array {
 if(in_array($a['role'],['super','admin'],true))return [];
 return rows('SELECT r.id,r.name,r.slug,r.address,r.qr_mode FROM restaurants r LEFT JOIN restaurant_access ra ON ra.restaurant_id=r.id AND ra.user_id=? WHERE (ra.user_id IS NOT NULL OR r.id=?) AND r.status<>"suspended" AND r.deleted_at IS NULL ORDER BY r.id=? DESC,r.name,r.id',[$a['id'],(int)$a['restaurant_id'],(int)$a['restaurant_id']]);
}
function outletIds(array $a):array {return array_map(fn($o)=>(int)$o['id'],outlets($a));}
function placeholders(array $ids):string {return implode(',',array_fill(0,count($ids),'?'));}
// The restaurant currently open in the dashboard (switchable when the owner has several outlets).
function rid(array $a):int {
 $ids=outletIds($a);if(!$ids)fail('This restaurant account is stopped. Contact TableBloom support.',403);$sel=(int)($_SESSION['rid']??0);
 return in_array($sel,$ids,true)?$sel:(in_array((int)$a['restaurant_id'],$ids,true)?(int)$a['restaurant_id']:$ids[0]);
}
function actorInfo():?array {$a=actor();if(!$a||in_array($a['role'],['super','admin'],true))return $a;$a['outlets']=outlets($a);$a['active_restaurant_id']=$a['outlets']?rid($a):null;return $a;}
// Self-created outlets share an existing owner login rather than creating a second account.
function restaurantOwner(int $id):?array {
 return one('SELECT u.id,u.email FROM users u LEFT JOIN restaurant_access ra ON ra.user_id=u.id AND ra.restaurant_id=? WHERE u.role="owner" AND (u.restaurant_id=? OR ra.user_id IS NOT NULL) ORDER BY (u.restaurant_id=?) DESC,u.id LIMIT 1',[$id,$id,$id]);
}
// Orders of any outlet this login can open; used so the combined order view can act on every outlet's orders.
function outletOrder(array $a,int $id):?array {$ids=outletIds($a);return $ids?one('SELECT id,restaurant_id,status FROM orders WHERE id=? AND restaurant_id IN ('.placeholders($ids).')',array_merge([$id],$ids)):null;}
function csrf():void {if(!hash_equals($_SESSION['csrf'],(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')))fail('Session expired. Refresh and retry.',419);}
function mutation():void {if($_SERVER['REQUEST_METHOD']!=='POST')fail('Method not allowed',405);csrf();}
function audit(string $action,?int $rid=null,string $detail=''):void {$a=actor();execq('INSERT INTO audit_logs(user_id,restaurant_id,action,detail) VALUES(?,?,?,?)',[$a['id']??null,$rid,$action,substr($detail,0,400)]);}
function statusActive(array $r):bool {
 $b=billingRestaurant((int)$r['id']);
 return $b&&!$b['deleted_at']&&in_array($r['status'],['active','trial'],true)&&in_array($b['status'],['active','trial'],true)&&$b['subscription_ends']>=date('Y-m-d')&&(int)$r['ordering_enabled']===1;
}
function orderRow(array $o):array { $o['items']=rows('SELECT dish_name,variant_name,addons_json,quantity,unit_price,line_total FROM order_items WHERE order_id=?',[$o['id']]); foreach($o['items'] as &$item){$item['addons']=json_decode($item['addons_json']??'[]',true)?:[];unset($item['addons_json']);}return $o; }
function imagePath($image):bool { $x=val($image,800);return !$x || bundledMenuPhoto($x) || preg_match('~^/uploads/[a-f0-9]{32}\.(jpg|jpeg|png|webp)$~',$x) || (str_starts_with($x,'https://upload.wikimedia.org/') && !str_contains($x,'"')); }
function jsonOptions($arr,int $max=15):string {
 if(!is_array($arr) || count($arr)>$max)fail('Too many item options');$out=[];
 foreach($arr as $a){if(!is_array($a))fail('Invalid item option');$name=val($a['name']??'',80);if(!$name)fail('Option name required');$out[]=['name'=>$name,'price'=>num($a['price']??0,0,50000)];}
 return json_encode($out,JSON_UNESCAPED_UNICODE);
}
function iphash():string {global $c;return hash_hmac('sha256',$_SERVER['REMOTE_ADDR']??'unknown',$c['app_secret']);}
// Staff-entered orders (WhatsApp, phone, walk-in) use their own hash so they never count toward a guest's rate limit.
function staffHash():string {global $c;return hash_hmac('sha256','staff-entry',$c['app_secret']);}
// Validates a cart against server-side prices. Guest QR orders and staff-entered orders both use this, so totals cannot be spoofed.
function priceCart(array $r,$lines):array {
 if(!is_array($lines)||count($lines)<1||count($lines)>30)fail('Cart must have 1–30 items');
 $prepared=[];$total=0;
 foreach($lines as $l){
  if(!is_array($l))fail('Invalid cart');$itemId=(int)($l['item_id']??0);$qty=(int)($l['quantity']??0);
  if($qty<1||$qty>20)fail('Quantity must be 1–20');
  $m=one('SELECT * FROM menu_items WHERE id=? AND restaurant_id=? AND available=1 AND deleted_at IS NULL',[$itemId,$r['id']]);if(!$m)fail('An item is no longer available. Please review cart.');
  $opts=json_decode($m['options_json']??'[]',true)?:[];$addons=json_decode($m['addons_json']??'[]',true)?:[];
  $variant=val($l['variant']??'',80);$unit=(float)$m['base_price'];
  if($opts){$found=false;foreach($opts as $o){if($o['name']===$variant){$unit=(float)$o['price'];$found=true;break;}}if(!$found)fail('Select a valid size for '.$m['name']);}
  else {$variant='';}
  $selected=$l['addons']??[];if(!is_array($selected)||count($selected)>10)fail('Invalid extras');$checked=[];
  foreach(array_unique($selected) as $extra){$match=null;foreach($addons as $ad)if($ad['name']===$extra){$match=$ad;break;}if(!$match)fail('Invalid extra for '.$m['name']);$unit+=(float)$match['price'];$checked[]=$match;}
  $line=round($unit*$qty,2);$total+=$line;
  $prepared[]=['item_id'=>$itemId,'name'=>$m['name'],'variant'=>$variant,'addons'=>$checked,'quantity'=>$qty,'unit'=>round($unit,2),'line'=>$line];
 }
 if($total<=0||$total>100000)fail('Invalid order amount');
 return [$prepared,round($total,2)];
}
// The restaurant's open bill for a table. The row lock stops a bill closing while an order is being added to it.
function openTableSession(int $rid,int $table):int {
 for($try=0;$try<2;$try++){
  execq('INSERT INTO table_sessions(restaurant_id,table_no) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',[$rid,$table]);
  $id=(int)db()->lastInsertId();
  if(one('SELECT id FROM table_sessions WHERE id=? AND status="open" FOR UPDATE',[$id]))return $id;
 }
 throw new RuntimeException('Table bill changed while placing the order. Please retry.');
}
// Saves an order, its lines and the next daily token in one transaction. Callers handle duplicate requests.
function insertOrder(array $r,int $table,array $prepared,float $total,array $meta):array {
 $track=bin2hex(random_bytes(32));$day=date('Y-m-d');
 db()->beginTransaction();
 try{
  $sessionId=$table>0?openTableSession((int)$r['id'],$table):null;
  // Daily token: 1, 2, 3… per restaurant, restarting each day. The counter row lock keeps numbers unique under load.
  execq('INSERT INTO token_counters(restaurant_id,day,last_no) VALUES(?,?,LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_no=LAST_INSERT_ID(last_no+1)',[$r['id'],$day]);
  $tokenNo=(int)one('SELECT LAST_INSERT_ID() AS n')['n'];
  execq('INSERT INTO orders(restaurant_id,table_no,table_session_id,source,fulfilment,token_no,token_day,total,note,customer_name,customer_phone,delivery_address,client_request_id,tracking_key,ip_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[$r['id'],$table,$sessionId,$meta['source'],$meta['fulfilment'],$tokenNo,$day,round($total,2),$meta['note'],$meta['customer_name'],$meta['customer_phone'],$meta['delivery_address'],$meta['client_request_id'],$track,$meta['ip_hash']]);
  $oid=(int)db()->lastInsertId();
  foreach($prepared as $p)execq('INSERT INTO order_items(order_id,item_id,dish_name,variant_name,addons_json,quantity,unit_price,line_total) VALUES(?,?,?,?,?,?,?,?)',[$oid,$p['item_id'],$p['name'],$p['variant'],json_encode($p['addons'],JSON_UNESCAPED_UNICODE),$p['quantity'],$p['unit'],$p['line']]);
  db()->commit();
 }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
 return ['id'=>$oid,'tracking_key'=>$track,'table_no'=>$table,'token_no'=>$tokenNo,'token_day'=>$day,'status'=>'new','total'=>round($total,2)];
}
try {
 $route=trim((string)($_GET['route']??'bootstrap'),'/');
 if($route==='bootstrap')respond(['actor'=>actorInfo(),'csrf'=>$_SESSION['csrf'],'app_url'=>$c['app_url']]);
 if($route==='auth/login') {
  mutation();$b=body();$email=strtolower(val($b['email']??'',190));$password=(string)($b['password']??'');
  if(count(rows('SELECT id FROM auth_attempts WHERE ip_hash=? AND attempted_at>DATE_SUB(NOW(),INTERVAL 15 MINUTE)',[iphash()]))>=8)fail('Too many attempts. Try again in 15 minutes.',429);
  $field=!str_contains($email,'@')&&adminAccountsReady()?'username':'email';
  $u=one('SELECT * FROM users WHERE '.$field.'=? AND active=1',[$email]);
  if(!$u||!password_verify($password,$u['password_hash'])){
   execq('INSERT INTO auth_attempts(ip_hash) VALUES(?)',[iphash()]);if(random_int(1,50)===1)execq('DELETE FROM auth_attempts WHERE attempted_at<DATE_SUB(NOW(),INTERVAL 1 DAY)');fail('Incorrect username, email or password',401);
  }
  // Owners/staff need at least one restaurant that is not stopped or deleted.
  if(in_array($u['role'],['owner','staff'],true)&&!outlets($u))fail('Account suspended. Contact support.',403);
  session_regenerate_id(true);unset($_SESSION['rid']);$_SESSION['uid']=(int)$u['id'];$_SESSION['csrf']=bin2hex(random_bytes(24));
  $_SESSION['auth_version']=(int)($u['auth_version']??0);
  respond(['actor'=>actorInfo(),'csrf'=>$_SESSION['csrf']]);
 }
 if($route==='auth/logout'){mutation();$_SESSION=[];session_regenerate_id(true);$_SESSION['csrf']=bin2hex(random_bytes(24));respond(['ok'=>true,'csrf'=>$_SESSION['csrf']]);}
 if($route==='public/restaurant'){
  $slug=val($_GET['slug']??'',90);$r=one('SELECT id,slug,name,tagline,welcome_message,logo_url,cover_url,primary_color,accent_color,theme_mode,menu_layout,table_count,qr_mode,ordering_enabled,customer_name_mode,customer_phone_mode,status,subscription_ends,opening_hours,phone,address,whatsapp_number,contact_email,contact_options_enabled FROM restaurants WHERE slug=? AND deleted_at IS NULL',[$slug]);
  if(!$r)fail('Restaurant not found',404);
  $categories=rows('SELECT id,name FROM categories WHERE restaurant_id=? ORDER BY sort_order,id',[$r['id']]);
  $items=rows('SELECT id,category_id,name,description,food_type,base_price,options_json,addons_json,image_url,image_credit,image_license,image_source_url,available,featured FROM menu_items m WHERE restaurant_id=? AND deleted_at IS NULL ORDER BY (SELECT c.sort_order FROM categories c WHERE c.id=m.category_id),m.sort_order,m.name',[$r['id']]);
  foreach($items as &$item){$item['options']=json_decode($item['options_json']??'[]',true)?:[];$item['addons']=json_decode($item['addons_json']??'[]',true)?:[];unset($item['options_json'],$item['addons_json']);}
  $r['order_today']=date('Y-m-d');$r['can_order']=statusActive($r);unset($r['subscription_ends'],$r['status']);respond(['restaurant'=>$r,'categories'=>$categories,'items'=>refreshedStarterPhotos($items)]);
 }
 if($route==='public/order'){
  mutation();$b=body();$slug=val($b['slug']??'',90);$r=one('SELECT * FROM restaurants WHERE slug=? AND deleted_at IS NULL',[$slug]);if(!$r)fail('Restaurant unavailable',404);
  if(!statusActive($r))fail('Online ordering is currently paused',403);
  // WhatsApp-order mode (link from the restaurant's WhatsApp): takeaway or delivery, with the customer's own details.
  $channel=val($b['channel']??'',10)==='whatsapp';$fulfil=val($b['fulfilment']??'',10);
  if($channel&&!in_array($fulfil,['takeaway','delivery'],true))fail('Choose takeaway or home delivery');
  $counter=$r['qr_mode']==='counter';
  $table=($counter||$channel)?0:(int)($b['table_no']??0);if(!$counter&&!$channel&&($table<1||$table>(int)$r['table_count']))fail('Please select a valid table number');
  if(!$channel&&$r['qr_mode']==='table'){$expected=(int)($b['qr_table']??0);if($expected!==$table)fail('Table does not match the scanned QR');}
  $token=val($b['client_request_id']??'',80);if(!preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$token))fail('Invalid order request');
  $existing=one('SELECT id,tracking_key,table_no,token_no,token_day,total,status FROM orders WHERE restaurant_id=? AND client_request_id=?',[$r['id'],$token]);
  if($existing)respond(['order'=>$existing,'duplicate'=>true]);
  $recent=one('SELECT COUNT(*) AS n FROM orders WHERE restaurant_id=? AND ip_hash=? AND created_at>DATE_SUB(NOW(),INTERVAL 10 MINUTE)',[$r['id'],iphash()]);
  // Guests on the restaurant's Wi-Fi share one IP, so the limit is per restaurant and generous; it only stops scripted floods.
  if((int)$recent['n']>=30)fail('Too many recent orders. Please ask restaurant staff for help.',429);
  [$prepared,$total]=priceCart($r,$b['items']??[]);
  $nameMode=$r['customer_name_mode'];$phoneMode=$r['customer_phone_mode'];
  $customerName=$nameMode==='off'?'':val($b['customer_name']??'',60);
  if(($nameMode==='required'||$customerName!=='')&&mb_strlen($customerName)<2)fail('Please enter a name of at least 2 characters');
  $customerName=$customerName===''?null:$customerName;
  $phone=$phoneMode==='off'?'':preg_replace('/\D+/','',val($b['customer_phone']??'',20));if(strlen($phone)===12&&str_starts_with($phone,'91'))$phone=substr($phone,2);
  if($phoneMode==='required'&&$phone==='')fail('Please enter your mobile number');
  if($phone!==''&&!preg_match('/^[6-9]\d{9}$/',$phone))fail('Enter a valid 10-digit mobile number, or leave it empty');
  $customerPhone=$phone===''?null:$phone;
  $source='qr';$fulfilmentType=$table>0?'dine_in':'takeaway';$addressStore=null;
  if($channel){
   // WhatsApp orders always carry the customer's name, mobile and (for delivery) a full address.
   $customerName=val($b['customer_name']??'',60);if(mb_strlen($customerName)<2)fail('Enter your name (at least 2 characters)');
   $cphone=preg_replace('/\D+/','',val($b['customer_phone']??'',20));if(strlen($cphone)===12&&str_starts_with($cphone,'91'))$cphone=substr($cphone,2);
   if(!preg_match('/^[6-9]\d{9}$/',$cphone))fail('Enter your 10-digit mobile number');
   $customerPhone=$cphone;
   if($fulfil==='delivery'){$address=val($b['delivery_address']??'',400);if(mb_strlen($address)<10)fail('Enter your full delivery address (at least 10 characters)');$addressStore=$address;}
   // The order type decides takeaway/delivery; the link origin only sets the WhatsApp label.
   $source=val($b['from']??'',10)==='whatsapp'?'whatsapp':'qr';$fulfilmentType=$fulfil;
  }
  $note=val($b['note']??'',500);
  try {
   $order=insertOrder($r,$table,$prepared,$total,['source'=>$source,'fulfilment'=>$fulfilmentType,'delivery_address'=>$addressStore,'note'=>$note,'customer_name'=>$customerName,'customer_phone'=>$customerPhone,'client_request_id'=>$token,'ip_hash'=>iphash()]);
  } catch(PDOException $e){if($e->getCode()==='23000'){$existing=one('SELECT id,tracking_key,table_no,token_no,token_day,total,status FROM orders WHERE restaurant_id=? AND client_request_id=?',[$r['id'],$token]);if($existing)respond(['order'=>$existing,'duplicate'=>true]);}throw $e;}
  respond(['order'=>$order],201);
 }
 if($route==='public/status'){
  $id=(int)($_GET['id']??0);$key=val($_GET['key']??'',64);
  if(!preg_match('/^[a-f0-9]{64}$/D',$key))fail('Invalid tracking link',403);
  $o=one('SELECT id,table_no,token_no,token_day,status,call_count,called_at,total,created_at,updated_at FROM orders WHERE id=? AND tracking_key=?',[$id,$key]);if(!$o)fail('Order not found',404);respond(['order'=>$o]);
 }
 require __DIR__.'/order_tracking.php';
 // All routes below require authentication.
 if(str_starts_with($route,'owner/')){$a=requireRole('owner','staff');$restaurantId=rid($a);require __DIR__.'/owner_tables.php';}
 // Dashboards ping while open, so an idle-but-open screen keeps its sign-in.
 if($route==='owner/ping')respond(['ok'=>true]);
 if($route==='owner/outlets'){
  $home=one('SELECT id,name,monthly_fee FROM restaurants WHERE id=?',[(int)$a['restaurant_id']]);$count=$home?count(billingOutlets((int)$home['id'])):0;
  respond(['actor'=>actorInfo(),'pricing'=>['monthly_fee'=>(float)($home['monthly_fee']??PLAN_MONTHLY),'setup_fee'=>0,'included'=>OUTLETS_INCLUDED,'extra_outlet_fee'=>EXTRA_OUTLET_FEE,'outlet_count'=>$count,'next_outlet_fee'=>$count>=OUTLETS_INCLUDED?EXTRA_OUTLET_FEE:0,'billing_name'=>$home['name']??'your main restaurant']]);
 }
 if($route==='owner/outlets/create'){
  mutation();if($a['role']!=='owner')fail('Only restaurant owners can add outlets',403);
  $b=body();$name=val($b['name']??'',160);$slug=strtolower(trim((string)($b['slug']??'')));
  if(!$name||strlen($slug)>90||!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D',$slug))fail('Enter a restaurant name and a valid menu link (letters, numbers and hyphens)');
  $mode=val($b['qr_mode']??'common',10);if(!in_array($mode,['common','table','counter'],true))fail('Invalid QR mode');
  $tables=(int)num($b['table_count']??20,1,500);
  $source=(int)($b['copy_menu_from']??0);
  if($source&&!in_array($source,outletIds($a),true))fail('You do not have access to that menu',403);
  $home=one('SELECT * FROM restaurants WHERE id=? AND deleted_at IS NULL AND status<>"suspended"',[(int)$a['restaurant_id']]);
  if(!$home)fail('Your main restaurant must be active before adding an outlet',403);$copied=0;
  db()->beginTransaction();
  try{
   execq('INSERT INTO restaurants(slug,name,address,phone,table_count,qr_mode,monthly_fee,setup_fee_paid,status,subscription_ends) VALUES(?,?,?,?,?,?,0,1,?,?)',[$slug,$name,val($b['address']??'',400),val($b['phone']??'',40),$tables,$mode,$home['status'],$home['subscription_ends']]);
   $id=(int)db()->lastInsertId();
   execq('INSERT INTO restaurant_access(user_id,restaurant_id) VALUES(?,?)',[$a['id'],$id]);
   if($source){
    $categories=[];
    foreach(rows('SELECT id,name,sort_order FROM categories WHERE restaurant_id=?',[$source]) as $cat){
     execq('INSERT INTO categories(restaurant_id,name,sort_order) VALUES(?,?,?)',[$id,$cat['name'],$cat['sort_order']]);$categories[(int)$cat['id']]=(int)db()->lastInsertId();
    }
    $fields=['name','description','food_type','base_price','options_json','addons_json','image_url','image_credit','image_license','image_source_url','available','featured','sort_order'];
    foreach(rows('SELECT * FROM menu_items WHERE restaurant_id=? AND deleted_at IS NULL',[$source]) as $item){
     $values=[$id,$categories[(int)$item['category_id']]??null];foreach($fields as $field)$values[]=$item[$field];
     execq('INSERT INTO menu_items(restaurant_id,category_id,'.implode(',',$fields).') VALUES('.placeholders($values).')',$values);$copied++;
    }
   }else{
    foreach(['Starters','Main Course','Breads & Rice','Beverages','Desserts'] as $pos=>$category)execq('INSERT INTO categories(restaurant_id,name,sort_order) VALUES(?,?,?)',[$id,$category,$pos]);
   }
   audit('owner.outlet.create',$id,$slug);db()->commit();
  }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();if($e instanceof PDOException&&$e->getCode()==='23000')fail('That menu link is already taken. Choose another.');throw $e;}
  respond(['ok'=>true,'id'=>$id,'slug'=>$slug,'copied_items'=>$copied,'actor'=>actorInfo()],201);
 }
 if($route==='owner/switch'){
  mutation();$b=body();$id=(int)($b['restaurant_id']??0);if(!in_array($id,outletIds($a),true))fail('You do not have access to this restaurant',403);
  $_SESSION['rid']=$id;respond(['actor'=>actorInfo()]);
 }
 if($route==='owner/overview'){
  $restaurant=restaurantSubscription(one('SELECT * FROM restaurants WHERE id=?',[$restaurantId]));
  $stats=one('SELECT COUNT(*) AS today_orders,COALESCE(SUM(CASE WHEN status NOT IN ("rejected") THEN total ELSE 0 END),0) AS order_value, SUM(CASE WHEN status IN ("new","accepted","preparing","ready") THEN 1 ELSE 0 END) AS live_orders FROM orders WHERE restaurant_id=? AND DATE(created_at)=CURDATE()',[$restaurantId]);
  respond(['restaurant'=>$restaurant,'stats'=>$stats]);
 }
 if(str_starts_with($route,'owner/billing')){
  $selectedOutletId=$restaurantId;$restaurantId=billingRestaurantId($restaurantId);
  if(!in_array($restaurantId,outletIds($a),true))fail('Only a login with access to the main restaurant can manage this shared subscription',403);
 }
 if($route==='owner/billing'){
  $r=one('SELECT id,name,phone,status,subscription_ends,monthly_fee,setup_fee_paid FROM restaurants WHERE id=?',[$restaurantId]);
  $mandate=one('SELECT id,mode,amount,cycles_total,cycles_done,next_debit_date,predebit_debit_on,attempts,status,created_at FROM autopay_mandates WHERE restaurant_id=? ORDER BY id DESC LIMIT 1',[$restaurantId]);
  $payments=rows('SELECT amount,paid_on,method,reference_no,note FROM subscription_payments WHERE restaurant_id=? ORDER BY paid_on DESC,id DESC LIMIT 24',[$restaurantId]);
  respond(['selected_outlet_id'=>$selectedOutletId,'outlet_count'=>count(billingOutlets($restaurantId)),'included_outlets'=>OUTLETS_INCLUDED,'extra_outlet_fee'=>EXTRA_OUTLET_FEE,'restaurant'=>$r,'mandate'=>$mandate,'payments'=>$payments,'quotes'=>['monthly'=>billingQuote($r,'monthly'),'autopay6'=>billingQuote($r,'autopay6')],'autopay_months'=>PLAN_AUTOPAY_MONTHS,'payu_ready'=>payuReady(),'payu_merchant'=>payuMerchantName(),'upi'=>upiConf(),'upi_quotes'=>['monthly'=>upiQuote($r,'monthly'),'upfront6'=>upiQuote($r,'upfront6')],'upi_latest'=>one('SELECT plan,months,amount,utr,status,note,created_at FROM upi_payments WHERE restaurant_id=? AND created_at>DATE_SUB(NOW(),INTERVAL 30 DAY) ORDER BY id DESC LIMIT 1',[$restaurantId]),'slug'=>one('SELECT slug FROM restaurants WHERE id=?',[$restaurantId])['slug'],'can_pay'=>$a['role']==='owner']);
 }
 if($route==='owner/billing/checkout'){
  mutation();if($a['role']!=='owner')fail('Only the restaurant owner can pay the subscription',403);
  $b=body();$plan=val($b['plan']??'',10);if(!in_array($plan,['monthly','autopay6'],true))fail('Choose a plan');
  $phone=preg_replace('/\D+/','',val($b['phone']??'',20));if(strlen($phone)===12&&str_starts_with($phone,'91'))$phone=substr($phone,2);
  if(!preg_match('/^[6-9]\d{9}$/',$phone))fail('Enter a valid 10-digit mobile number for PayU');
  if(!payuReady())fail('Online payment is not set up yet. Contact TableBloom support.',503);
  if($plan==='autopay6'&&one('SELECT id FROM autopay_mandates WHERE restaurant_id=? AND status="active"',[$restaurantId]))fail('6-month autopay is already active for this restaurant');
  $r=one('SELECT * FROM restaurants WHERE id=?',[$restaurantId]);
  audit('subscription.checkout',$restaurantId,$plan);respond(payuCheckout($r,$a,$plan,$phone));
 }
 if($route==='owner/billing/upi'){
  // Owner paid by UPI and sends the UTR; Super Admin checks the bank and approves it.
  mutation();if($a['role']!=='owner')fail('Only the restaurant owner can pay the subscription',403);
  $b=body();$plan=val($b['plan']??'',10);if(!in_array($plan,['monthly','upfront6'],true))fail('Choose a plan');
  $utr=strtoupper(preg_replace('/\s+/','',val($b['utr']??'',60)));if(!preg_match('/^[A-Z0-9]{6,30}$/D',$utr))fail('Enter the UPI reference / UTR number from your payment app (usually 12 digits)');
  if(!upiConf())fail('UPI payment is not set up yet. Contact TableBloom support.',503);
  if(one('SELECT id FROM upi_payments WHERE restaurant_id=? AND status="pending"',[$restaurantId]))fail('Your last UPI payment is still waiting for approval');
  $q=upiQuote(one('SELECT * FROM restaurants WHERE id=?',[$restaurantId]),$plan);
  try{execq('INSERT INTO upi_payments(restaurant_id,plan,months,amount,setup_fee,monthly_fee,utr,submitted_by) VALUES(?,?,?,?,?,?,?,?)',[$restaurantId,$plan,$q['months'],$q['total'],$q['setup_fee'],$q['monthly'],$utr,$a['id']]);}
  catch(PDOException $e){if($e->getCode()==='23000')fail('This UTR number was already submitted');throw $e;}
  audit('subscription.upi.submit',$restaurantId,$utr.' '.$q['total']);respond(['ok'=>true]);
 }
 if($route==='owner/billing/stop-autopay'){
  mutation();if($a['role']!=='owner')fail('Only the restaurant owner can change autopay',403);
  if(!execq('UPDATE autopay_mandates SET status="cancelled" WHERE restaurant_id=? AND status="active"',[$restaurantId]))fail('No active autopay');
  audit('subscription.autopay.stop',$restaurantId);respond(['ok'=>true]);
 }
 if($route==='owner/menu'){
  $cats=rows('SELECT * FROM categories WHERE restaurant_id=? ORDER BY sort_order,id',[$restaurantId]);
  $items=rows('SELECT * FROM menu_items m WHERE restaurant_id=? AND deleted_at IS NULL ORDER BY (SELECT c.sort_order FROM categories c WHERE c.id=m.category_id),m.sort_order,m.id',[$restaurantId]);
  foreach($items as &$it){$it['options']=json_decode($it['options_json']??'[]',true)?:[];$it['addons']=json_decode($it['addons_json']??'[]',true)?:[];unset($it['options_json'],$it['addons_json']);}
  respond(['categories'=>$cats,'items'=>refreshedStarterPhotos($items)]);
 }
 if($route==='owner/category'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$b=body();$name=val($b['name']??'',100);if(!$name)fail('Category name required');
  execq('INSERT IGNORE INTO categories(restaurant_id,name,sort_order) SELECT ?,?,COALESCE(MAX(sort_order),-1)+1 FROM categories WHERE restaurant_id=?',[$restaurantId,$name,$restaurantId]);audit('category.save',$restaurantId,$name);respond(['ok'=>true]);
 }
 if($route==='owner/category/rename'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$b=body();$id=(int)($b['id']??0);$name=val($b['name']??'',100);if(!$name)fail('Category name required');
  try{if(!one('SELECT id FROM categories WHERE id=? AND restaurant_id=?',[$id,$restaurantId]))fail('Category not found',404);execq('UPDATE categories SET name=? WHERE id=? AND restaurant_id=?',[$name,$id,$restaurantId]);}
  catch(PDOException $e){if($e->getCode()==='23000')fail('A category with this name already exists');throw $e;}
  audit('category.rename',$restaurantId,$name);respond(['ok'=>true]);
 }
 if($route==='owner/category/delete'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$id=(int)(body()['id']??0);
  $n=(int)one('SELECT COUNT(*) AS n FROM menu_items WHERE category_id=? AND restaurant_id=? AND deleted_at IS NULL',[$id,$restaurantId])['n'];
  if($n)fail("Move or remove the $n dish".($n>1?'es':'')." in this category first");
  execq('DELETE FROM categories WHERE id=? AND restaurant_id=?',[$id,$restaurantId]);audit('category.delete',$restaurantId,(string)$id);respond(['ok'=>true]);
 }
 if($route==='owner/category/move'){
  // Moves a category one place up or down; the order is what customers see.
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$b=body();$id=(int)($b['id']??0);$dir=($b['dir']??'')==='up'?-1:1;
  $ids=array_map(fn($c)=>(int)$c['id'],rows('SELECT id FROM categories WHERE restaurant_id=? ORDER BY sort_order,id',[$restaurantId]));
  $i=array_search($id,$ids,true);if($i===false)fail('Category not found',404);$j=$i+$dir;
  if($j>=0&&$j<count($ids)){[$ids[$i],$ids[$j]]=[$ids[$j],$ids[$i]];foreach($ids as $pos=>$cid)execq('UPDATE categories SET sort_order=? WHERE id=?',[$pos,$cid]);}
  respond(['ok'=>true]);
 }
 if($route==='owner/menu/save'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$b=body();$id=(int)($b['id']??0);$name=val($b['name']??'',160);if(!$name)fail('Dish name required');
  $cat=(int)($b['category_id']??0);if($cat&&!one('SELECT id FROM categories WHERE restaurant_id=? AND id=?',[$restaurantId,$cat]))fail('Invalid category');
  $options=jsonOptions($b['options']??[]);$addons=jsonOptions($b['addons']??[]);$base=num($b['base_price']??0,0,50000);if($options==='[]'&&$base<=0)fail('Price must be greater than zero');
  $type=val($b['food_type']??'unspecified',20);if(!in_array($type,['veg','nonveg','egg','unspecified'],true))fail('Invalid food type');
  $img=val($b['image_url']??'',801);if(!dishImagePath($img)&&!bundledMenuPhoto($img))fail('Use an uploaded photo or a valid public HTTPS image URL (maximum 800 characters)');
  $data=[$cat?:null,$name,val($b['description']??'',500),$type,$base,$options,$addons,$img?:null,val($b['image_credit']??'',500)?:null,val($b['image_license']??'',100)?:null,val($b['image_source_url']??'',800)?:null,(int)!empty($b['available'])];
  if($id){if(!one('SELECT id FROM menu_items WHERE restaurant_id=? AND id=? AND deleted_at IS NULL',[$restaurantId,$id]))fail('Item not found',404);
   execq('UPDATE menu_items SET category_id=?,name=?,description=?,food_type=?,base_price=?,options_json=?,addons_json=?,image_url=?,image_credit=?,image_license=?,image_source_url=?,available=? WHERE id=? AND restaurant_id=?',[...$data,$id,$restaurantId]);
  }else{execq('INSERT INTO menu_items(restaurant_id,category_id,name,description,food_type,base_price,options_json,addons_json,image_url,image_credit,image_license,image_source_url,available) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[$restaurantId,...$data]);$id=(int)db()->lastInsertId();}
  if(array_key_exists('featured',$b))execq('UPDATE menu_items SET featured=? WHERE id=? AND restaurant_id=?',[(int)!empty($b['featured']),$id,$restaurantId]);
  audit('menu.save',$restaurantId,(string)$id);respond(['ok'=>true,'id'=>$id]);
 }
 if($route==='owner/menu/delete'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$id=(int)(body()['id']??0);
  execq('UPDATE menu_items SET deleted_at=NOW() WHERE id=? AND restaurant_id=?',[$id,$restaurantId]);audit('menu.delete',$restaurantId,(string)$id);respond(['ok'=>true]);
 }
 if($route==='owner/menu/toggle'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$id=(int)(body()['id']??0);
  execq('UPDATE menu_items SET available=1-available WHERE id=? AND restaurant_id=? AND deleted_at IS NULL',[$id,$restaurantId]);respond(['ok'=>true]);
 }
 if($route==='owner/orders'){
  $range=val($_GET['range']??'live',10);$scope=($_GET['scope']??'')==='all'?outletIds($a):[$restaurantId];
  $where='o.restaurant_id IN ('.placeholders($scope).')';$p=$scope;
  if($range==='live'){$where.=' AND o.status IN ("new","accepted","preparing","ready")';}
  elseif($range==='today'){$where.=' AND o.created_at>=CURDATE()';}
  elseif($range==='past'){$where.=' AND o.created_at>=DATE_SUB(NOW(), INTERVAL 60 DAY)';}
  else fail('Invalid order range');
  // Online orders: those placed through the WhatsApp order link (or entered by staff as WhatsApp orders).
  if(($_GET['channel']??'')==='online')$where.=' AND o.source="whatsapp"';
  $out=rows("SELECT o.id,o.restaurant_id,r.name AS restaurant_name,o.table_no,o.table_session_id,ts.status AS session_status,o.token_no,o.source,o.status,o.call_count,o.called_at,o.total,o.note,o.customer_name,o.customer_phone,o.delivery_address,o.fulfilment,o.token_day,r.slug AS restaurant_slug,o.created_at,o.updated_at FROM orders o JOIN restaurants r ON r.id=o.restaurant_id LEFT JOIN table_sessions ts ON ts.id=o.table_session_id WHERE $where ORDER BY o.created_at DESC,o.id DESC LIMIT 250",$p);
  foreach($out as &$o)$o=orderRow($o);respond(['orders'=>$out]);
 }
 if($route==='owner/order/status'){
  mutation();$b=body();$id=(int)($b['id']??0);$target=val($b['status']??'',20);
  $allowed=['new'=>['accepted','rejected'],'accepted'=>['preparing','served','rejected'],'preparing'=>['ready','served'],'ready'=>['served'],'served'=>[],'rejected'=>[]];
  $order=outletOrder($a,$id);if(!$order)fail('Order not found',404);
  if(!in_array($target,$allowed[$order['status']]??[],true))fail('Invalid status change');
  $n=execq('UPDATE orders SET status=? WHERE id=? AND restaurant_id=? AND status=?',[$target,$id,$order['restaurant_id'],$order['status']]);if(!$n)fail('Order changed elsewhere. Refresh and retry.',409);
  audit('order.status',(int)$order['restaurant_id'],"$id -> $target");respond(['ok'=>true]);
 }
 if($route==='owner/order/call'){
  // "Call token": marks the order ready and makes the customer's phone ring. Calling again rings again.
  mutation();$b=body();$id=(int)($b['id']??0);$order=outletOrder($a,$id);if(!$order)fail('Order not found',404);
  if(!in_array($order['status'],['accepted','preparing','ready'],true))fail('Accept the order before calling its token');
  if(!execq('UPDATE orders SET status="ready",call_count=LEAST(call_count+1,250),called_at=NOW() WHERE id=? AND status IN ("accepted","preparing","ready")',[$id]))fail('Order changed elsewhere. Refresh and retry.',409);
  audit('order.call',(int)$order['restaurant_id'],(string)$id);respond(['ok'=>true]);
 }
 if($route==='owner/orders/delete-old'){
  // Permanently removes finished orders (served/rejected) older than N days. Live orders and open table bills are never touched.
  mutation();if($a['role']==='staff')fail('Owner permission required',403);
  $days=(int)(body()['days']??-1);if($days<0||$days>3650)fail('Enter days between 0 and 3650');
  $n=execq('DELETE o FROM orders o LEFT JOIN table_sessions s ON s.id=o.table_session_id WHERE o.restaurant_id=? AND o.status IN ("served","rejected") AND o.created_at<DATE_SUB(NOW(), INTERVAL ? DAY) AND (s.id IS NULL OR s.status="closed")',[$restaurantId,$days]);
  $kept=(int)one('SELECT COUNT(*) AS n FROM orders WHERE restaurant_id=?',[$restaurantId])['n'];audit('orders.delete_old',$restaurantId,"older than $days days: $n");respond(['ok'=>true,'deleted'=>$n,'kept'=>$kept]);
 }
 if($route==='owner/analytics'){
  $month=val($_GET['month']??date('Y-m'),7);if(!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D',$month))fail('Invalid month');
  $from=$month.'-01';$until=date('Y-m-d',strtotime($from.' +1 month'));
  $summary=one('SELECT COUNT(*) AS orders, SUM(status="served") AS served, SUM(status="rejected") AS rejected, COALESCE(SUM(CASE WHEN status="served" THEN total ELSE 0 END),0) AS served_order_value, COALESCE(SUM(CASE WHEN status<>"rejected" THEN total ELSE 0 END),0) AS nonrejected_value FROM orders WHERE restaurant_id=? AND created_at>=? AND created_at<?',[$restaurantId,$from,$until]);
  $days=rows('SELECT DATE(created_at) AS day,COUNT(*) AS orders,COALESCE(SUM(CASE WHEN status="served" THEN total ELSE 0 END),0) AS value FROM orders WHERE restaurant_id=? AND created_at>=? AND created_at<? GROUP BY DATE(created_at) ORDER BY day',[$restaurantId,$from,$until]);
  $top=rows('SELECT oi.dish_name,SUM(oi.quantity) AS qty FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.restaurant_id=? AND o.created_at>=? AND o.created_at<? AND o.status<>"rejected" GROUP BY oi.dish_name ORDER BY qty DESC LIMIT 8',[$restaurantId,$from,$until]);
  $peak=rows('SELECT HOUR(created_at) AS hour,COUNT(*) AS orders FROM orders WHERE restaurant_id=? AND created_at>=? AND created_at<? GROUP BY HOUR(created_at) ORDER BY orders DESC LIMIT 5',[$restaurantId,$from,$until]);
  respond(['summary'=>$summary,'days'=>$days,'top'=>$top,'peak'=>$peak]);
 }
 if($route==='owner/password'){
  mutation();$b=body();$old=(string)($b['current_password']??'');$new=(string)($b['new_password']??'');
  if(strlen($new)<12)fail('Use a new password of at least 12 characters');
  $u=one('SELECT password_hash FROM users WHERE id=?',[$a['id']]);
  if(!$u||!password_verify($old,$u['password_hash']))fail('Current password is incorrect',403);
  execq('UPDATE users SET password_hash=? WHERE id=?',[password_hash($new,PASSWORD_DEFAULT),$a['id']]);audit('account.password.change',$restaurantId);respond(['ok'=>true]);
 }
 if($route==='owner/settings')respond(['restaurant'=>restaurantSubscription(one('SELECT * FROM restaurants WHERE id=?',[$restaurantId]))]);
 if($route==='owner/settings/save'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);$b=body();$r=one('SELECT * FROM restaurants WHERE id=?',[$restaurantId]);
  $name=val($b['name']??$r['name'],160);if($name==='')fail('Restaurant name required');
  $tables=(int)($b['table_count']??20);if($tables<1||$tables>500)fail('Table count must be 1–500');
  $mode=val($b['qr_mode']??'common',10);if(!in_array($mode,['common','table','counter'],true))fail('Invalid QR mode');
  $theme=val($b['theme_mode']??'light',10);if(!in_array($theme,['light','dark'],true))fail('Invalid theme');
  $layout=val($b['menu_layout']??'list',10);if(!in_array($layout,['list','grid'],true))fail('Invalid layout');
  $nameMode=val($b['customer_name_mode']??$r['customer_name_mode'],10);$phoneMode=val($b['customer_phone_mode']??$r['customer_phone_mode'],10);
  if(!in_array($nameMode,['off','optional','required'],true)||!in_array($phoneMode,['off','optional','required'],true))fail('Invalid customer detail setting');
  $whatsapp=preg_replace('/\D+/','',val($b['whatsapp_number']??$r['whatsapp_number'],30));
  if(strlen($whatsapp)===10)$whatsapp='91'.$whatsapp;
  $contactEnabled=(int)!empty($b['contact_options_enabled']);
  if(($whatsapp!==''&&!preg_match('/^[1-9][0-9]{7,14}$/D',$whatsapp))||($contactEnabled&&!$whatsapp))fail('Enter a valid WhatsApp number with country code');
  $contactEmail=val($b['contact_email']??$r['contact_email'],190);if($contactEmail!==''&&!filter_var($contactEmail,FILTER_VALIDATE_EMAIL))fail('Enter a valid contact email');
  $gstin=strtoupper(val($b['gstin']??$r['gstin']??'',15));if($gstin!==''&&!preg_match('/^[0-9A-Z]{15}$/D',$gstin))fail('GSTIN must be exactly 15 letters and numbers');
  $taxPercent=num($b['tax_percent']??$r['tax_percent']??0,0,28);
  $logo=val($b['logo_url']??'',500);$cover=val($b['cover_url']??'',500);if(!imagePath($logo)||!imagePath($cover))fail('Invalid image URL');
  execq('UPDATE restaurants SET name=?,tagline=?,welcome_message=?,logo_url=?,cover_url=?,primary_color=?,accent_color=?,theme_mode=?,menu_layout=?,phone=?,address=?,opening_hours=?,table_count=?,qr_mode=?,ordering_enabled=?,customer_name_mode=?,customer_phone_mode=?,whatsapp_number=?,contact_email=?,contact_options_enabled=?,gstin=?,tax_percent=? WHERE id=?',[
   $name,val($b['tagline']??'',250),val($b['welcome_message']??'',500),$logo?:null,$cover?:null,
   hexcolor($b['primary_color']??'','#186953'),hexcolor($b['accent_color']??'','#E4B866'),$theme,$layout,val($b['phone']??'',40),val($b['address']??'',400),val($b['opening_hours']??'',180),$tables,$mode,(int)!empty($b['ordering_enabled']),$nameMode,$phoneMode,$whatsapp?:null,$contactEmail?:null,$contactEnabled,$gstin?:null,$taxPercent,$restaurantId]);
  audit('settings.save',$restaurantId);respond(['ok'=>true]);
 }
 if($route==='owner/upload'){
  mutation();if($a['role']==='staff')fail('Owner permission required',403);
  if(!isset($_FILES['file'])||$_FILES['file']['error']!==UPLOAD_ERR_OK)fail('Upload failed');$f=$_FILES['file'];
  if($f['size']>2500000)fail('Image maximum size is 2.5 MB');
  $kind=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);$extensions=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'];
  if(!isset($extensions[$kind])||!getimagesize($f['tmp_name']))fail('Only valid JPG, PNG and WebP images allowed');
  $path='/uploads/'.bin2hex(random_bytes(16)).'.'.$extensions[$kind];
  if(!move_uploaded_file($f['tmp_name'],dirname(__DIR__).$path))fail('Could not save image',500);
  respond(['url'=>$path]);
 }
 if($route==='owner/photos/suggest'){
  requireRole('owner','staff');$term=val($_GET['dish']??'',80);if(strlen($term)<3)respond(['photos'=>[]]);
  if(!function_exists('curl_init'))respond(['photos'=>[],'message'=>'PHP cURL is unavailable. Use your own upload.']);
  $query=http_build_query(['action'=>'query','generator'=>'search','gsrsearch'=>$term.' food','gsrnamespace'=>6,'gsrlimit'=>12,'prop'=>'imageinfo','iiprop'=>'url|extmetadata','iiurlwidth'=>480,'format'=>'json','formatversion'=>2]);
  $ch=curl_init('https://commons.wikimedia.org/w/api.php?'.$query);
  curl_setopt_array($ch,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>6,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_USERAGENT=>'RestaurantQRCodeSaaS/1.0 (photo suggestion; attribution preserved)']);
  $raw=curl_exec($ch);curl_close($ch);if(!$raw)respond(['photos'=>[],'message'=>'Photo suggestions temporarily unavailable. Upload an image instead.']);
  $payload=json_decode($raw,true);$photos=[];
  foreach(($payload['query']['pages']??[]) as $page){$info=$page['imageinfo'][0]??[];$meta=$info['extmetadata']??[];$lic=strip_tags($meta['LicenseShortName']['value']??'');
   if(!preg_match('/^(CC0|CC BY(?:-SA)?(?:\s|$)|CC-BY(?:-SA)?(?:\s|$)|Public domain|PD-)/i',$lic))continue;
   $url=$info['thumburl']??'';$source=$info['descriptionurl']??'';
   if(!str_starts_with($url,'https://upload.wikimedia.org/')||!str_starts_with($source,'https://commons.wikimedia.org/'))continue;
   $artist=strip_tags($meta['Artist']['value']??'Wikimedia Commons contributor');$artist=html_entity_decode($artist,ENT_QUOTES,'UTF-8');
   $photos[]=['image_url'=>$url,'credit'=>mb_substr($artist,0,300),'license'=>$lic,'source_url'=>$source,'title'=>$page['title']??''];
  }
  respond(['photos'=>array_slice($photos,0,6),'message'=>count($photos)?'Check photo relevance before selecting.':'No suitable licensed photos found; use your own upload.']);
 }
 if(str_starts_with($route,'admin/'))$admin=requireRole('super');
 if(str_starts_with($route,'agent/'))$agent=requireRole('admin');
 require __DIR__.'/admin_routes.php';
 if($route==='admin/pricing')respond(['default_monthly_fee'=>planPrice('monthly'),'default_autopay_fee'=>planPrice('autopay6')]);
 if($route==='admin/pricing/save'){
  mutation();$b=body();$fee=num($b['default_monthly_fee']??null,0,100000);$autopay=num($b['default_autopay_fee']??planPrice('autopay6'),0,100000);
  execq("INSERT INTO platform_settings(k,v) VALUES('default_monthly_fee',?),('default_autopay_fee',?) ON DUPLICATE KEY UPDATE v=VALUES(v)",[$fee,$autopay]);
  audit('pricing.update',null,json_encode(['monthly'=>$fee,'autopay'=>$autopay]));respond(['ok'=>true,'default_monthly_fee'=>$fee,'default_autopay_fee'=>$autopay]);
 }
 if($route==='admin/overview'){
  $stats=one('SELECT COUNT(*) AS restaurants,SUM(status="active" AND subscription_ends>=CURDATE()) AS active,SUM(subscription_ends<CURDATE()) AS expired,COALESCE(SUM(CASE WHEN status="active" AND subscription_ends>=CURDATE() THEN monthly_fee ELSE 0 END),0) AS mrr FROM restaurants WHERE deleted_at IS NULL');
  $orders=one('SELECT COUNT(*) AS all_orders,SUM(created_at>=DATE_FORMAT(NOW(),"%Y-%m-01")) AS this_month FROM orders');
  $stats['active']=0;$stats['expired']=0;$stats['mrr']=0;
  foreach(rows('SELECT * FROM restaurants WHERE deleted_at IS NULL') as $account){
   if(billingRestaurantId((int)$account['id'])!==(int)$account['id'])continue;
   if($account['subscription_ends']<date('Y-m-d'))$stats['expired']++;
   elseif($account['status']==='active'){$stats['active']++;$stats['mrr']+=(float)$account['monthly_fee']+extraOutlets((int)$account['id'])*EXTRA_OUTLET_FEE;}
  }
  $collected=one('SELECT COALESCE(SUM(amount),0) AS amount FROM subscription_payments WHERE paid_on>=DATE_FORMAT(CURDATE(),"%Y-%m-01")');
  $growth=rows('SELECT DATE_FORMAT(created_at,"%Y-%m") AS month,COUNT(*) AS restaurants FROM restaurants WHERE created_at>=DATE_SUB(NOW(),INTERVAL 12 MONTH) GROUP BY DATE_FORMAT(created_at,"%Y-%m") ORDER BY month');
  respond(['stats'=>$stats,'orders'=>$orders,'collected'=>$collected,'growth'=>$growth,'upi_pending'=>(int)one('SELECT COUNT(*) AS n FROM upi_payments WHERE status="pending"')['n']]);
 }
 if($route==='admin/restaurants'){
  $list=rows('SELECT r.*, (SELECT COUNT(*) FROM orders o WHERE o.restaurant_id=r.id AND o.created_at>=DATE_FORMAT(NOW(),"%Y-%m-01")) AS month_orders,(SELECT COUNT(*) FROM menu_items m WHERE m.restaurant_id=r.id AND m.deleted_at IS NULL) AS menu_count,(SELECT email FROM users u WHERE u.restaurant_id=r.id AND u.role="owner" ORDER BY id LIMIT 1) AS owner_email,(SELECT CONCAT(m.status," ",m.cycles_done,"/",m.cycles_total) FROM autopay_mandates m WHERE m.restaurant_id=r.id ORDER BY m.id DESC LIMIT 1) AS autopay,(SELECT GROUP_CONCAT(CONCAT(u.id,":",u.email) ORDER BY u.email SEPARATOR ",") FROM restaurant_access ra JOIN users u ON u.id=ra.user_id WHERE ra.restaurant_id=r.id AND u.role="owner" AND NOT (u.restaurant_id<=>r.id)) AS linked_owners,(SELECT COUNT(*) FROM restaurant_access ra WHERE ra.user_id=(SELECT u.id FROM users u WHERE u.restaurant_id=r.id AND u.role="owner" ORDER BY u.id LIMIT 1)) AS owner_outlets FROM restaurants r ORDER BY r.created_at DESC LIMIT 1000');foreach($list as &$restaurant){if(!$restaurant['owner_email'])$restaurant['owner_email']=restaurantOwner((int)$restaurant['id'])['email']??null;$restaurant=restaurantSubscription($restaurant);$restaurant['owner_outlets']=$restaurant['billing_shared']?0:count(billingOutlets((int)$restaurant['id']));}unset($restaurant);respond(['restaurants'=>$list,'extra_outlet_fee'=>EXTRA_OUTLET_FEE,'included_outlets'=>OUTLETS_INCLUDED]);
 }
 if($route==='admin/restaurants/create'||$route==='agent/restaurants/create'){
  mutation();$b=body();$name=val($b['name']??'',160);$slug=strtolower(val($b['slug']??'',90));$email=strtolower(val($b['email']??'',190));$password=(string)($b['password']??'');
  $creator=$route==='agent/restaurants/create'?$agent:$admin;$limited=$creator['role']==='admin';
  if($limited&&array_diff(array_keys($b),['name','slug','owner_name','email','password','table_count','qr_mode','menu_template']))fail('Admin accounts can add restaurant details only. Plan settings are controlled by the Super Admin.',403);
  if(!$name||!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D',$slug))fail('Name and valid URL slug required');
  if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<12||strlen($password)>72||str_contains($password,"\0"))fail('Valid email and password of 12–72 characters required');
  $tables=(int)($b['table_count']??20);if($tables<1||$tables>500)fail('1–500 tables allowed');
  $mode=val($b['qr_mode']??'common',10);if(!in_array($mode,['common','table','counter'],true))fail('Invalid QR mode');
  $fee=$limited?planPrice('monthly'):num($b['monthly_fee']??planPrice('monthly'),0,100000);
  $template=val($b['menu_template']??'none',40);
  if(!in_array($template,['none','kaku-v1'],true))fail('Choose a valid starting menu');
  db()->beginTransaction();
  try {
   execq('INSERT INTO restaurants(slug,name,table_count,monthly_fee,qr_mode,subscription_ends) VALUES(?,?,?,?,?,DATE_ADD(CURDATE(),INTERVAL 7 DAY))',[$slug,$name,$tables,$fee,$mode]);$id=(int)db()->lastInsertId();
   execq('INSERT INTO users(restaurant_id,role,full_name,email,password_hash) VALUES(?,?,?,?,?)',[$id,'owner',val($b['owner_name']??$name,120),$email,password_hash($password,PASSWORD_DEFAULT)]);
   execq('INSERT INTO restaurant_access(user_id,restaurant_id) VALUES(?,?)',[(int)db()->lastInsertId(),$id]);
   if($template==='kaku-v1'){
    $menu=seedStarterMenu(db(),$id);
    execq('UPDATE restaurants SET phone=?,whatsapp_number=?,contact_email=?,address=?,contact_options_enabled=1 WHERE id=?',['+91 90535 73091','919053573091','kakupizza17@gmail.com','U6/01, U Block, DLF Phase III, Gurugram, Haryana 122002',$id]);
   }else{
    $categories=['Starters','Main Course','Breads & Rice','Beverages','Desserts'];
    foreach($categories as $pos=>$category)execq('INSERT INTO categories(restaurant_id,name,sort_order) VALUES(?,?,?)',[$id,$category,$pos]);
    $menu=['template'=>'none','items'=>0,'categories'=>count($categories)];
   }
   if(adminAccountsReady())execq('INSERT INTO restaurant_onboardings(restaurant_id,admin_user_id,restaurant_name,restaurant_slug) VALUES(?,?,?,?)',[$id,$creator['id'],$name,$slug]);
   audit('restaurant.create',$id,$slug);db()->commit();
  }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();if($e instanceof PDOException&&$e->getCode()==='23000')fail('That URL slug or owner email is already in use. Choose another.');throw $e;}
  respond(['id'=>$id,'slug'=>$slug,'ok'=>true,'starter_menu'=>$menu]);
 }
 if($route==='admin/restaurants/update'){
  mutation();$b=body();$id=(int)($b['id']??0);if(!one('SELECT id FROM restaurants WHERE id=?',[$id]))fail('Not found',404);
  $status=val($b['status']??'',15);if(!in_array($status,['trial','active','suspended'],true))fail('Invalid status');
  if(billingRestaurantId($id)!==$id){execq('UPDATE restaurants SET status=? WHERE id=?',[$status,$id]);audit('outlet.status.update',$id,$status);respond(['ok'=>true]);}
  $date=val($b['subscription_ends']??'',10);if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4)))fail('Invalid date');
  execq('UPDATE restaurants SET status=?,subscription_ends=?,monthly_fee=?,setup_fee_paid=? WHERE id=?',[$status,$date,num($b['monthly_fee']??599,0,100000),empty($b['setup_fee_paid'])?0:1,$id]);audit('subscription.update',$id,$status.' to '.$date);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/link'){
  // Gives an existing owner login access to this restaurant too (multi-outlet owner).
  mutation();$b=body();$id=(int)($b['restaurant_id']??0);$email=strtolower(val($b['email']??'',190));
  if(!one('SELECT id FROM restaurants WHERE id=?',[$id]))fail('Not found',404);
  $u=one('SELECT id FROM users WHERE email=? AND role="owner"',[$email]);if(!$u)fail('No restaurant owner login uses that email');
  execq('INSERT IGNORE INTO restaurant_access(user_id,restaurant_id) VALUES(?,?)',[$u['id'],$id]);audit('owner.outlet.link',$id,$email);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/unlink'){
  mutation();$b=body();$id=(int)($b['restaurant_id']??0);$uid=(int)($b['user_id']??0);
  if(one('SELECT id FROM users WHERE id=? AND restaurant_id=?',[$uid,$id]))fail('This is the owner\'s own restaurant and cannot be unlinked');
  if(one('SELECT id FROM audit_logs WHERE restaurant_id=? AND user_id=? AND action="owner.outlet.create" LIMIT 1',[$id,$uid]))fail('This owner manages the shared subscription and cannot be unlinked from their outlet');
  execq('DELETE FROM restaurant_access WHERE user_id=? AND restaurant_id=?',[$uid,$id]);audit('owner.outlet.unlink',$id,(string)$uid);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/stop'){
  // Stop = suspend: customers cannot order and the owner/staff are locked out at once. Resume reopens it.
  mutation();$b=body();$id=(int)($b['id']??0);$stop=!empty($b['stop']);
  if(!one('SELECT id FROM restaurants WHERE id=? AND deleted_at IS NULL',[$id]))fail('Not found',404);
  execq('UPDATE restaurants SET status=? WHERE id=?',[$stop?'suspended':'active',$id]);audit($stop?'restaurant.stop':'restaurant.resume',$id);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/export'){
  // Full data backup for one restaurant, to keep before deleting. Secrets (password hashes, tracking keys, IP hashes) are left out.
  $id=(int)($_GET['id']??0);$r=one('SELECT * FROM restaurants WHERE id=?',[$id]);if(!$r)fail('Not found',404);
  $orders=rows('SELECT * FROM orders WHERE restaurant_id=? ORDER BY id',[$id]);foreach($orders as &$o)unset($o['tracking_key'],$o['ip_hash']);unset($o);
  audit('restaurant.export',$id);
  respond(['exported_at'=>date('c'),'restaurant'=>$r,
   'logins'=>rows('SELECT id,restaurant_id,role,full_name,email,active,created_at FROM users WHERE restaurant_id=? OR id IN (SELECT user_id FROM restaurant_access WHERE restaurant_id=?)',[$id,$id]),
   'categories'=>rows('SELECT * FROM categories WHERE restaurant_id=? ORDER BY sort_order,id',[$id]),
   'menu_items'=>rows('SELECT * FROM menu_items WHERE restaurant_id=? ORDER BY id',[$id]),
   'orders'=>$orders,
   'order_items'=>rows('SELECT oi.* FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.restaurant_id=? ORDER BY oi.id',[$id]),
   'subscription_payments'=>rows('SELECT * FROM subscription_payments WHERE restaurant_id=? ORDER BY id',[$id]),
   'payu_transactions'=>rows('SELECT * FROM payu_transactions WHERE restaurant_id=? ORDER BY id',[$id]),
   'table_sessions'=>rows('SELECT * FROM table_sessions WHERE restaurant_id=? ORDER BY id',[$id]),
   'autopay_mandates'=>rows('SELECT * FROM autopay_mandates WHERE restaurant_id=? ORDER BY id',[$id])]);
 }
 if($route==='admin/restaurants/delete'){
  // Soft delete: hidden from customers and owners, autopay stopped, but every record is kept and can be restored.
  mutation();$b=body();$id=(int)($b['id']??0);
  if(!execq('UPDATE restaurants SET deleted_at=NOW() WHERE id=? AND deleted_at IS NULL',[$id]))fail('Not found or already deleted',404);
  execq('UPDATE autopay_mandates SET status="cancelled" WHERE restaurant_id=? AND status="active"',[$id]);
  audit('restaurant.delete',$id);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/restore'){
  mutation();$b=body();$id=(int)($b['id']??0);
  if(!execq('UPDATE restaurants SET deleted_at=NULL WHERE id=? AND deleted_at IS NOT NULL',[$id]))fail('Not found or not deleted',404);
  audit('restaurant.restore',$id);respond(['ok'=>true]);
 }
 if($route==='admin/restaurants/purge'){
  // Permanent: removes the restaurant, its menu, orders, payments and its own owner/staff logins (database cascades), plus its uploaded photos.
  mutation();$b=body();$id=(int)($b['id']??0);$r=one('SELECT * FROM restaurants WHERE id=? AND deleted_at IS NOT NULL',[$id]);
  if(!$r)fail('Only a deleted restaurant can be removed permanently. Delete it first.');
  if(val($b['confirm_slug']??'',90)!==$r['slug'])fail('Type the restaurant URL slug exactly to confirm');
  if(one('SELECT l.id FROM audit_logs l JOIN users u ON u.id=l.user_id JOIN restaurants child ON child.id=l.restaurant_id WHERE l.action="owner.outlet.create" AND u.restaurant_id=? AND child.id<>? LIMIT 1',[$id,$id]))fail('Permanently remove the remaining outlets before deleting their main billing restaurant');
  $files=array_column(rows('SELECT image_url FROM menu_items WHERE restaurant_id=?',[$id]),'image_url');$files[]=$r['logo_url'];$files[]=$r['cover_url'];
  execq('DELETE FROM restaurants WHERE id=?',[$id]);
  // A copied outlet menu may still use this upload. Keep files referenced by any restaurant.
  foreach(array_unique(array_filter($files)) as $f)if(preg_match('~^/uploads/[a-f0-9]{32}\.(jpg|jpeg|png|webp)$~D',(string)$f)&&is_file(dirname(__DIR__).$f)){
   if(!one('SELECT id FROM menu_items WHERE image_url=? LIMIT 1',[$f])&&!one('SELECT id FROM restaurants WHERE logo_url=? OR cover_url=? LIMIT 1',[$f,$f]))unlink(dirname(__DIR__).$f);
  }
  audit('restaurant.purge',null,$r['slug'].' · '.$r['name']);respond(['ok'=>true]);
 }
 if($route==='admin/settings')respond(['upi'=>upiConf()]);
 if($route==='admin/settings/save'){
  mutation();$b=body();$id=strtolower(val($b['upi_id']??'',100));$name=val($b['upi_name']??'',60);
  if(!preg_match('/^[a-z0-9.\-_]{2,80}@[a-z0-9]{2,40}$/D',$id))fail('Enter a valid UPI ID, for example yourname@okaxis');
  foreach(['upi_id'=>$id,'upi_name'=>$name?:'TableBloom'] as $k=>$v)execq('INSERT INTO platform_settings(k,v) VALUES(?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)',[$k,$v]);
  audit('settings.upi',null,$id);respond(['ok'=>true]);
 }
 if($route==='admin/upi-payments'){
  respond(['payments'=>rows('SELECT p.*,r.name AS restaurant_name,r.slug,r.subscription_ends FROM upi_payments p JOIN restaurants r ON r.id=p.restaurant_id ORDER BY p.status="pending" DESC,p.id DESC LIMIT 60')]);
 }
 if($route==='admin/upi-payments/approve'){
  // Extends the subscription by the paid months (after the current expiry) and records the receipt. Runs once per payment.
  mutation();$b=body();$id=(int)($b['id']??0);
  db()->beginTransaction();
  try{
   if(execq('UPDATE upi_payments SET status="approved",reviewed_at=NOW() WHERE id=? AND status="pending"',[$id])!==1)fail('Payment not found or already reviewed');
   $p=one('SELECT * FROM upi_payments WHERE id=?',[$id]);$p['restaurant_id']=billingRestaurantId((int)$p['restaurant_id']);
   execq('UPDATE restaurants SET status=IF(status="suspended","suspended","active"),subscription_ends=DATE_ADD(GREATEST(subscription_ends,CURDATE()),INTERVAL ? MONTH),setup_fee_paid=IF(?>0,1,setup_fee_paid) WHERE id=?',[(int)$p['months'],$p['setup_fee'],$p['restaurant_id']]);
   $note=((int)$p['months']>1?$p['months'].' months upfront':'Monthly plan').((float)$p['setup_fee']>0?' + one-time setup fee '.$p['setup_fee']:'');
   execq('INSERT INTO subscription_payments(restaurant_id,amount,paid_on,method,reference_no,note) VALUES(?,?,CURDATE(),?,?,?)',[$p['restaurant_id'],$p['amount'],'UPI',$p['utr'],$note]);
   db()->commit();
  }catch(Throwable $e){if(db()->inTransaction())db()->rollBack();throw $e;}
  audit('subscription.upi.approve',(int)$p['restaurant_id'],$p['utr']);respond(['ok'=>true]);
 }
 if($route==='admin/upi-payments/reject'){
  mutation();$b=body();$id=(int)($b['id']??0);
  if(!execq('UPDATE upi_payments SET status="rejected",reviewed_at=NOW(),note=? WHERE id=? AND status="pending"',[val($b['reason']??'',300)?:'Payment not found in bank statement',$id]))fail('Payment not found or already reviewed');
  audit('subscription.upi.reject',null,(string)$id);respond(['ok'=>true]);
 }
 if($route==='admin/payment'){
  mutation();$b=body();$id=(int)($b['restaurant_id']??0);if(!one('SELECT id FROM restaurants WHERE id=?',[$id]))fail('Invalid restaurant');
  $amount=num($b['amount']??0,1,100000);$date=val($b['paid_on']??date('Y-m-d'),10);if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date))fail('Invalid date');
  execq('INSERT INTO subscription_payments(restaurant_id,amount,paid_on,method,reference_no,note) VALUES(?,?,?,?,?,?)',[$id,$amount,$date,val($b['method']??'UPI',50),val($b['reference_no']??'',120),val($b['note']??'',300)]);audit('subscription.payment',$id,(string)$amount);respond(['ok'=>true]);
 }
 if($route==='admin/password'){
  mutation();$b=body();$id=(int)($b['restaurant_id']??0);$pw=(string)($b['password']??'');if(strlen($pw)<12)fail('Use at least 12 characters');
  $owner=restaurantOwner($id);if(!$owner)fail('No owner login is linked to this restaurant',404);
  execq('UPDATE users SET password_hash=? WHERE id=?',[password_hash($pw,PASSWORD_DEFAULT),$owner['id']]);audit('owner.password.reset',$id);respond(['ok'=>true]);
 }
 fail('Unknown API route',404);
} catch(PDOException $e){error_log('Restaurant SaaS DB failure: '.$e->getMessage());fail('Database request failed. Check server logs.',500);}
catch(Throwable $e){error_log('Restaurant SaaS error: '.$e->getMessage());fail('Server request failed. Check server logs.',500);}
