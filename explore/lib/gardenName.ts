export const GARDEN_NAME_MAX = 42;

const RESERVED_SLUGS = new Set(['walls', 'garden', 'api']);

/** The public looking path. Empty when the name cannot make a readable link. */
export function gardenSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  if (!slug || RESERVED_SLUGS.has(slug) || /^0x[a-f0-9]{40}$/.test(slug)) return '';
  return slug;
}

/** The signed line. The name is inside the message, so a signature cannot be reused for another name. */
export function gardenNameMessage(address: string, name: string): string {
  return `Nikxname garden name\n${address.toLowerCase()}\n${name}`;
}

/** The name and the looking link are one save. The sentence names both. */
export function gardenNameKeptNote(name: string, href: string, namedLink: boolean): string {
  if (!name) return `The gate returns to its quiet name. The looking link is ${href}.`;
  if (namedLink) return `${name} is on the gate. The looking link is ${href}.`;
  return `${name} is on the gate. That link is already kept, so the looking link stays ${href}.`;
}

/** Empty string clears the name. Null means the draft is too long or unreadable. */
export function cleanGardenName(raw: unknown): string | null {
  const name = String(raw ?? '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (name.length > GARDEN_NAME_MAX) return null;
  return name;
}
