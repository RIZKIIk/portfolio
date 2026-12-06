import { optimizeImage, optimizeProfileImage } from '../services/image-processing.js';
import { validateVideoFile } from '../services/file-validation.js';

const defaults = {
    profile: '../media/me.jpg',
    background: '../media/foto.jpg',
    video: ''
};

const setStatus = (element, message, isError = false) => {
    if (!element) return;
    element.textContent = message;
    element.dataset.error = String(isError);
};

/** Owns site asset previews, upload processing, and site_settings persistence. */
export function initializeSiteSettings({
    repository,
    createStoragePath,
    normalizeHttpsUrl,
    maxSourceImageBytes,
    maxStoredImageBytes,
    maxVideoBytes
}) {
    const form = document.querySelector('#site-settings-form');
    const status = document.querySelector('#site-settings-status');
    const saveButton = document.querySelector('#save-site-settings');
    const fields = {
        profile: {
            file: document.querySelector('#settings-profile-file'),
            url: document.querySelector('#settings-profile-url'),
            preview: document.querySelector('#settings-profile-preview'),
            cropTools: document.querySelector('#profile-crop-tools'),
            zoom: document.querySelector('#settings-profile-zoom'),
            x: document.querySelector('#settings-profile-x'),
            y: document.querySelector('#settings-profile-y'),
            type: 'image',
            crop: true
        },
        background: {
            file: document.querySelector('#settings-background-file'),
            url: document.querySelector('#settings-background-url'),
            preview: document.querySelector('#settings-background-preview'),
            type: 'image'
        },
        video: {
            file: document.querySelector('#settings-video-file'),
            url: document.querySelector('#settings-video-url'),
            preview: document.querySelector('#settings-video-preview'),
            type: 'video'
        }
    };
    const previewUrls = {};
    let persistedValues = { profile: '', background: '', video: '' };

    if (!form || !saveButton || !status) return { load: async () => {} };

    const updatePreview = (key, value = '') => {
        const field = fields[key];
        const source = value
            ? (value.startsWith('blob:') ? value : normalizeHttpsUrl(value))
            : defaults[key];

        if (field.type === 'video') {
            if (source) field.preview.src = source;
            else field.preview.removeAttribute('src');
            field.preview.load();
            return;
        }

        if (source) field.preview.src = source;
        else field.preview.removeAttribute('src');
        if (key === 'profile') updateProfileCropPreview();
    };

    const updateProfileCropPreview = () => {
        const profile = fields.profile;
        const hasFile = Boolean(profile.file.files?.length);
        profile.cropTools.hidden = !hasFile;
        profile.preview.style.transform = hasFile ? `scale(${profile.zoom.value})` : '';
        profile.preview.style.objectPosition = hasFile
            ? `${profile.x.value}% ${profile.y.value}%`
            : 'center';
    };

    const load = async () => {
        try {
            const { data, error } = await repository.getSiteSettings();
            if (error) {
                setStatus(status, 'Pengaturan belum dapat dimuat. Periksa SQL site_settings di admin/README.md.', true);
                return;
            }

            persistedValues = {
                profile: data?.profile_image_url || '',
                background: data?.background_image_url || '',
                video: data?.background_video_url || ''
            };
            Object.entries(persistedValues).forEach(([key, value]) => {
                fields[key].url.value = value;
                updatePreview(key, value);
            });
            setStatus(status, data
                ? 'Pengaturan website dimuat.'
                : 'Belum ada pengaturan tersimpan; aset bawaan sedang digunakan.');
        } catch {
            setStatus(status, 'Pengaturan belum dapat dimuat. Periksa koneksi lalu coba lagi.', true);
        }
    };

    const uploadAsset = async (file, field) => {
        let body;
        let extension;
        let contentType;

        if (field.type === 'video') {
            await validateVideoFile(file, maxVideoBytes);
            body = file;
            extension = 'mp4';
            contentType = 'video/mp4';
        } else {
            body = field.crop
                ? await optimizeProfileImage(file, {
                    zoom: field.zoom.value,
                    x: field.x.value,
                    y: field.y.value
                }, maxSourceImageBytes, maxStoredImageBytes)
                : await optimizeImage(file, maxSourceImageBytes, maxStoredImageBytes);
            extension = 'webp';
            contentType = 'image/webp';
        }

        const path = createStoragePath('settings', extension);
        const { error } = await repository.uploadAsset(path, body, {
            cacheControl: '3600',
            contentType,
            upsert: false
        });
        if (error) throw error;
        return { path, url: repository.getAssetUrl(path) };
    };

    Object.entries(fields).forEach(([key, field]) => {
        field.file.addEventListener('change', () => {
            const file = field.file.files?.[0];
            if (previewUrls[key]) URL.revokeObjectURL(previewUrls[key]);
            previewUrls[key] = file ? URL.createObjectURL(file) : '';
            if (file) field.url.value = '';
            updatePreview(key, previewUrls[key] || field.url.value.trim());
        });
        field.url.addEventListener('input', () => {
            if (!field.file.files?.length && !field.url.value.trim()) updatePreview(key);
        });
        field.url.addEventListener('change', () => {
            if (!field.file.files?.length) updatePreview(key, field.url.value.trim());
        });
    });

    ['zoom', 'x', 'y'].forEach((control) => {
        fields.profile[control].addEventListener('input', updateProfileCropPreview);
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        saveButton.disabled = true;
        saveButton.textContent = 'Mengunggah dan menyimpan…';
        const uploadedPaths = [];
        let settingsSaved = false;

        try {
            const values = {};
            for (const [key, field] of Object.entries(fields)) {
                const file = field.file.files?.[0];
                const url = field.url.value.trim();
                if (file) {
                    const uploaded = await uploadAsset(file, field);
                    uploadedPaths.push(uploaded.path);
                    values[key] = uploaded.url;
                } else if (url) {
                    const validUrl = normalizeHttpsUrl(url);
                    if (!validUrl) {
                        throw new Error('Semua URL aset harus menggunakan HTTPS tanpa kredensial.');
                    }
                    if (field.type === 'video'
                        && !/\.mp4(?:$|[?#])/i.test(new URL(validUrl).pathname + new URL(validUrl).search)) {
                        throw new Error('URL video latar harus mengarah ke file MP4.');
                    }
                    values[key] = validUrl;
                } else {
                    values[key] = null;
                }
            }

            const { error } = await repository.saveSiteSettings({
                id: 'main',
                profile_image_url: values.profile,
                background_image_url: values.background,
                background_video_url: values.video,
                updated_at: new Date().toISOString()
            });
            if (error) throw error;
            settingsSaved = true;

            for (const key of Object.keys(fields)) {
                const previousUrl = persistedValues[key];
                const nextUrl = values[key] || '';
                if (previousUrl && previousUrl !== nextUrl) {
                    try {
                        const { error: removeError } = await repository.removeManagedAsset(previousUrl);
                        if (removeError) console.warn('Aset lama tidak dapat dihapus dari Storage.');
                    } catch {
                        console.warn('Aset lama tidak dapat dihapus dari Storage.');
                    }
                }
            }

            persistedValues = {
                profile: values.profile || '',
                background: values.background || '',
                video: values.video || ''
            };
            Object.entries(fields).forEach(([key, field]) => {
                field.url.value = values[key] || '';
                field.file.value = '';
                if (previewUrls[key]) URL.revokeObjectURL(previewUrls[key]);
                previewUrls[key] = '';
                if (key === 'profile') {
                    field.zoom.value = '1';
                    field.x.value = '50';
                    field.y.value = '50';
                }
                updatePreview(key, values[key] || '');
            });
            setStatus(status, 'Konfigurasi tersimpan. Perubahan tampil di website saat dimuat ulang.');
        } catch (error) {
            if (!settingsSaved && uploadedPaths.length) {
                try {
                    const { error: cleanupError } = await repository.removeAssets(uploadedPaths);
                    if (cleanupError) console.warn('Aset baru yang gagal disimpan tidak dapat dibersihkan.');
                } catch {
                    console.warn('Aset baru yang gagal disimpan tidak dapat dibersihkan.');
                }
            }
            const message = error?.message || 'Konfigurasi gagal disimpan. Periksa koneksi, Storage, dan SQL site_settings.';
            setStatus(status, message, true);
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = 'Simpan konfigurasi';
        }
    });

    window.addEventListener('pagehide', () => {
        Object.values(previewUrls).forEach((url) => {
            if (url) URL.revokeObjectURL(url);
        });
    }, { once: true });

    return { load };
}
