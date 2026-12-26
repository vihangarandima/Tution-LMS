/** Player address for a YouTube, Vimeo or Google Drive link, or null if it is something else. */
export function embedUrl(link: string): string | null {
  if (!URL.canParse(link)) return null;
  const u = new URL(link), host = u.hostname.replace(/^(www|m|player)\./, ""), path = u.pathname.split("/").filter(Boolean);
  if (u.protocol !== "https:") return null;
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? path[0] : path[0] === "watch" ? u.searchParams.get("v") : ["live", "shorts", "embed"].includes(path[0]) ? path[1] : null;
    return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
  }
  if (host === "vimeo.com") {
    const [id, hash] = path[0] === "video" ? [path[1], u.searchParams.get("h")] : path;
    if (!/^\d+$/.test(id ?? "")) return null;
    return `https://player.vimeo.com/video/${id}${hash && /^\w+$/.test(hash) ? `?h=${hash}` : ""}`;
  }
  if (host === "drive.google.com" && path[0] === "file" && path[1] === "d" && /^[\w-]{10,}$/.test(path[2] ?? "")) return `https://drive.google.com/file/d/${path[2]}/preview`;
  return null;
}
