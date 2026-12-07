import { useEffect, useRef, useState } from 'react';
import { ImageOffIcon } from './Icons';

type Props = { src: string; poster?: string; label?: string };

const isHls = (url: string) => /\.m3u8(\?|$)/i.test(url);

// Plays a normal video file (Mastodon .mp4) or an HLS stream (Bluesky .m3u8).
// HLS = the video is split into small chunks listed in a playlist. Safari plays
// it natively; other browsers need hls.js, which we import only when a stream is
// actually shown, so the library is not part of the initial page load.
export function HlsVideo({ src, poster, label }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!isHls(src) || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src; // plain file, or a browser with native HLS (Safari)
      return;
    }

    let destroyed = false;
    let cleanup = () => {};
    void import('hls.js').then(({ default: Hls }) => {
      if (destroyed) return;
      if (!Hls.isSupported()) {
        setFailed(true);
        return;
      }
      const hls = new Hls();
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setFailed(true);
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      cleanup = () => hls.destroy();
    });
    return () => {
      destroyed = true;
      cleanup(); // stop downloading chunks when the card leaves the page
    };
  }, [src]);

  if (failed) {
    return (
      <div className="media-fallback">
        <ImageOffIcon size={22} />
        <span>Video unavailable</span>
      </div>
    );
  }

  return (
    <video
      ref={ref}
      className="media-video"
      poster={poster}
      controls
      playsInline
      preload="none"
      aria-label={label || 'Video'}
      onError={() => setFailed(true)}
    />
  );
}
