/**
 * Minimal ZIP reader: enough for .xlsx files (stored and deflated entries, no ZIP64).
 * Decompression uses the browser's native DecompressionStream, so there are no dependencies.
 */

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const MAX_COMMENT_LENGTH = 0xffff;

const Method = Object.freeze({ STORED: 0, DEFLATED: 8 });

function findEndOfCentralDirectory(view) {
  const lowest = Math.max(0, view.byteLength - 22 - MAX_COMMENT_LENGTH);
  for (let offset = view.byteLength - 22; offset >= lowest; offset--) {
    if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) return offset;
  }
  throw new Error("o arquivo não é um XLSX válido");
}

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * @param {ArrayBuffer} buffer
 * @returns {Promise<{ names: string[], has(name: string): boolean, text(name: string): Promise<string|null> }>}
 */
export async function readZip(buffer) {
  const view = new DataView(buffer);
  const end = findEndOfCentralDirectory(view);
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const nameDecoder = new TextDecoder();
  const entries = new Map();

  for (let i = 0; i < count; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new Error("o arquivo XLSX está corrompido");
    }
    const nameLength = view.getUint16(offset + 28, true);
    const name = nameDecoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    entries.set(name, {
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      localOffset: view.getUint32(offset + 42, true),
    });
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }

  async function bytesOf({ method, compressedSize, localOffset }) {
    if (view.getUint32(localOffset, true) !== LOCAL_FILE_HEADER) throw new Error("o arquivo XLSX está corrompido");
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = new Uint8Array(buffer, start, compressedSize);
    if (method === Method.STORED) return data;
    if (method === Method.DEFLATED) return inflateRaw(data);
    throw new Error(`compressão não suportada no XLSX (${method})`);
  }

  return {
    names: [...entries.keys()],
    has: (name) => entries.has(name),
    async text(name) {
      const entry = entries.get(name);
      return entry ? new TextDecoder().decode(await bytesOf(entry)) : null;
    },
  };
}
