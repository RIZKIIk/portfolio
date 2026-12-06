const IMAGE_TYPES = new Map([
    ['image/jpeg', new Set(['jpg', 'jpeg'])],
    ['image/png', new Set(['png'])],
    ['image/webp', new Set(['webp'])]
]);

const getExtension = (file) => {
    const name = typeof file?.name === 'string' ? file.name : '';
    const separator = name.lastIndexOf('.');
    return separator < 0 ? '' : name.slice(separator + 1).toLowerCase();
};

/** Validate the selected image's declared MIME type, extension, and source size. */
export function validateImageFile(file, maxBytes) {
    const extensions = IMAGE_TYPES.get(String(file?.type || '').toLowerCase());
    if (!extensions || !extensions.has(getExtension(file))) {
        throw new Error('Pilih gambar JPG, PNG, atau WebP dengan ekstensi yang sesuai.');
    }
    if (!Number.isFinite(file.size) || file.size > maxBytes) {
        const maxSizeInMegabytes = maxBytes / (1024 * 1024);
        throw new Error(`Ukuran gambar maksimal ${maxSizeInMegabytes} MB.`);
    }
}

/** Check the MP4 container signature after validating its declared type and size. */
export async function validateVideoFile(file, maxBytes) {
    if (String(file?.type || '').toLowerCase() !== 'video/mp4' || getExtension(file) !== 'mp4') {
        throw new Error('Video latar harus berformat MP4.');
    }
    if (!Number.isFinite(file.size) || file.size > maxBytes) {
        throw new Error('Ukuran video maksimal 50 MB.');
    }

    let signature;
    try {
        signature = new Uint8Array(await file.slice(4, 8).arrayBuffer());
    } catch {
        throw new Error('File video tidak dapat dibaca.');
    }
    if (signature.length !== 4 || String.fromCharCode(...signature) !== 'ftyp') {
        throw new Error('File tidak memiliki signature MP4 yang valid.');
    }
}
