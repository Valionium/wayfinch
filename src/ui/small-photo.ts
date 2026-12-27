// Redraw only the pixels. The original, its file name and its location tags stay on the source device.
export async function smallPhoto(file: File, maxLength: number, widths = [1120, 880, 640, 480]) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 25 * 1024 * 1024) throw Error();
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw Error();
    for (const width of widths) {
      const ratio = Math.min(1, width / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.78);
      if (data.startsWith('data:image/jpeg;') && data.length <= maxLength) return data;
    }
    throw Error();
  } finally { URL.revokeObjectURL(url); }
}
