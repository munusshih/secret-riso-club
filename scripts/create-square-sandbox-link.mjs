import nextEnv from '@next/env';
const { loadEnvConfig } = nextEnv;
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
loadEnvConfig(process.cwd());
const { SQUARE_APPLICATION_ID: app, SQUARE_ACCESS_TOKEN: token, SQUARE_LOCATION_ID: location, SQUARE_TEST_ORIGIN: configuredOrigin } = process.env;
if (!app?.startsWith('sandbox-sq0idb-') || !token || !location) throw new Error('Configure Sandbox application ID, access token and location in .env.local.');
const origin = new URL(configuredOrigin || 'http://localhost:3000');
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) throw new Error('Use HTTPS or localhost.');
const response = await fetch('https://connect.squareupsandbox.com/v2/online-checkout/payment-links', {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Square-Version': '2026-11-18' },
  body: JSON.stringify({ idempotency_key: randomUUID(), quick_pay: { name: 'SRC direct Sandbox test — $1.00', price_money: { amount: 100, currency: 'USD' }, location_id: location }, checkout_options: { redirect_url: `${origin.origin}/payment-test/success`, allow_tipping: false } }), signal: AbortSignal.timeout(20000),
});
const result = await response.json();
if (!response.ok || !result.payment_link) throw new Error(`Square rejected link creation (${response.status}): ${(result.errors || []).map(e => e.code).join(', ')}`);
const { id, url } = result.payment_link;
if (!id || new URL(url).hostname !== 'sandbox.square.link') throw new Error('Square did not return a Sandbox payment link.');
let env = await readFile('.env.local', 'utf8').catch(() => '');
env = env.replace(/^SQUARE_SANDBOX_PAYMENT_LINK_ID=.*\n?/gm, '').replace(/^SQUARE_SANDBOX_PAYMENT_LINK_URL=.*\n?/gm, '');
await writeFile('.env.local', `${env.trimEnd()}\nSQUARE_SANDBOX_PAYMENT_LINK_ID=${id}\nSQUARE_SANDBOX_PAYMENT_LINK_URL=${url}\n`, { mode: 0o600 });
console.log('Created a $1.00 Sandbox payment link and saved its ID/URL to ignored .env.local. Restart Next.js. No payment was taken.');
