/**
 * Compresses an uploaded/captured image file into a lightweight JPEG data URL
 * so treadmill/dumbbell photos stay ~60-120 KB in offline IndexedDB storage.
 */
export async function compressImageFile(file, maxDim = 960, quality = 0.72) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round((img.width || 1) * scale));
  const h = Math.max(1, Math.round((img.height || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  return {
    id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    createdAt: new Date().toISOString(),
  };
}
