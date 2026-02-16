/**
 * Fast partial file hashing for deduplication
 *
 * Reads 12 strategic slices at exponential offsets for fast hashing
 * without reading the entire file. Based on Readest's implementation.
 */

import { md5 } from 'js-md5';

/**
 * Compute a partial MD5 hash of a file using strategic slices.
 *
 * This is much faster than hashing the entire file while still
 * providing good deduplication for most files.
 *
 * @param file - The file to hash
 * @returns A hex MD5 hash string
 */
export async function partialMD5(file: File): Promise<string> {
  const step = 1024;
  const size = 1024;
  const hasher = md5.create();

  // Read 12 slices at exponential offsets: 0, 1KB, 4KB, 16KB, 64KB, etc.
  for (let i = -1; i <= 10; i++) {
    const start = Math.min(file.size, step << (2 * i));
    const end = Math.min(start + size, file.size);
    if (start >= file.size) break;

    const blobSlice = file.slice(start, end);
    const arrayBuffer = await blobSlice.arrayBuffer();
    hasher.update(new Uint8Array(arrayBuffer));
  }

  return hasher.hex();
}
