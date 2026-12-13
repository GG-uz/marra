/**
 * Phone photos are often several MB; uploads are limited to 1 MB. Redraws the
 * photo at most `maxSide` px on the long side as JPEG. Returns the original
 * file when it is already small or the browser cannot decode it.
 */
export async function downscaleImage(
  file: File,
  maxSide = 1600,
  quality = 0.82
): Promise<File> {
  if (file.size <= 900 * 1024 && !/heic|heif/i.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    return blob ? new File([blob], "match-photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
