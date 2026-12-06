import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { File } from 'node:buffer';

import { escapeHtml, safeHttpUrl, safeHttpsUrl } from '../scripts/core/helpers.js';
import { filterProjects } from '../admin/scripts/features/project-list.js';
import { validateImageFile, validateVideoFile } from '../admin/scripts/services/file-validation.js';
import { createAdminRepository } from '../admin/scripts/services/admin-repository.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = { location: { href: 'https://portfolio.test/projects/' } };

const walk = (directory) => readdirSync(directory).flatMap((name) => {
    const entry = path.join(directory, name);
    if (statSync(entry).isDirectory()) return walk(entry);
    return [entry];
});

const assertLocalFile = (sourceFile, value) => {
    const url = value.trim();
    if (!url || url.startsWith('#') || url.startsWith('//')
        || /^(?:[a-z][a-z\d+.-]*:)/i.test(url)) return;

    const pathname = decodeURIComponent(url.split(/[?#]/, 1)[0]);
    if (!pathname) return;
    const target = pathname.startsWith('/')
        ? path.resolve(root, `.${pathname}`)
        : path.resolve(root, path.dirname(path.relative(root, sourceFile)), pathname);
    assert.ok(statSync(target).isFile(), `${path.relative(root, sourceFile)} references missing ${url}`);
};

test('shared escaping and URL helpers reject unsafe schemes', () => {
    assert.equal(escapeHtml(`<script a="'">&</script>`), '&lt;script a=&quot;&#39;&quot;&gt;&amp;&lt;/script&gt;');
    assert.equal(safeHttpUrl('javascript:alert(1)'), '');
    assert.equal(safeHttpUrl('https://user:pass@example.test/path'), '');
    assert.equal(safeHttpsUrl('http://example.test/image.jpg'), '');
    assert.equal(safeHttpsUrl('https://example.test/image.jpg'), 'https://example.test/image.jpg');
});

test('project filters handle missing and malformed technology data', () => {
    const projects = [
        { title: 'Movie catalog', tech_stack: ['React', 'TypeScript'], published: true },
        { title: 'Budget tracker', tech_stack: 'JavaScript', published: false },
        { title: 'Portfolio', published: true }
    ];
    assert.deepEqual(filterProjects(projects, 'TYPE', 'all'), [projects[0]]);
    assert.deepEqual(filterProjects(projects, 'budget', 'draft'), [projects[1]]);
    assert.equal(filterProjects(projects, '', 'all').length, 3);
    assert.deepEqual(filterProjects(null, null, 'all'), []);
});

test('image upload checks MIME, extension, and source size', () => {
    const valid = new File([Uint8Array.of(1, 2, 3)], 'profile.webp', { type: 'image/webp' });
    assert.doesNotThrow(() => validateImageFile(valid, 10));
    assert.throws(() => validateImageFile(
        new File([Uint8Array.of(1)], 'profile.jpg', { type: 'image/png' }), 10
    ), /ekstensi yang sesuai/);
    assert.throws(() => validateImageFile(
        new File([Uint8Array.of(1, 2)], 'large.png', { type: 'image/png' }), 1
    ), /maksimal/);
});

test('video upload checks MIME, extension, size, and MP4 signature', async () => {
    const valid = new File([
        Uint8Array.of(0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109)
    ], 'background.mp4', { type: 'video/mp4' });
    await assert.doesNotReject(validateVideoFile(valid, 32));
    await assert.rejects(validateVideoFile(
        new File([Uint8Array.of(0, 0, 0, 16, 110, 111, 112, 101)], 'background.mp4', { type: 'video/mp4' }),
        32
    ), /signature MP4/);
    await assert.rejects(validateVideoFile(valid, 8), /maksimal 50 MB/);
    await assert.rejects(validateVideoFile(
        new File([Uint8Array.of(1)], 'background.mov', { type: 'video/mp4' }),
        32
    ), /format MP4/);
});

test('storage cleanup removes only URLs inside the managed bucket and path format', async () => {
    const removedPaths = [];
    const referencedUrls = new Set();
    let referenceQueryError = null;
    const client = {
        from(table) {
            let column = '';
            let prefix = '';
            return {
                select(selectedColumn) { column = selectedColumn; return this; },
                like(selectedColumn, pattern) { column = selectedColumn; prefix = pattern.slice(0, -1); return this; },
                then(resolve) {
                    const result = referenceQueryError
                        ? { data: null, error: referenceQueryError }
                        : {
                            data: [...referencedUrls]
                            .filter((url) => url.startsWith(prefix))
                            .map((url) => ({ [column]: url })),
                            error: null
                        };
                    return Promise.resolve(result).then(resolve);
                }
            };
        },
        storage: {
            from(bucket) {
                assert.equal(bucket, 'portfolio-project-images');
                return { remove: async (paths) => {
                    removedPaths.push(...paths);
                    return { data: paths, error: null };
                } };
            }
        }
    };
    const repository = createAdminRepository(
        client,
        'portfolio-project-images',
        'https://project.supabase.co'
    );
    const id = '123e4567-e89b-12d3-a456-426614174000';
    const managedUrl = `https://project.supabase.co/storage/v1/object/public/portfolio-project-images/projects/${id}.webp`;
    await repository.removeManagedAsset(managedUrl);
    referencedUrls.add(`${managedUrl}?width=300`);
    await repository.removeManagedAsset(managedUrl);
    await repository.removeManagedAsset(`https://attacker.test/storage/v1/object/public/portfolio-project-images/projects/${id}.webp`);
    await repository.removeManagedAsset(`https://project.supabase.co/storage/v1/object/public/portfolio-project-images/projects/../../other.webp`);
    assert.deepEqual(removedPaths, [`projects/${id}.webp`]);

    referencedUrls.clear();
    referenceQueryError = new Error('database unavailable');
    const { error } = await repository.removeManagedAsset(managedUrl);
    assert.equal(error, referenceQueryError);
    assert.deepEqual(removedPaths, [`projects/${id}.webp`]);
});

test('local HTML, CSS, module imports, and runtime media paths resolve', () => {
    const projectFiles = walk(root).filter((file) => !file.includes(`${path.sep}.git${path.sep}`));
    const htmlFiles = projectFiles.filter((file) => file.endsWith('.html'));
    const cssFiles = projectFiles.filter((file) => file.endsWith('.css'));
    const jsFiles = projectFiles.filter((file) => file.endsWith('.js'));

    for (const file of htmlFiles) {
        const source = readFileSync(file, 'utf8');
        for (const match of source.matchAll(/\b(?:src|href|poster|data-src)\s*=\s*(["'])(.*?)\1/gi)) {
            assertLocalFile(file, match[2]);
        }
        const ids = [...source.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)].map((match) => match[2]);
        assert.equal(new Set(ids).size, ids.length, `${path.relative(root, file)} has duplicate IDs`);
        for (const match of source.matchAll(/<script\s+type=["']application\/ld\+json["']\s*>([\s\S]*?)<\/script>/gi)) {
            assert.doesNotThrow(() => JSON.parse(match[1]), `${path.relative(root, file)} has invalid JSON-LD`);
        }
    }

    for (const file of cssFiles) {
        const source = readFileSync(file, 'utf8');
        for (const match of source.matchAll(/url\(\s*(?:(["'])(.*?)\1|([^)]*))\s*\)/gi)) {
            assertLocalFile(file, match[2] ?? match[3]);
        }
    }

    for (const file of jsFiles) {
        const source = readFileSync(file, 'utf8');
        const imports = [
            ...[...source.matchAll(/\bfrom\s*["']([^"']+)["']/g)].map((match) => match[1]),
            ...[...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1])
        ];
        for (const specifier of imports) {
            if (!specifier.startsWith('.')) continue;
            const target = path.resolve(path.dirname(file), specifier);
            assert.ok(statSync(target).isFile(), `${path.relative(root, file)} imports missing ${specifier}`);
        }
        for (const match of source.matchAll(/["']((?:\.\.?\/)?media\/[^"']+)["']/g)) {
            const pageRoot = path.relative(root, file).split(path.sep)[0];
            const pageFile = pageRoot === 'admin'
                ? path.join(root, 'admin/index.html')
                : pageRoot === 'cv'
                    ? path.join(root, 'cv/cv.html')
                    : path.join(root, 'index.html');
            assertLocalFile(pageFile, match[1]);
        }
    }
});
