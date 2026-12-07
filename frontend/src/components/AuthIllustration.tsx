import { BlueskyMark, MastodonMark } from './Icons';

// Hand-drawn style line illustration for the sign-in page: two winged posts
// (one Mastodon, one Bluesky) fly into a phone that shows the single merged feed.
// Pure SVG, so it is sharp at any size and costs no image download.
// Each line is drawn twice (a faint offset copy) to look sketched by hand.

const INK = '#1c2f4d';

// A small post card with two flapping wings. The card is 70 x 50 units.
function FlyingPost({ tint, platform }: { tint: string; platform: 'mastodon' | 'bluesky' }) {
  const wing = 'M3 20 C -10 6 -26 10 -36 -4 C -24 -5 -17 -11 -9 -17 C -9 -7 -3 1 5 7';
  return (
    <g>
      {/* Wings: the same shape, mirrored for the right side. */}
      <path className="ill-wing" d={wing} fill="#fff" stroke={tint} />
      <path d="M-28 -1 L-13 7 M-20 -9 L-8 2" stroke={tint} opacity="0.7" />
      <g transform="translate(70 0) scale(-1 1)">
        <path className="ill-wing" d={wing} fill="#fff" stroke={tint} />
        <path d="M-28 -1 L-13 7 M-20 -9 L-8 2" stroke={tint} opacity="0.7" />
      </g>

      <rect x="1.5" y="1" width="70" height="50" rx="11" stroke={INK} opacity="0.25" />
      <rect width="70" height="50" rx="11" fill="#fff" stroke={INK} />
      <circle cx="15" cy="15" r="7" fill={tint} opacity="0.22" />
      <g transform="translate(8.5 8.5)" color={tint} stroke="none">
        {platform === 'mastodon' ? <MastodonMark size={13} /> : <BlueskyMark size={13} />}
      </g>
      <path d="M28 13 H56 M28 20 H46 M10 33 H60 M10 40 H48" stroke={INK} opacity="0.55" />
    </g>
  );
}

// A four-pointed sparkle centred on (0, 0).
const SPARKLE = 'M0 -9 C1 -2 2 -1 9 0 C2 1 1 2 0 9 C-1 2 -2 1 -9 0 C-2 -1 -1 -2 0 -9Z';

export function AuthIllustration() {
  return (
    <svg
      className="ill"
      viewBox="0 0 560 470"
      fill="none"
      stroke={INK}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Posts from Mastodon and Bluesky flying into one feed"
    >
      {/* The island the phone stands on, with coloured pebbles. */}
      <path
        d="M90 388 C94 356 192 342 300 344 C410 346 500 356 498 382 C496 404 440 424 330 425 C300 426 296 436 318 450 C290 448 270 434 258 426 C170 424 86 414 90 388 Z"
        transform="translate(2 2)"
        opacity="0.25"
      />
      <path
        d="M90 388 C94 356 192 342 300 344 C410 346 500 356 498 382 C496 404 440 424 330 425 C300 426 296 436 318 450 C290 448 270 434 258 426 C170 424 86 414 90 388 Z"
        fill="#fff"
      />
      <g stroke="none">
        <ellipse cx="156" cy="388" rx="23" ry="7" fill="#dcdcff" />
        <ellipse cx="214" cy="406" rx="18" ry="6" fill="#cde1fb" />
        <ellipse cx="398" cy="406" rx="24" ry="7" fill="#2f7ff6" opacity="0.8" />
        <ellipse cx="452" cy="384" rx="19" ry="6" fill="#bfe0ff" />
        <ellipse cx="304" cy="384" rx="74" ry="11" fill="#cde1fb" opacity="0.7" />
      </g>

      {/* The phone, tilted a little, showing the merged feed. */}
      <g transform="rotate(-4 302 262)">
        <rect x="241" y="150" width="128" height="226" rx="22" opacity="0.25" />
        <rect x="238" y="148" width="128" height="226" rx="22" fill="#fff" />
        <rect x="248" y="164" width="108" height="196" rx="14" fill="#f4f9ff" />
        <path d="M288 156 H316" strokeWidth="3" />

        {/* Mini app header: the two-circle logo and a title line. */}
        <circle cx="262" cy="179" r="5" fill="#a9aaff" stroke="none" />
        <circle cx="269" cy="179" r="5" fill="#6aaeff" stroke="#fff" strokeWidth="1.5" />
        <path d="M281 179 H306" opacity="0.6" />

        {/* Post with a photo. */}
        <rect x="256" y="192" width="92" height="64" rx="9" fill="#fff" />
        <circle cx="268" cy="205" r="6" fill="#dcdcff" stroke="none" />
        <path d="M279 203 H322 M279 210 H304" opacity="0.55" />
        <rect x="262" y="219" width="80" height="30" rx="5" fill="#cde1fb" stroke="none" />
        <path d="M265 247 L280 233 L290 242 L298 236 L339 247" strokeWidth="1.8" />
        <circle cx="331" cy="227" r="3.5" fill="#fff" stroke="none" />

        {/* Text post. */}
        <rect x="256" y="264" width="92" height="48" rx="9" fill="#fff" />
        <circle cx="268" cy="277" r="6" fill="#bfe0ff" stroke="none" />
        <path d="M279 275 H318 M262 292 H338 M262 300 H320" opacity="0.55" />

        {/* A third post, scrolled half into view. */}
        <rect x="256" y="320" width="92" height="32" rx="9" fill="#fff" />
        <circle cx="268" cy="333" r="6" fill="#2f7ff6" opacity="0.45" stroke="none" />
        <path d="M279 331 H312" opacity="0.55" />
      </g>

      {/* Dotted flight paths into the phone. */}
      <path d="M196 152 C218 140 226 168 244 182" strokeDasharray="2 7" opacity="0.55" />
      <path d="M402 104 C380 114 382 134 364 150" strokeDasharray="2 7" opacity="0.55" />

      {/* The two posts. The outer <g> places them; the inner one floats (CSS). */}
      <g transform="translate(122 118) rotate(-9)">
        <g className="ill-float">
          <FlyingPost tint="#6364ff" platform="mastodon" />
        </g>
      </g>
      <g transform="translate(404 62) rotate(8) scale(0.86)">
        <g className="ill-float ill-float-late">
          <FlyingPost tint="#0a7aff" platform="bluesky" />
        </g>
      </g>

      {/* Sparkles and dots. */}
      <g stroke="none">
        <path d={SPARKLE} transform="translate(448 214)" fill="#2f7ff6" className="ill-twinkle" />
        <path d={SPARKLE} transform="translate(98 252) scale(0.7)" fill="#a9aaff" className="ill-twinkle ill-float-late" />
        <path d={SPARKLE} transform="translate(214 64) scale(0.55)" fill="#6aaeff" className="ill-twinkle" />
        <circle cx="150" cy="318" r="3.5" fill="#cde1fb" />
        <circle cx="352" cy="58" r="3" fill="#dcdcff" />
      </g>
      <circle cx="476" cy="286" r="5" strokeWidth="1.8" opacity="0.5" />
    </svg>
  );
}
