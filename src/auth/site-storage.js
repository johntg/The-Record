// The live and staging sites are served from the same origin, so they share
// localStorage and cookies. These helpers keep each site's sign-in separate.

// Matches the default key supabase-js stores its session under.
export function getAuthStorageKey(supabaseUrl) {
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  return `sb-${projectRef}-auth-token`;
}

// Like storage.clear(), but leaves other Supabase projects' sign-ins alone.
export function clearSiteStorage(storage, authStorageKey) {
  Object.keys(storage)
    .filter((key) => !key.startsWith("sb-") || key.startsWith(authStorageKey))
    .forEach((key) => storage.removeItem(key));
}
