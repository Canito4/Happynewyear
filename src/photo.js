const MAX_SIDE = 1100;
const MAX_CHARS = 350_000; // unos 260 KB por foto

/** Reduce una foto del móvil a un JPEG ligero que cabe en la base de datos gratuita. */
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('No puedo abrir esa foto. Prueba con una en JPG o PNG, o con una captura de pantalla.');
    });
    let side = MAX_SIDE;
    let quality = 0.8;
    for (;;) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= MAX_CHARS) return data;
      side *= 0.8;
      quality = Math.max(0.6, quality - 0.1);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
