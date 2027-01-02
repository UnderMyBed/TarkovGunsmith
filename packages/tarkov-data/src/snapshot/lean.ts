/** What the packed files share: leaving out what follows from the rest. */

/** The value without the fields that are at their usual one. */
export function lean<T extends object>(
  value: T,
  usual: Readonly<Record<string, unknown>>,
): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, field]) =>
        !Object.hasOwn(usual, key) || JSON.stringify(field) !== JSON.stringify(usual[key]),
    ),
  ) as Partial<T>;
}

const WIKI = "https://escapefromtarkov.fandom.com/wiki/";

/** A wiki link without the site's address. Any other link is kept whole. */
export const shortWiki = (link: string): string =>
  link.startsWith(WIKI) ? link.slice(WIKI.length) : link;

/** The link {@link shortWiki} was given. */
export const fullWiki = (short: string): string =>
  /^(https:\/\/|$)/.test(short) ? short : WIKI + short;
