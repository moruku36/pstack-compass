const MAX_BYTES = 65536;

async function readText(input) {
  const chunks = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("input too large");
    chunks.push(chunk);
  }
  // ignoreBOM keeps a BOM in the text, where JSON.parse rejects it.
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
}

// Expects valid JSON, where a string followed by a colon is always a key of
// the innermost open object.
function hasDuplicateKey(text) {
  const scopes = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === "{") {
      scopes.push(new Set());
    } else if (token === "}") {
      scopes.pop();
    } else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      const seen = scopes.at(-1);
      if (seen.has(key)) return true;
      seen.add(key);
    }
  }
  return false;
}

/** Reads one strict UTF-8 JSON document of up to 65,536 bytes. Throws on anything else. */
export async function readJson(input, reviver) {
  const text = await readText(input);
  const value = JSON.parse(text, reviver);
  if (hasDuplicateKey(text)) throw new Error("duplicate key");
  return value;
}

export function write(stream, text) {
  return new Promise((resolve, reject) => {
    stream.on("error", reject);
    stream.write(text, (error) => (error ? reject(error) : resolve()));
  });
}
