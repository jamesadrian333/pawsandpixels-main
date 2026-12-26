/**
 * Pet photo upload helper.
 *   const url = await PetPhoto.upload(file);   // -> "/pawsandpixels/uploads/pets/pet_xxx.jpg"
 * Big photos (e.g. from a phone) are shrunk to APP_CONFIG.photoMaxSide pixels before uploading.
 */
const PetPhoto = {
  // Resize to a JPEG blob; GIFs and small images are sent as they are
  async shrink(file) {
    if (file.type === 'image/gif') return file;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('This file could not be read as an image.'));
        i.src = url;
      });
      const scale = Math.min(1, APP_CONFIG.photoMaxSide / Math.max(img.width, img.height));
      if (scale === 1 && file.size < 1024 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width  = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';                       // transparent PNGs get a white background
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    } finally {
      URL.revokeObjectURL(url);
    }
  },

  async upload(file) {
    const blob = await this.shrink(file);
    const form = new FormData();
    const name = blob === file ? file.name : file.name.replace(/\.\w+$/, '') + '.jpg';
    form.append('image', blob, name);
    // No Content-Type here: the browser adds it, with the form's boundary
    const res = await fetch(`${API.BASE_URL}/upload-pet-image.php`, {
      method: 'POST', body: form, headers: { 'Authorization': 'Bearer ' + Auth.getToken() }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status !== 200) throw new Error(data.message || `Upload failed (${res.status})`);
    return data.data.imageUrl;
  }
};
