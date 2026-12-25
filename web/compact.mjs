export function expand(data) {
  const [ledger, fields] = data;
  for (const capture of ledger.captures) {
    for (const record of capture.records) {
      record.work = Object.fromEntries(record.work.map(index => fields[index]));
    }
  }
  return ledger;
}

// Build output points only to byte-tested files in this directory. Plain
// JSON stays available for older browsers and visitors spanning a release.
export const copies = /* browser copies */ {};

export async function readSnapshot(input, options = {}) {
  const base = new URL('.', import.meta.url);
  const url = new URL(input, base);
  const copy = url.href.startsWith(base.href) && copies[url.pathname.slice(base.pathname.length)];
  if (copy && typeof DecompressionStream === 'function') {
    try {
      const response = await fetch(new URL(copy, base), options);
      if (response.ok) {
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
        return expand(await new Response(stream).json());
      }
    } catch (error) {
      if (options.signal?.aborted) throw error;
      // A missing or truncated copy must not strand a cached app.
    }
  }
  const response = await fetch(url, options);
  if (!response.ok) throw Error('Snapshot unavailable (HTTP ' + response.status + ')');
  return response.json();
}
