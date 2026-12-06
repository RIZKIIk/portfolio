const PROJECT_FIELDS = 'id,title,description,image_url,tech_stack,demo_url,github_url,published,created_at';
const EDITABLE_PROJECT_FIELDS = 'id,title,description,image_url,tech_stack,demo_url,github_url,published';
const SITE_SETTINGS_FIELDS = 'profile_image_url,background_image_url,background_video_url';

/**
 * Membungkus operasi database dan Storage yang dipakai dashboard admin.
 *
 * @param {object} client Client Supabase yang sudah terautentikasi.
 * @param {string} storageBucket Nama bucket Storage aset portofolio.
 * @returns {object} Operasi data admin dengan bentuk hasil Supabase.
 */
export function createAdminRepository(client, storageBucket, supabaseUrl) {
    const managedAssetPath = (assetUrl) => {
        try {
            const url = new URL(assetUrl);
            const supabaseOrigin = new URL(supabaseUrl).origin;
            const prefix = `/storage/v1/object/public/${storageBucket}/`;
            if (url.origin !== supabaseOrigin || url.username || url.password || !url.pathname.startsWith(prefix)) return '';
            const path = decodeURIComponent(url.pathname.slice(prefix.length));
            const uuid = '(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{32})';
            return new RegExp(`^(?:projects/${uuid}\\.webp|settings/${uuid}\\.(?:webp|mp4))$`, 'i').test(path)
                ? path
                : '';
        } catch {
            return '';
        }
    };

    return {
        listProjects() {
            return client.from('projects')
                .select(PROJECT_FIELDS)
                .order('created_at', { ascending: false });
        },

        listProjectTitles() {
            return client.from('projects').select('title');
        },

        findProjectById(projectId) {
            return client.from('projects')
                .select(EDITABLE_PROJECT_FIELDS)
                .eq('id', projectId)
                .single();
        },

        insertProjects(projects) {
            return client.from('projects').insert(projects);
        },

        saveProject(project, projectId) {
            const query = projectId
                ? client.from('projects').update(project).eq('id', projectId)
                : client.from('projects').insert(project);
            return query;
        },

        deleteProject(projectId) {
            return client.from('projects').delete().eq('id', projectId);
        },

        getSiteSettings() {
            return client.from('site_settings')
                .select(SITE_SETTINGS_FIELDS)
                .eq('id', 'main')
                .maybeSingle();
        },

        saveSiteSettings(settings) {
            return client.from('site_settings').upsert(settings, { onConflict: 'id' });
        },

        uploadAsset(path, file, options) {
            return client.storage.from(storageBucket).upload(path, file, options);
        },

        getAssetUrl(path) {
            return client.storage.from(storageBucket).getPublicUrl(path).data.publicUrl;
        },

        removeAssets(paths) {
            return client.storage.from(storageBucket).remove(paths);
        },

        async removeManagedAsset(assetUrl) {
            const path = managedAssetPath(assetUrl);
            if (!path) return { data: [], error: null };

            const managedUrlPrefix = `${new URL(supabaseUrl).origin}/storage/v1/object/public/${storageBucket}/${path}`;
            const referenceFields = [
                ['projects', 'image_url'],
                ['site_settings', 'profile_image_url'],
                ['site_settings', 'background_image_url'],
                ['site_settings', 'background_video_url']
            ];
            const references = await Promise.all(referenceFields.map(([table, column]) => (
                client.from(table).select(column).like(column, `${managedUrlPrefix}%`)
            )));
            const referenceError = references.find((result) => result.error)?.error;
            if (referenceError) return { data: null, error: referenceError };

            const stillReferenced = references.some((result, index) => {
                const column = referenceFields[index][1];
                return result.data?.some((row) => managedAssetPath(row[column]) === path);
            });
            if (stillReferenced) return { data: [], error: null, skipped: true };

            return client.storage.from(storageBucket).remove([path]);
        }
    };
}
