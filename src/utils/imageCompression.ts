export function compressImageFile(
  file: File,
  maxWidth: number,
  quality: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Kompres foto banner: lebar maksimal 800px, format JPEG kualitas 0.7
 * agar aman dan ringan disimpan di Firebase Firestore.
 */
export function compressBannerImage(file: File): Promise<string> {
  return compressImageFile(file, 800, 0.7);
}

/**
 * Kompres foto produk: lebar maksimal 320px, format JPEG kualitas 0.75.
 */
export function compressProductImage(file: File): Promise<string> {
  return compressImageFile(file, 320, 0.75);
}

/**
 * Kompres gambar QRIS: lebar maksimal 600px, format JPEG kualitas 0.85
 * agar kode QR tetap tajam dipindai dan ringan di Firestore.
 */
export function compressQrisImage(file: File): Promise<string> {
  return compressImageFile(file, 600, 0.85);
}

/**
 * Kompres bukti transfer / QRIS pelanggan: lebar maksimal 720px, format JPEG kualitas 0.7
 * agar tetap terbaca jelas oleh kasir dan ringan disimpan di Firestore.
 */
export function compressPaymentProofImage(file: File): Promise<string> {
  return compressImageFile(file, 720, 0.7);
}
