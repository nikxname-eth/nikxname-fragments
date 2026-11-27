import { chromium } from 'playwright';

const ACCOUNT = '808a563ceb13fcffd322db706da169e1';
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

const ctx = await chromium.launchPersistentContext('/tmp/brave-cf-profile', {
  executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  headless: false,
  args: ['--no-first-run', '--no-default-browser-check', '--disable-sync'],
  ignoreDefaultArgs: ['--enable-automation'],
});

const page = ctx.pages()[0] || (await ctx.newPage());
page.setDefaultTimeout(60000);

await page.goto(
  `https://dash.cloudflare.com/${ACCOUNT}/nikxart.xyz/dns/records`,
  { waitUntil: 'domcontentloaded' },
);
await page.waitForTimeout(8000);
console.log('PAGE_URL', page.url());
console.log('PAGE_TITLE', await page.title());
await page.screenshot({ path: '/tmp/cf-dash.png', fullPage: false });

const api = async (method, path, body) => {
  try {
    return await page.evaluate(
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
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          json = { raw: text.slice(0, 800) };
        }
        return { http: r.status, json };
      },
      { method, path, body },
    );
  } catch (e) {
    return { http: 0, json: { error: String(e) } };
  }
};

const listPath = `/api/v4/zones/${ZONE}/dns_records?per_page=100`;
let listed = await api('GET', listPath);
if (listed.http !== 200 || !listed.json?.success) {
  listed = await api(
    'GET',
    `https://api.cloudflare.com/client/v4/zones/${ZONE}/dns_records?per_page=100`,
  );
}
console.log('LIST_HTTP', listed.http);
console.log('LIST_OK', listed.json?.success);
console.log('LIST_ERR', JSON.stringify(listed.json?.errors || listed.json?.raw || '').slice(0, 800));

if (!listed.json?.success) {
  const html = await page.content();
  console.log('TITLE', await page.title());
  console.log('URL', page.url());
  console.log('HTML_SNIP', html.slice(0, 400).replace(/\s+/g, ' '));
  await ctx.close();
  process.exit(2);
}

const records = listed.json.result || [];
for (const rec of records) {
  console.log(
    `HAVE ${rec.type} ${rec.name} -> ${rec.content} proxied=${rec.proxied} id=${rec.id}`,
  );
}

const wantedNames = new Set(
  CNAMES.map((c) =>
    c.name === '@' ? 'nikxart.xyz' : `${c.name}.nikxart.xyz`,
  ).concat(['assets.nikxart.xyz']),
);

const toDelete = records.filter((rec) => {
  if (rec.content === HEROKU) return true;
  if (wantedNames.has(rec.name) && rec.type === 'A') return true;
  if (wantedNames.has(rec.name) && rec.type === 'AAAA') return true;
  return false;
});

for (const rec of toDelete) {
  const del = await api('DELETE', `/api/v4/zones/${ZONE}/dns_records/${rec.id}`);
  console.log(
    'DELETE',
    rec.type,
    rec.name,
    rec.content,
    del.http,
    del.json?.success,
    JSON.stringify(del.json?.errors || []),
  );
}

for (const c of CNAMES) {
  const fqdn = c.name === '@' ? 'nikxart.xyz' : `${c.name}.nikxart.xyz`;
  const existing = (await api('GET', `/api/v4/zones/${ZONE}/dns_records?type=CNAME&name=${fqdn}`))
    .json?.result || [];
  if (existing.some((r) => r.content === c.content && r.proxied)) {
    console.log('SKIP existing', fqdn);
    continue;
  }
  for (const r of existing) {
    const del = await api('DELETE', `/api/v4/zones/${ZONE}/dns_records/${r.id}`);
    console.log('DELETE old cname', fqdn, del.json?.success);
  }
  const created = await api('POST', `/api/v4/zones/${ZONE}/dns_records`, {
    type: 'CNAME',
    name: c.name,
    content: c.content,
    proxied: true,
    ttl: 1,
  });
  console.log(
    'CREATE',
    c.name,
    c.content,
    created.http,
    created.json?.success,
    JSON.stringify(created.json?.errors || created.json?.result?.id || []),
  );
}

// assets: drop Heroku A, let R2 custom domain take over via proxied CNAME if needed
const assetsName = 'assets.nikxart.xyz';
const assetsExisting =
  (await api('GET', `/api/v4/zones/${ZONE}/dns_records?name=${assetsName}`)).json?.result || [];
if (!assetsExisting.length) {
  const created = await api('POST', `/api/v4/zones/${ZONE}/dns_records`, {
    type: 'CNAME',
    name: 'assets',
    content: 'nikxart.xyz',
    proxied: true,
    ttl: 1,
  });
  console.log(
    'CREATE assets',
    created.http,
    created.json?.success,
    JSON.stringify(created.json?.errors || created.json?.result?.id || []),
  );
} else {
  console.log(
    'ASSETS leftover',
    assetsExisting.map((r) => `${r.type} ${r.content} proxied=${r.proxied}`),
  );
}

const final = await api('GET', listPath);
console.log('FINAL');
for (const rec of final.json?.result || []) {
  console.log(` ${rec.type} ${rec.name} -> ${rec.content} proxied=${rec.proxied}`);
}

await ctx.close();
