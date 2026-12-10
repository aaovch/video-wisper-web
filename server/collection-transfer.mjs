import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const compress = promisify(brotliCompress);
const options = { params: {
  [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
  [constants.BROTLI_PARAM_QUALITY]: 4
} };

export function prefersBrotli(header = '') {
  const weights = new Map();
  for (const part of header.toLowerCase().split(',')) {
    const match = /^\s*([a-z*][\w*-]*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(part);
    if (match) weights.set(match[1], Number(match[2] ?? 1));
  }
  const br = weights.get('br') ?? 0;
  return br > 0 && br >= (weights.get('gzip') ?? weights.get('*') ?? 0) && br >= (weights.get('identity') ?? 0);
}

export function compressCollectionHtml(html) {
  return compress(html, options);
}
