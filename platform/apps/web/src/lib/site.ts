import { formatPaise, type Plan, TRIAL_DAYS } from '@tablebloom/shared';
import type { IconName } from '@/components/Icon';
import type { Visual } from '@/components/visuals';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tablebloom.in').replace(/\/$/, '');
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@tablebloom.in';

export type Tab = 'Guest' | 'Kitchen' | 'Billing' | 'Inventory' | 'Customers' | 'Reports';
export interface Product { slug: string; name: string; live: boolean; short: string; intro: string; points: [string, string][]; tab: Tab; icon: IconName; visual: Visual }

// `live` means a restaurant can use it today. Change it only when the module has shipped.
export const PRODUCTS: Product[] = [
  { slug: 'restaurant-pos', name: 'Restaurant POS', icon: 'pos', visual: 'billing', live: true, tab: 'Billing', short: 'Dine-in, takeaway and delivery billing',
    intro: 'One billing screen for every kind of order, built for a busy counter.',
    points: [['Categories, menu, bill', 'The three things a cashier needs stay on one screen.'], ['Split payments', 'Settle one bill across cash, UPI and card.'], ['Prices checked on the server', 'Tax and discounts are calculated centrally and kept with the bill.']] },
  { slug: 'qr-ordering', name: 'QR Ordering', icon: 'qr', visual: 'qr', live: true, tab: 'Guest', short: 'Guests order from their own phone',
    intro: 'Guests scan, choose and order. No app and no account.',
    points: [['A code for every table', 'Replace a code at any time, and the old print stops working.'], ['Staff stay in control', 'An order shows as accepted only after your team accepts it.'], ['Live status', 'Guests can follow the order, call a waiter or ask for the bill.']] },
  { slug: 'digital-menu', name: 'Digital Menu', icon: 'menu', visual: 'qr', live: true, tab: 'Guest', short: 'Sizes, add-ons and sold-out items',
    intro: 'Change a price or mark a dish sold out, and every phone shows it on the next load.',
    points: [['Clear food marks', 'Guests see veg, non-veg and egg marks, and can filter to veg.'], ['Sizes and add-ons', 'Price half and full portions, and offer extras.'], ['Sold out in one tap', 'Unavailable dishes cannot be ordered.']] },
  { slug: 'kitchen-display', name: 'Kitchen Display', icon: 'kitchen', visual: 'kitchen', live: true, tab: 'Kitchen', short: 'Tickets by station, with running time',
    intro: 'Every order reaches the right station, in order, with the time it has been waiting.',
    points: [['Station routing', 'Tandoor, main kitchen, beverages and desserts see only their items.'], ['Late orders stand out', 'Running time shows on every ticket.'], ['Recovers after a drop', 'A reconnecting screen fetches whatever it missed.']] },
  { slug: 'captain-app', name: 'Captain App', icon: 'captain', visual: 'floor', live: true, tab: 'Kitchen', short: 'Order-taking at the table',
    intro: 'Captains take orders at the table and send them straight to the kitchen.',
    points: [['Every table at a glance', 'See which tables are waiting, cooking or ready.'], ['Notes and add-ons', 'Special requests travel with the item.'], ['Ready to serve', 'Tables change colour when food is waiting.']] },
  { slug: 'inventory', name: 'Inventory Management', icon: 'stock', visual: 'inventory', live: true, tab: 'Inventory', short: 'Stock, recipes, purchases and wastage',
    intro: 'Connect recipes to stock so each dish you cook updates what is left.',
    points: [['Recipe-based deduction', 'Ingredients leave stock when cooking starts.'], ['Suppliers', 'Enter their bills to add stock, and see what you still owe.'], ['A full history', 'Corrections are new entries, so nothing is silently rewritten.']] },
  { slug: 'customer-crm', name: 'Customers and Feedback', icon: 'guests', visual: 'customers', live: true, tab: 'Customers', short: 'Visits, spending and private feedback',
    intro: 'Know who your regulars are, and hear about a problem before it becomes a public review.',
    points: [['Built from bills', 'Add a mobile number while billing, and visits and spending add up.'], ['Private feedback', 'Guests rate a served order from their phone. Only you see it.'], ['Loyalty points', 'Give back a share of each bill as points, and take them off the next one.']] },
  { slug: 'analytics', name: 'Analytics', icon: 'chart', visual: 'analytics', live: true, tab: 'Reports', short: 'Sales, dishes and collections',
    intro: 'See today’s sales, collections and best sellers without waiting for closing time.',
    points: [['Sales and tax kept apart', 'Net sales, GST and the total collected are separate figures.'], ['The week ahead', 'Past weekdays suggest how much to prepare and buy.'], ['Profit by dish', 'Recipes and supplier prices show what each dish leaves. If a cost is missing, it says so.']] },
  { slug: 'restaurant-website', name: 'Restaurant Website', icon: 'web', visual: 'website', live: true, tab: 'Guest', short: 'Your menu, address and hours online',
    intro: 'A website that uses the same menu as your restaurant.',
    points: [['One menu', 'Edit once; the site and QR menu both change.'], ['Easy to reach you', 'Visitors can call, open WhatsApp or get directions.'], ['Your details', 'Hours, location and contact in one place.']] },
  { slug: 'multi-outlet', name: 'Multi-Outlet Management', icon: 'outlets', visual: 'outlets', live: true, tab: 'Reports', short: 'Several outlets, one sign-in',
    intro: 'Open every outlet from one account and compare them in one report.',
    points: [['Switch outlets', 'Move between restaurants without signing in again.'], ['Separate by default', 'Each outlet has its own stock and bills, and can start with a copy of your menu.'], ['Combined reports', 'Compare sales, expenses and ratings side by side.']] },
];

