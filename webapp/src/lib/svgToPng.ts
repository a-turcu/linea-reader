/**
 * SVG to PNG conversion utility for EPUB cover images
 *
 * Some EPUBs use SVG covers, which need to be converted to PNG
 * for consistent display. Based on Readest's implementation.
 */

/**
 * Convert an SVG blob URL to a PNG data URL via canvas.
 *
 * @param svgUrl - A blob URL or data URL pointing to an SVG
 * @param width - Target width (default 200)
 * @param height - Target height (default 300)
 * @returns A PNG data URL, or undefined if conversion fails
 */
export async function svgToPng(
  svgUrl: string,
  width = 200,
  height = 300
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }

        // Draw SVG onto canvas, scaling to fit
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to PNG data URL
        const pngDataUrl = canvas.toDataURL('image/png');
        resolve(pngDataUrl);
      } catch {
        // Canvas tainted or other error
        resolve(undefined);
      }
    };

    img.onerror = () => {
      resolve(undefined);
    };

    img.src = svgUrl;
  });
}

/**
 * Check if a URL points to an SVG image.
 *
 * @param url - The URL to check
 * @returns true if the URL appears to be an SVG
 */
export function isSvgUrl(url: string): boolean {
  // Check data URL MIME type
  if (url.startsWith('data:image/svg')) {
    return true;
  }

  // Check blob URL by trying to infer from content
  // (We'll check the actual content when we fetch it)
  if (url.endsWith('.svg')) {
    return true;
  }

  return false;
}
