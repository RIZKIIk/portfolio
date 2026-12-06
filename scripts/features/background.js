import { readStorage, safeHttpsUrl, writeStorage } from '../core/helpers.js';

// Owns image/video selection, lazy video loading, and the related accessible controls.
export function initializeBackgroundControls() {
    const video = document.getElementById('bgVideo');
    const container = document.querySelector('.video-bg-container');
    const muteButton = document.getElementById('mute-toggle');
    const muteIcon = muteButton?.querySelector('i');
    const backgroundButton = document.getElementById('background-toggle');
    const backgroundIcon = backgroundButton?.querySelector('i');
    const image = container?.querySelector('.background-image');
    const videoSource = video?.querySelector('source[data-src]');
    let customVideoUrl = '';
    let videoFailed = false;

    const hasVideoSource = () => Boolean(video && (customVideoUrl || videoSource?.dataset.src));

    const updateBackgroundButton = () => {
        if (!backgroundButton) return;
        const isImageMode = container?.classList.contains('image-mode') ?? true;
        const canUseVideo = hasVideoSource() && !videoFailed;
        backgroundButton.disabled = isImageMode && !canUseVideo;
        backgroundButton.setAttribute(
            'aria-label',
            canUseVideo
                ? (isImageMode ? 'Gunakan video latar' : 'Gunakan gambar latar')
                : 'Video latar belum tersedia'
        );
        backgroundButton.title = canUseVideo ? '' : 'Video latar belum tersedia';
    };

    const setVideoSource = () => {
        if (!video) return false;
        const sourceUrl = customVideoUrl || videoSource?.dataset.src;
        if (!sourceUrl) return false;
        if (video.getAttribute('src') !== sourceUrl) {
            video.src = sourceUrl;
            video.load();
        }
        return true;
    };

    const updateMuteControl = (isVideo) => {
        if (!muteButton || !muteIcon || !video) return;
        muteButton.hidden = !isVideo;
        muteButton.setAttribute('aria-pressed', String(isVideo && !video.muted));
        muteButton.setAttribute('aria-label', video.muted ? 'Aktifkan suara video' : 'Bisukan suara video');
        muteIcon.classList.toggle('fa-volume-mute', video.muted);
        muteIcon.classList.toggle('fa-volume-up', !video.muted);
    };

    const setBackground = (useImage, persist = true) => {
        const showImage = useImage || !hasVideoSource() || videoFailed;
        container?.classList.toggle('image-mode', showImage);
        backgroundIcon?.classList.toggle('fa-image', !showImage);
        backgroundIcon?.classList.toggle('fa-video', showImage);

        if (video) {
            if (showImage) {
                video.muted = true;
                video.pause();
            } else {
                setVideoSource();
                video.play().catch(() => {});
            }
        }

        updateMuteControl(!showImage);
        updateBackgroundButton();
        if (persist) writeStorage('portfolio-background', showImage ? 'image' : 'video');
    };

    backgroundButton?.addEventListener('click', () => {
        setBackground(!container?.classList.contains('image-mode'));
    });

    video?.addEventListener('error', () => {
        videoFailed = true;
        setBackground(true);
    });

    muteButton?.addEventListener('click', () => {
        if (!video || container?.classList.contains('image-mode')) return;
        video.muted = !video.muted;
        updateMuteControl(true);
        if (!video.muted) video.play().catch(() => {});
    });

    // Respect a returning visitor's choice; image mode is the lightweight first-visit default.
    setBackground(readStorage('portfolio-background') !== 'video', false);

    return ({ imageUrl, videoUrl }) => {
        const safeImageUrl = safeHttpsUrl(imageUrl);
        if (image && safeImageUrl) {
            image.src = safeImageUrl;
            image.addEventListener('error', () => {
                image.src = 'media/foto.jpg';
            }, { once: true });
        }

        if (video) video.poster = safeImageUrl || 'media/foto.jpg';
        customVideoUrl = safeHttpsUrl(videoUrl);
        videoFailed = false;
        updateBackgroundButton();

        // A saved video preference takes effect only after a configured video is available.
        if (customVideoUrl && readStorage('portfolio-background') === 'video') {
            setBackground(false, false);
        }
    };
}
