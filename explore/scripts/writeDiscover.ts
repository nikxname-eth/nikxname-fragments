import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { llmsText, publicExploreUrls, sitemapXml } from '../lib/discover';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const urls = publicExploreUrls();

mkdirSync(root, { recursive: true });
writeFileSync(join(root, 'sitemap.xml'), sitemapXml(urls));
writeFileSync(join(root, 'llms.txt'), llmsText(urls));
console.log(`discover: ${urls.length} public urls`);
