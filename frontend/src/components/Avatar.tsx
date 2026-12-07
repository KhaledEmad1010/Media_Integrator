import { useState } from 'react';
import { initials } from '../lib/format';
import type { Platform } from '../types';

type Props = {
  name: string;
  src?: string;
  size?: number;
  platform?: Platform; // adds a coloured ring, like a story ring
};

// Round avatar. Falls back to initials when there is no image or it fails to load
// (guideline 7: a broken image must not break the card).
export function Avatar({ name, src, size = 44, platform }: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = src && !failed;

  return (
    <span
      className={`avatar${platform ? ` avatar-ring avatar-ring-${platform}` : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {showImage ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="avatar-initials" aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
