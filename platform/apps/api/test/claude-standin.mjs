// A local stand-in for the Claude API, for tests only. It proves how our code asks and what it does with answers.
// It says nothing about how well the real service reads a menu.
import { createServer } from 'node:http';

/** `answer(request)` returns { status } for an error, or { json, stop, wait } for a reply. */
export async function standIn(port, answer) {
  const asked = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw || '{}');
    if (req.url.startsWith('/v1/messages/count_tokens')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ input_tokens: 2000 })); }
    asked.push({ body, key: req.headers.authorization, beta: req.headers['anthropic-beta'] });
    const a = await answer(body, asked.length);
    if (a.wait) await a.wait;
    if (a.status) { res.statusCode = a.status; res.setHeader('content-type', 'application/json'); res.setHeader('x-should-retry', 'false'); return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'stand-in' } })); }
    res.setHeader('content-type', 'text/event-stream');
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 1 } } });
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: typeof a.json === 'string' ? a.json : JSON.stringify(a.json) } });
    send('content_block_stop', { index: 0 });
    send('message_delta', { delta: { stop_reason: a.stop ?? 'end_turn', stop_sequence: null }, usage: { output_tokens: 1000 } });
    send('message_stop', {}); res.end();
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return { asked, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)); } };
}

export const dish = (name, price, more = {}) => ({ category: 'Mains', name, price, sizes: [], addons: [], description: null, food_type: 'veg', page: null, unsure: [], ...more });
/** The menu both test suites "read": one clear dish, one unclear price, one missing price, one with sizes. */
export const MENU = { tax_note: 'GST 5% extra', dishes: [
  dish('Rajma Chawal', 160, { description: 'Kidney beans, rice, onion' }), dish('Kadhai Mushroom', 240, { unsure: ['price'] }),
  dish('Chef Special Thali', null), dish('Mutton Rogan Josh', null, { food_type: 'nonveg', sizes: [{ name: 'Half', price: 260 }, { name: 'Full', price: 480 }], addons: [{ name: 'Extra gravy', price: 40 }] }),
] };
