/** "/lesson/abc?calm=1" → "/lesson/x?id=abc&calm=1": the one ready page that shows every lesson, note or guide. */
export function nativePath(href: string): string {
  const m = /^\/(lesson|notes|guidebook)\/([^/?#]+)(?:\?([^#]*))?(#.*)?$/.exec(href);
  return !m || (m[2] === "x" && /(^|&)id=/.test(m[3] ?? "")) ? href : `/${m[1]}/x?id=${m[2]}${m[3] ? `&${m[3]}` : ""}${m[4] ?? ""}`;
}
