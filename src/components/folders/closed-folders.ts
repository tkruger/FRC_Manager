// The folders a person closed on a folder list (inventory, tools), kept in a cookie so the page
// arrives with them closed. Safe for the server (reading) and the client (writing).

export { parseClosedFolders } from "@/lib/inventory/categories";

/** Remember the closed folders (read by the page on the next visit). Client only. */
export function writeClosedFolders(cookie: string, path: string, closed: Set<string>) {
  document.cookie = `${cookie}=${encodeURIComponent(JSON.stringify([...closed]))}; path=${path}; max-age=31536000; samesite=lax`;
}
