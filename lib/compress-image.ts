// Shrinks a photo to at most 1080px and ~100KB before upload, to save data.
// Runs in the browser. Drawing the picture onto a canvas and saving it again also removes its hidden camera
// information (location, device), so only the pixels are kept.
export async function compressImage(file: File, options: { maxSide?: number; webpQuality?: number; jpegQuality?: number } = {}): Promise<Blob> {
  const { maxSide = 1080, webpQuality = 0.72, jpegQuality = 0.75 } = options;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const toBlob = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Some iPhones can't make WebP files; fall back to JPEG.
  const webp = await toBlob("image/webp", webpQuality);
  if (webp && webp.type === "image/webp") return webp;
  return (await toBlob("image/jpeg", jpegQuality))!;
}
