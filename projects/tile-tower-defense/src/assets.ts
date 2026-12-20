/** One shared page-lifetime cache for the DOM and Phaser. Relative fallback
 * covers the harbor before preparation, streamed music and standalone pages. */
const urls = new Map<string, string>();
export const cachedAsset = (path: string) => urls.get(path);
export const assetUrl = (path: string) => cachedAsset(path) ?? `${import.meta.env.BASE_URL}${path}`;
export function cacheAsset(path: string, url: string) {
  urls.set(path, url);
}
