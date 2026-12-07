import { useState } from 'react';
import type { MediaItem } from '../types';
import { HlsVideo } from './HlsVideo';
import { ImageOffIcon } from './Icons';

// Mastodon "gifv" files are short silent MP4s; Bluesky (Tenor) GIFs are real .gif images.
const isVideoFile = (url: string) => /\.(mp4|webm|mov)(\?|$)/i.test(url);

function Unavailable() {
  return (
    <div className="media-fallback">
      <ImageOffIcon size={22} />
      <span>Media unavailable</span>
    </div>
  );
}

function Picture({ item }: { item: MediaItem }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Unavailable />;
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="media-link" title={item.alt || 'Open image'}>
      <img
        src={item.previewUrl ?? item.url}
        alt={item.alt ?? ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </a>
  );
}

function Gif({ item }: { item: MediaItem }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Unavailable />;
  if (isVideoFile(item.url)) {
    // Behaves like a GIF: plays by itself, loops, no sound, no controls.
    return (
      <video
        className="media-video"
        src={item.url}
        poster={item.previewUrl}
        autoPlay
        loop
        muted
        playsInline
        aria-label={item.alt || 'Animated GIF'}
        onError={() => setFailed(true)}
      />
    );
  }
  return <img src={item.url} alt={item.alt ?? ''} loading="lazy" onError={() => setFailed(true)} />;
}

function Tile({ item }: { item: MediaItem }) {
  return (
    <div className="media-tile">
      {item.type === 'image' && <Picture item={item} />}
      {item.type === 'gif' && (
        <>
          <Gif item={item} />
          <span className="media-tag">GIF</span>
        </>
      )}
      {item.type === 'video' && <HlsVideo src={item.url} poster={item.previewUrl} label={item.alt} />}
    </div>
  );
}

// Lays out 1-4 attachments like the big apps do: one large, two side by side,
// or a 2x2 grid. Anything above four shows a "+N" counter on the last tile.
export function MediaGrid({ media }: { media: MediaItem[] }) {
  if (media.length === 0) return null;
  const shown = media.slice(0, 4);
  const extra = media.length - shown.length;

  return (
    <div className={`media-grid media-count-${shown.length}`}>
      {shown.map((item, i) => (
        <div key={`${item.url}-${i}`} className="media-cell">
          <Tile item={item} />
          {extra > 0 && i === shown.length - 1 && <span className="media-more">+{extra}</span>}
        </div>
      ))}
    </div>
  );
}
