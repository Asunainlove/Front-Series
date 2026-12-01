export const registryDependencyId = value => {
  if (typeof value !== 'string' || value.length > 500) return null;
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{1,160}-(?:JS|TS)(?:-(?:CSS|TW))?$/.test(value)) return value;
  try {
    const url=new URL(value);
    const match=url.protocol==='https:' && url.hostname==='reactbits.dev' && url.pathname.match(/^\/r\/([A-Za-z0-9][A-Za-z0-9_-]{1,160}-(?:JS|TS)(?:-(?:CSS|TW))?)\.json$/);
    return match?.[1] || null;
  } catch { return null; }
};