export interface Solution { slug: string; name: string; icon: IconName; short: string; intro: string; flow: [string, string][] }
export const SOLUTIONS: Solution[] = [
  { slug: 'fine-dining', name: 'Fine Dining', icon: 'dining', short: 'Courses and long bills', intro: 'Keep courses, tables and long-running bills in order.', flow: [['Seat', 'Open the bill on a table and add dishes as the guests decide.'], ['Serve in courses', 'Send several kitchen tickets to one bill.'], ['Settle', 'Take one bill across cash, UPI and card.']] },
  { slug: 'quick-service', name: 'Quick Service Restaurants', icon: 'fast', short: 'Short queues, clear tickets', intro: 'Short queues need few taps and clear ticket numbers.', flow: [['Bill', 'Take the order and payment together.'], ['Prepare', 'Tickets go to each station.'], ['Call', 'The counter sees which orders are ready.']] },
  { slug: 'cafes', name: 'Cafes', icon: 'cup', short: 'Counter and table orders', intro: 'Handle counter orders and lingering tables together.', flow: [['Order', 'At the counter or by table QR.'], ['Add more', 'Later orders join the same open bill.'], ['Close', 'One bill for the whole visit.']] },
  { slug: 'cloud-kitchens', name: 'Cloud Kitchens', icon: 'cloud', short: 'Phone and online orders', intro: 'Keep phone, WhatsApp and online orders in one queue.', flow: [['Collect', 'Staff enter phone and WhatsApp orders in the same list.'], ['Cook', 'Stations work by order time.'], ['Dispatch', 'Address and contact stay with the order.']] },
  { slug: 'bakeries', name: 'Bakeries', icon: 'bread', short: 'Sizes, extras and takeaway', intro: 'Fast counter billing, with sizes and extras.', flow: [['Choose', 'Sizes and extras are priced in the menu.'], ['Bill', 'Takeaway bills need no table.'], ['Restock', 'See which items ran out.']] },
  { slug: 'food-courts', name: 'Food Courts', icon: 'court', short: 'Fast counter service', intro: 'Fast counter service for guests who sit anywhere.', flow: [['Order', 'Take the order at the counter as takeaway.'], ['Cook', 'Tickets go to the right station.'], ['Collect', 'See which orders are ready and hand them over.']] },
  { slug: 'sweet-shops', name: 'Sweet Shops', icon: 'sweet', short: 'Quick festival-day billing', intro: 'Quick billing on normal days and festival days.', flow: [['Pick', 'Large buttons for regular items.'], ['Bill', 'Cash and UPI at the counter.'], ['Count', 'Compare stock with sales at closing.']] },
  { slug: 'food-trucks', name: 'Food Trucks', icon: 'truck', short: 'Run it from a phone', intro: 'Run from a phone or tablet, without tables.', flow: [['Take the order', 'Search the menu and add dishes in a few taps.'], ['Cook in order', 'Ticket numbers restart each day.'], ['Close the day', 'Review sales before you move on.']] },
  { slug: 'restaurant-chains', name: 'Restaurant Chains', icon: 'outlets', short: 'Every outlet in one report', intro: 'Give each outlet its own menu, staff and stock.', flow: [['Separate', 'Every outlet keeps its own menu, bills and stock.'], ['Control access', 'Staff see only their outlets.'], ['Compare', 'See every outlet in one report.']] },
];

export const faqs = (plans: readonly Plan[]): [string, string][] => {
  const [basic, growth, premium] = plans as [Plan, Plan, Plan];
  return [
  ['What does TableBloom cost?', `${basic.name} is ${formatPaise(basic.monthlyPaise)} per month for each outlet. ${growth.name} is ${formatPaise(growth.monthlyPaise)} and ${premium.name} is ${formatPaise(premium.monthlyPaise)}. For a year paid at once, they cost ${formatPaise(basic.annualPaise)}, ${formatPaise(growth.annualPaise)} and ${formatPaise(premium.annualPaise)}.`],
  ['Is there a free trial?', `Yes. Every new restaurant gets ${TRIAL_DAYS} days free, with no payment to start. Book a demo and we set up your account; the ${TRIAL_DAYS} days begin that day. If you buy a plan, the time you pay for starts after the free days.`],
  ['What costs extra?', 'Printers and other hardware, WhatsApp or SMS charges, payment gateway fees and paid third-party services are separate. We confirm any extra cost before you buy.'],
  ['Which printers can I use?', 'Bills and kitchen tickets print from the browser on 58 mm or 80 mm thermal paper, using a printer already installed on your computer. The browser may ask you to confirm each print.'],
  ['Do I need the internet?', 'Mostly, yes. QR orders, table orders and kitchen screens need a connection. If it drops, a cashier who is already signed in can still make and print takeaway bills on that device, and they are sent when the connection returns.'],
  ['Does it connect to Swiggy or Zomato?', 'Not yet. That needs approval from those companies. Until then, staff can enter those orders by hand.'],
  ['Do guests need an app?', 'No. The menu opens in the phone’s browser after a scan, and no account is needed.'],
  ['Can I export my data?', 'You can download sales and dish reports as a CSV file. For a full copy of your data, ask your TableBloom contact.'],
  ['How do renewals work?', 'Pay again from the Pricing page before your plan ends. We add the new time after the days you have left. There is no autopay.'],
  ['How do I pay?', 'Choose a plan on the Pricing page, fill in your details and pay online. We start the plan once the payment is confirmed.'],
  ['How do I get started?', 'Book a demo, or buy a plan. We set up your account, then you add your menu, print your QR codes and place a test order before opening it to guests.'],
  ];
};
