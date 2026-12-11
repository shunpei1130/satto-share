const MAX_FILE_BYTES = 4_000_000;
const HEIF_TYPE = /^image\/hei[cf](?:-sequence)?$/i;
const HEIF_NAME = /\.hei[cf]s?$/i;
const PHOTO_TYPE = /^image\/(?:jpeg|png|webp|avif)$/i;
const PHOTO_NAME = /\.(?:jpe?g|png|webp|avif)$/i;

export async function prepareFile(file, onProcessing) {
  const isHeif = HEIF_TYPE.test(file.type) || HEIF_NAME.test(file.name);
  if (file.size <= MAX_FILE_BYTES && !isHeif) return { body: file, name: file.name };
  if (!isHeif && !PHOTO_TYPE.test(file.type) && !PHOTO_NAME.test(file.name)) {
    throw new Error('ファイルは4 MBまで送れます。');
  }

  onProcessing();
  // Some file pickers omit the media type even for a .heic photo.
  const source = isHeif && !HEIF_TYPE.test(file.type) ? file.slice(0, file.size, 'image/heic') : file;
  const url = URL.createObjectURL(source);
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      if (isHeif && file.size <= MAX_FILE_BYTES) return { body: file, name: file.name };
      throw new Error(isHeif
        ? 'このブラウザではHEIC写真を開けません。iOS 17以降のSafariで開くか、JPEGに変換してお試しください。'
        : '画像を開けませんでした。別の写真をお試しください。');
    }

    // Keep transparency when compressing screenshots and other non-JPEG images.
    const type = isHeif || file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name) ? 'image/jpeg' : 'image/webp';
    const context = canvas.getContext('2d');
    if (!context) throw new Error('このブラウザでは画像を圧縮できません。');
    for (const longestEdge of [2400, 1600, 1000, 640]) {
      const scale = Math.min(1, longestEdge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const body = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
      if (body?.size && body.size <= MAX_FILE_BYTES) {
        const extension = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' }[body.type];
        const stem = Array.from(file.name.replace(/\.[^.]+$/, '')).slice(0, 60).join('') || 'photo';
        return { body, name: `${stem}.${extension}` };
      }
    }
    throw new Error('画像を4 MB以下に圧縮できませんでした。');
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
  }
}
