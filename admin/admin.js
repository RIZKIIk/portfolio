import { createSupabaseClient } from '../scripts/services/supabase-client.js';
import { createAdminRepository } from './scripts/services/admin-repository.js';
import { optimizeProjectThumbnail } from './scripts/services/image-processing.js';
import { validateImageFile } from './scripts/services/file-validation.js';
import { filterProjects, renderProjectList } from './scripts/features/project-list.js';
import { initializeSiteSettings } from './scripts/features/site-settings.js';
import { initializeAdminAuthentication } from './scripts/features/authentication.js';

(() => {
  const config = window.PORTFOLIO_CONFIG || {};
  const adminEmail = (config.adminEmail || '').trim().toLowerCase();
  const hasCredentials = Boolean(config.supabaseUrl && config.supabaseAnonKey && config.adminEmail);
  const setupNotice = document.querySelector('#setup-notice');
  const authView = document.querySelector('#auth-view');
  const projectForm = document.querySelector('#project-form');
  const projectList = document.querySelector('#project-list');
  const formStatus = document.querySelector('#form-status');
  const authStatus = document.querySelector('#auth-status');
  const formTitle = document.querySelector('#form-title');
  const submitLabel = document.querySelector('#submit-label');
  const cancelEdit = document.querySelector('#cancel-edit');
  const importLegacyButton = document.querySelector('#import-legacy-projects');
  const projectSearch = document.querySelector('#project-search');
  const projectFilter = document.querySelector('#project-filter');
  const projectPreview = document.querySelector('#project-preview');
  const projectImageUrl = document.querySelector('#project-image');
  const projectImageFile = document.querySelector('#project-image-file');
  const imageFileName = document.querySelector('#image-file-name');
  const imageUploadStatus = document.querySelector('#image-upload-status');
  const previewMedia = document.querySelector('#project-preview .preview-media');
  const previewStatus = document.querySelector('#preview-status');
  const previewTitle = document.querySelector('#preview-title');
  const previewDescription = document.querySelector('#preview-description');
  const previewChips = document.querySelector('#preview-chips');
  const previewLinks = document.querySelector('#preview-links');
  const projectCrop = {
    tools: document.querySelector('#project-crop-tools'),
    zoom: document.querySelector('#project-crop-zoom'),
    x: document.querySelector('#project-crop-x'),
    y: document.querySelector('#project-crop-y')
  };
  const projectSubmitButton = projectForm.querySelector('[type="submit"]');
  const storageBucket = 'portfolio-project-images';
  const maxSourceImageBytes = 10 * 1024 * 1024;
  const maxStoredImageBytes = 3 * 1024 * 1024;
  const maxVideoBytes = 50 * 1024 * 1024;
  let allProjects = [];
  let repository;
  let siteSettingsController;
  let previewObjectUrl = '';

  const legacyProjects = [
    { title: 'Movie Database App', description: 'Website katalog film modern dengan pencarian, filter, detail film, dan tema gelap/terang.', image_url: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?w=500&q=80', tech_stack: ['React', 'TypeScript', 'Vite', 'TMDB'], demo_url: 'https://movie-rizz.vercel.app', github_url: null, published: true },
    { title: 'Website Portfolio', description: 'Desain web responsif modern menggunakan HTML, CSS, dan JS murni.', image_url: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=500&q=80', tech_stack: ['UI/UX', 'Responsive', 'Animation'], demo_url: 'https://rizz-portfolio.vercel.app/', github_url: 'https://github.com/RIZKIIk/portfolio', published: true },
    { title: 'Money Tracker', description: 'Aplikasi pelacakan pengeluaran dan pemasukan dengan fitur grafik dan laporan bulanan.', image_url: 'https://pencatat-keuangan-omega.vercel.app/media/icon.png', tech_stack: ['Logic', 'HTML', 'CSS', 'JavaScript'], demo_url: 'https://pencatat-keuangan-omega.vercel.app/', github_url: null, published: true }
  ];

  const setStatus = (element, message, isError = false) => {
    if (!element) return;
    element.textContent = message;
    element.dataset.error = String(isError);
  };

  const fields = () => ({
    id: document.querySelector('#project-id').value,
    title: document.querySelector('#project-title').value.trim(),
    description: document.querySelector('#project-description').value.trim(),
    image_url: projectImageUrl.value.trim(),
    tech_stack: document.querySelector('#project-tech').value.split(',').map((tag) => tag.trim()).filter(Boolean),
    demo_url: document.querySelector('#project-demo').value.trim() || null,
    github_url: document.querySelector('#project-github').value.trim() || null,
    published: document.querySelector('#project-published').checked
  });

  const normalizeHttpsUrl = (value) => {
    try {
      const url = new URL(String(value).trim());
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      return url.href;
    } catch {
      return '';
    }
  };

  const clearSelectedImage = (clearFile = true) => {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = '';
    if (clearFile) projectImageFile.value = '';
    projectCrop.tools.hidden = true;
    projectCrop.zoom.value = '1';
    projectCrop.x.value = '50';
    projectCrop.y.value = '50';
    imageFileName.textContent = 'Belum ada gambar dipilih';
    setStatus(imageUploadStatus, '');
  };

  const createStoragePath = (folder = 'projects', extension = 'webp') => {
    if (crypto.randomUUID) return `${folder}/${crypto.randomUUID()}.${extension}`;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return `${folder}/${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}.${extension}`;
  };

  const uploadProjectImage = async (file) => {
    const image = await optimizeProjectThumbnail(file, {
      zoom: projectCrop.zoom.value,
      x: projectCrop.x.value,
      y: projectCrop.y.value
    }, maxSourceImageBytes, maxStoredImageBytes);
    const path = createStoragePath();
    const { error } = await repository.uploadAsset(path, image, {
      cacheControl: '31536000',
      contentType: 'image/webp',
      upsert: false
    });
    if (error) {
      const message = String(error.message || '').toLowerCase();
      if (message.includes('bucket not found')) {
        throw new Error('Bucket gambar belum dibuat. Jalankan SQL upload gambar dari admin/README.md.');
      }
      if (message.includes('row-level security') || message.includes('policy')) {
        throw new Error('Upload ditolak oleh policy Storage. Jalankan policy bucket dari admin/README.md.');
      }
      throw error;
    }
    return { path, url: repository.getAssetUrl(path) };
  };

  const removeManagedAsset = async (assetUrl) => {
    try {
      const { error } = await repository.removeManagedAsset(assetUrl);
      if (error) console.warn('Aset lama tidak dapat dihapus dari Storage.');
    } catch {
      console.warn('Aset lama tidak dapat dihapus dari Storage.');
    }
  };

  const removeUploadedAssets = async (paths) => {
    if (!paths.length) return;
    try {
      const { error } = await repository.removeAssets(paths);
      if (error) console.warn('Aset baru yang gagal disimpan tidak dapat dibersihkan.');
    } catch {
      console.warn('Aset baru yang gagal disimpan tidak dapat dibersihkan.');
    }
  };

  const resetForm = () => {
    clearSelectedImage();
    projectForm.reset();
    document.querySelector('#project-id').value = '';
    document.querySelector('#project-published').checked = true;
    formTitle.textContent = 'Tambah proyek';
    submitLabel.textContent = 'Simpan proyek';
    cancelEdit.hidden = true;
    setStatus(formStatus, '');
    updatePreview();
  };

  const fillForm = (project) => {
    clearSelectedImage();
    document.querySelector('#project-id').value = project.id;
    document.querySelector('#project-title').value = project.title;
    document.querySelector('#project-description').value = project.description;
    projectImageUrl.value = project.image_url || '';
    document.querySelector('#project-tech').value = (project.tech_stack || []).join(', ');
    document.querySelector('#project-demo').value = project.demo_url || '';
    document.querySelector('#project-github').value = project.github_url || '';
    document.querySelector('#project-published').checked = project.published;
    formTitle.textContent = 'Edit project';
    submitLabel.textContent = 'Simpan perubahan';
    cancelEdit.hidden = false;
    updatePreview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  projectImageFile.addEventListener('change', () => {
    const file = projectImageFile.files?.[0];
    clearSelectedImage(false);
    if (!file) {
      updatePreview();
      return;
    }
    try {
      validateImageFile(file, maxSourceImageBytes);
    } catch (error) {
      projectImageFile.value = '';
      setStatus(imageUploadStatus, error.message, true);
      updatePreview();
      return;
    }
    imageFileName.textContent = `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB`;
    previewObjectUrl = URL.createObjectURL(file);
    projectCrop.tools.hidden = false;
    setStatus(imageUploadStatus, 'Gambar siap dioptimalkan saat disimpan.');
    updatePreview();
  });

  const updatePreview = () => {
    const project = fields();
    const imageUrl = previewObjectUrl || normalizeHttpsUrl(project.image_url);
    previewStatus.textContent = project.published ? 'Akan ditayangkan' : 'Draft';
    previewTitle.textContent = project.title || 'Nama proyek Anda';
    previewDescription.textContent = project.description || 'Isi form untuk melihat preview project.';
    previewMedia.hidden = !imageUrl;
    previewMedia.referrerPolicy = 'no-referrer';
    previewMedia.style.transform = previewObjectUrl ? `scale(${projectCrop.zoom.value})` : '';
    previewMedia.style.objectPosition = previewObjectUrl ? `${projectCrop.x.value}% ${projectCrop.y.value}%` : 'center';
    projectPreview.classList.toggle('has-image', Boolean(imageUrl));
    if (imageUrl && previewMedia.getAttribute('src') !== imageUrl) previewMedia.src = imageUrl;
    if (!imageUrl) previewMedia.removeAttribute('src');
    previewChips.replaceChildren(...project.tech_stack.slice(0, 12).map((tag) => {
      const chip = document.createElement('span');
      chip.textContent = tag;
      return chip;
    }));
    previewLinks.replaceChildren(...[
      project.demo_url && normalizeHttpsUrl(project.demo_url) ? 'Demo tersedia' : '',
      project.github_url && normalizeHttpsUrl(project.github_url) ? 'GitHub tersedia' : ''
    ].filter(Boolean).map((label) => {
      const linkHint = document.createElement('span');
      linkHint.textContent = label;
      return linkHint;
    }));
  };

  const filteredProjects = () => {
    return filterProjects(allProjects, projectSearch.value, projectFilter.value);
  };

  const loadProjects = async () => {
    try {
      const { data, error } = await repository.listProjects();
      if (error) {
        setStatus(formStatus, error.message, true);
        return;
      }
      allProjects = Array.isArray(data) ? data : [];
      renderProjectList(projectList, filteredProjects(), normalizeHttpsUrl);
    } catch {
      setStatus(formStatus, 'Daftar proyek belum dapat dimuat. Periksa koneksi lalu coba lagi.', true);
    }
  };

  const importLegacyProjects = async () => {
    importLegacyButton.disabled = true;
    const originalLabel = importLegacyButton.textContent;
    importLegacyButton.textContent = 'Mengimpor…';
    try {
      const { data: existing, error: readError } = await repository.listProjectTitles();
      if (readError) {
        setStatus(formStatus, readError.message, true);
      } else {
        const existingTitles = new Set((existing || []).map((project) => String(project.title || '').toLowerCase()));
        const missing = legacyProjects.filter((project) => !existingTitles.has(project.title.toLowerCase()));
        if (!missing.length) {
          setStatus(formStatus, 'Semua proyek lama sudah ada di database.');
        } else {
          const { error } = await repository.insertProjects(missing);
          if (error) setStatus(formStatus, error.message, true);
          else setStatus(formStatus, `${missing.length} proyek lama berhasil diimpor.`);
        }
        await loadProjects();
      }
    } catch {
      setStatus(formStatus, 'Impor belum berhasil. Periksa koneksi lalu coba lagi.', true);
    } finally {
      importLegacyButton.disabled = false;
      importLegacyButton.textContent = originalLabel;
    }
  };

  if (!hasCredentials) {
    setupNotice.hidden = false;
  } else {
    createSupabaseClient(config).then((supabaseClient) => {
      if (!supabaseClient) {
        authView.hidden = false;
        setStatus(authStatus, 'Layanan autentikasi belum termuat. Periksa koneksi lalu muat ulang halaman.', true);
        return;
      }
      repository = createAdminRepository(supabaseClient, storageBucket, config.supabaseUrl);
      siteSettingsController = initializeSiteSettings({
        repository,
        createStoragePath,
        normalizeHttpsUrl,
        maxSourceImageBytes,
        maxStoredImageBytes,
        maxVideoBytes
      });
      initializeProjectManagement();
      initializeAdminAuthentication({
        client: supabaseClient,
        adminEmail,
        config,
        onAuthenticated: () => {
          loadProjects();
          siteSettingsController.load();
        },
        onSignedOut: () => {
          allProjects = [];
          projectList.replaceChildren();
          resetForm();
          setStatus(formStatus, '');
        }
      });
    }).catch((error) => {
      authView.hidden = false;
      setStatus(authStatus, 'Layanan autentikasi belum termuat. Periksa koneksi lalu muat ulang halaman.', true);
      console.error('Inisialisasi dashboard admin gagal:', error);
    });
  }

  function initializeProjectManagement() {
    projectForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const project = fields();
      const selectedFile = projectImageFile.files?.[0];
      const imageUrl = normalizeHttpsUrl(project.image_url);
      const demoUrl = project.demo_url ? normalizeHttpsUrl(project.demo_url) : '';
      const githubUrl = project.github_url ? normalizeHttpsUrl(project.github_url) : '';
      if (!selectedFile && !imageUrl) {
        setStatus(formStatus, 'Pilih gambar dari perangkat atau isi URL gambar HTTPS.', true);
        return;
      }
      if ((project.demo_url && !demoUrl) || (project.github_url && !githubUrl)) {
        setStatus(formStatus, 'URL demo dan GitHub harus menggunakan HTTPS tanpa kredensial.', true);
        return;
      }
      if (project.title.length > 90 || project.description.length > 600 || project.tech_stack.length > 12 || project.tech_stack.some((tag) => tag.length > 32)) {
        setStatus(formStatus, 'Batas konten: nama 90 karakter, deskripsi 600, dan maksimal 12 teknologi (32 karakter per tag).', true);
        return;
      }
      const duplicate = allProjects.some((item) => item.title.toLowerCase() === project.title.toLowerCase() && item.id !== project.id);
      if (duplicate) {
        setStatus(formStatus, 'Nama proyek tersebut sudah ada. Gunakan nama yang berbeda.', true);
        return;
      }
      const submitButton = projectSubmitButton;
      const originalLabel = submitLabel.textContent;
      const previousImageUrl = allProjects.find((item) => item.id === project.id)?.image_url || '';
      let uploadedImage = null;
      let databaseSaved = false;
      submitButton.disabled = true;
      cancelEdit.disabled = true;
      submitLabel.textContent = 'Menyimpan…';
      try {
        if (selectedFile) {
          setStatus(imageUploadStatus, 'Mengoptimalkan dan mengunggah gambar…');
          uploadedImage = await uploadProjectImage(selectedFile);
          project.image_url = uploadedImage.url;
        } else {
          project.image_url = imageUrl;
        }
        project.demo_url = demoUrl || null;
        project.github_url = githubUrl || null;
        const payload = {
          title: project.title,
          description: project.description,
          image_url: project.image_url,
          tech_stack: project.tech_stack,
          demo_url: project.demo_url,
          github_url: project.github_url,
          published: project.published
        };
        const { error } = await repository.saveProject(payload, project.id);
        if (error) {
          if (uploadedImage) await removeUploadedAssets([uploadedImage.path]);
          setStatus(formStatus, error.message, true);
          return;
        }
        databaseSaved = true;
        if (previousImageUrl && project.image_url !== previousImageUrl) await removeManagedAsset(previousImageUrl);
        const successMessage = project.id ? 'Proyek berhasil diperbarui.' : 'Proyek berhasil ditambahkan.';
        resetForm();
        setStatus(formStatus, successMessage);
        await loadProjects();
      } catch (error) {
        if (uploadedImage && !databaseSaved) await removeUploadedAssets([uploadedImage.path]);
        const message = error?.message || 'Periksa koneksi dan konfigurasi upload gambar di admin/README.md.';
        setStatus(formStatus, message, true);
      } finally {
        submitButton.disabled = false;
        cancelEdit.disabled = false;
        submitLabel.textContent = databaseSaved ? 'Simpan proyek' : originalLabel;
      }
    });

    projectList.addEventListener('click', async (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const action = target?.closest('button[data-edit], button[data-delete]');
      if (!action || !projectList.contains(action)) return;
      const editId = action.dataset.edit;
      const deleteId = action.dataset.delete;
      try {
        if (editId) {
          const { data, error } = await repository.findProjectById(editId);
          if (error) setStatus(formStatus, error.message, true);
          else if (data) fillForm(data);
        }
        if (deleteId && window.confirm('Hapus proyek ini?')) {
          const { error } = await repository.deleteProject(deleteId);
          if (error) setStatus(formStatus, error.message, true);
          else {
            const deletedProject = allProjects.find((project) => String(project.id) === String(deleteId));
            if (deletedProject?.image_url) await removeManagedAsset(deletedProject.image_url);
            await loadProjects();
          }
        }
      } catch {
        setStatus(formStatus, 'Operasi proyek belum berhasil. Periksa koneksi lalu coba lagi.', true);
      }
    });

    document.querySelector('#refresh-projects').addEventListener('click', loadProjects);
    importLegacyButton.addEventListener('click', importLegacyProjects);
    cancelEdit.addEventListener('click', resetForm);
    projectSearch.addEventListener('input', () => {
      renderProjectList(projectList, filteredProjects(), normalizeHttpsUrl);
    });
    projectFilter.addEventListener('change', () => {
      renderProjectList(projectList, filteredProjects(), normalizeHttpsUrl);
    });
    ['zoom', 'x', 'y'].forEach((control) => projectCrop[control].addEventListener('input', updatePreview));
    ['project-title', 'project-description', 'project-image', 'project-tech', 'project-demo', 'project-github', 'project-published'].forEach((id) => document.querySelector(`#${id}`).addEventListener('input', updatePreview));
    previewMedia.addEventListener('error', () => {
      previewMedia.hidden = true;
      projectPreview.classList.remove('has-image');
    });
    updatePreview();
  }
})();
