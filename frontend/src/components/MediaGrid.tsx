import { useState } from 'react';
import type { MediaItem } from '../types';
import { HlsVideo } from './HlsVideo';
import { EyeIcon, ImageOffIcon } from './Icons';
import { Lightbox } from './Lightbox';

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

// A photo: a button that opens the in-app lightbox (keyboard accessible).
function Picture({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Unavailable />;
  return (
    <button type="button" className="media-open" onClick={onOpen} aria-label={item.alt ? `Open image: ${item.alt}` : 'Open image'}>
      <img
        src={item.previewUrl ?? item.url}
        alt={item.alt ?? ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </button>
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

// Lays out 1-4 attachments like the big apps do: one large, two side by side,
// or a 2x2 grid. Anything above four shows a "+N" counter on the last tile.
// `sensitive` blurs everything until the user presses "Show".
export function MediaGrid({ media, sensitive = false }: { media: MediaItem[]; sensitive?: boolean }) {
  const [revealed, setRevealed] = useState(!sensitive);
  const [viewing, setViewing] = useState<number | null>(null);
  if (media.length === 0) return null;

  const shown = media.slice(0, 4);
  const extra = media.length - shown.length;
  const images = media.filter((m) => m.type === 'image');

  return (
    <div className={`media-wrap${revealed ? '' : ' is-hidden'}`}>
      <div className={`media-grid media-count-${shown.length}`} inert={!revealed}>
        {shown.map((item, i) => (
          <div key={`${item.url}-${i}`} className="media-cell">
            <div className="media-tile">
              {item.type === 'image' && <Picture item={item} onOpen={() => setViewing(images.indexOf(item))} />}
              {item.type === 'gif' && (
                <>
                  <Gif item={item} />
                  <span className="media-tag">GIF</span>
                </>
              )}
              {item.type === 'video' && <HlsVideo src={item.url} poster={item.previewUrl} label={item.alt} />}
            </div>
            {extra > 0 && i === shown.length - 1 && (
              <button type="button" className="media-more" onClick={() => setViewing(Math.min(3, images.length - 1))}>
                +{extra}
              </button>
            )}
          </div>
        ))}
      </div>

      {!revealed && (
        <button type="button" className="media-reveal" onClick={() => setRevealed(true)}>
          <EyeIcon size={18} />
          <span>
            <strong>Sensitive media</strong>
            <small>Click to show</small>
          </span>
        </button>
      )}

      {viewing !== null && images.length > 0 && (
        <Lightbox images={images} index={viewing} onIndexChange={setViewing} />
      )}
    </div>
  );
}
