import { chromium } from 'playwright';

const ZONE = 'cc9c4424e8ef906d3c38c9e613c67a99';
const HEROKU = '18.204.152.241';
const CNAMES = [
  { name: '@', content: 'nikxart-puzzle.pages.dev' },
  { name: 'www', content: 'nikxart-puzzle.pages.dev' },
  { name: 'explore', content: 'nikxart-explore.pages.dev' },
  { name: 'afamiliarburn', content: 'nikxart-explore.pages.dev' },
  { name: 'thevoid', content: 'nikxart-explore.pages.dev' },
  { name: 'lifeimpressions', content: 'nikxart-explore.pages.dev' },
  { name: 'forher', content: 'nikxart-explore.pages.dev' },
  { name: 'foryou', content: 'nikxart-explore.pages.dev' },
  { name: 'oneofones', content: 'nikxart-explore.pages.dev' },
];

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const context = browser.contexts()[0];
let page = context.pages().find((p) => p.url().includes('nikxart.xyz/dns'));
if (!page) {
  page = context.pages().find((p) => p.url().includes('dash.cloudflare.com'));
}
if (!page) page = context.pages()[0];
console.log('USING', page.url());

if (!page.url().includes('/dns/records')) {
  await page.goto(
    'https://dash.cloudflare.com/808a563ceb13fcffd322db706da169e1/nikxart.xyz/dns/records',
    { waitUntil: 'domcontentloaded' },
  );
  await page.waitForTimeout(4000);
}
console.log('NOW', page.url(), await page.title());

const api = (method, path, body) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(path, {
        method,
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'x-cross-site-security': 'dash',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await r.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text.slice(0, 800) };
      }
      return { http: r.status, json };
    },
    { method, path, body },
  );

const list = await api('GET', `/api/v4/zones/${ZONE}/dns_records?per_page=200`);
console.log('LIST', list.http, list.json?.success, JSON.stringify(list.json?.errors || list.json?.raw || '').slice(0, 500));
if (!list.json?.success) {
  process.exit(2);
}

const records = list.json.result || [];
for (const rec of records) {
  console.log(`HAVE ${rec.type.padEnd(6)} ${rec.name.padEnd(42)} ${rec.content} proxied=${rec.proxied}`);
}

const wanted = new Set(
  CNAMES.map((c) => (c.name === '@' ? 'nikxart.xyz' : `${c.name}.nikxart.xyz`)).concat([
    'assets.nikxart.xyz',
  ]),
);

for (const rec of records) {
  const hit =
    rec.content === HEROKU ||
    ((rec.type === 'A' || rec.type === 'AAAA') && wanted.has(rec.name));
  if (!hit) continue;
  const del = await api('DELETE', `/api/v4/zones/${ZONE}/dns_records/${rec.id}`);
  console.log('DELETE', rec.type, rec.name, rec.content, del.http, del.json?.success, JSON.stringify(del.json?.errors || []));
}

for (const c of CNAMES) {
  const fqdn = c.name === '@' ? 'nikxart.xyz' : `${c.name}.nikxart.xyz`;
  const existing = (await api('GET', `/api/v4/zones/${ZONE}/dns_records?type=CNAME&name=${encodeURIComponent(fqdn)}`)).json?.result || [];
  const good = existing.find((r) => r.content === c.content && r.proxied);
  if (good) {
    console.log('SKIP', fqdn);
    continue;
  }
  for (const r of existing) {
    const del = await api('DELETE', `/api/v4/zones/${ZONE}/dns_records/${r.id}`);
    console.log('DELETE cname', fqdn, del.json?.success);
  }
  const created = await api('POST', `/api/v4/zones/${ZONE}/dns_records`, {
    type: 'CNAME',
    name: c.name,
    content: c.content,
    proxied: true,
    ttl: 1,
  });
  console.log('CREATE', c.name, '->', c.content, created.http, created.json?.success, JSON.stringify(created.json?.errors || created.json?.result?.id || []));
}

const assets = (await api('GET', `/api/v4/zones/${ZONE}/dns_records?name=assets.nikxart.xyz`)).json?.result || [];
if (!assets.length) {
  const created = await api('POST', `/api/v4/zones/${ZONE}/dns_records`, {
    type: 'CNAME',
    name: 'assets',
    content: 'nikxart.xyz',
    proxied: true,
    ttl: 1,
  });
  console.log('CREATE assets', created.http, created.json?.success, JSON.stringify(created.json?.errors || created.json?.result?.id || []));
} else {
  console.log('ASSETS', assets.map((r) => `${r.type} ${r.content} proxied=${r.proxied}`).join('; '));
}

const final = await api('GET', `/api/v4/zones/${ZONE}/dns_records?per_page=200`);
console.log('FINAL');
for (const rec of final.json?.result || []) {
  console.log(` ${rec.type.padEnd(6)} ${rec.name.padEnd(42)} ${rec.content} proxied=${rec.proxied}`);
}

// Stay connected to the user's Brave — do not close it.
