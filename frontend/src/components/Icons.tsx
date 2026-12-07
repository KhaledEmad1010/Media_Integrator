import type { SVGProps } from 'react';

// Small inline SVG icon set (no icon library to install). All icons share one
// stroke style so the interface looks consistent; they inherit `currentColor`.
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></Icon>
);
export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4L11.5 6" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.3-1.2" />
  </Icon>
);
export const LogoutIcon = (p: IconProps) => (
  <Icon {...p}><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 16l-4-4 4-4" /><path d="M6 12h10" /></Icon>
);
export const RefreshIcon = (p: IconProps) => (
  <Icon {...p}><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 20v-4h-4" /></Icon>
);
export const SearchIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Icon>
);
export const SlidersIcon = (p: IconProps) => (
  <Icon {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Icon>
);
export const CloseIcon = (p: IconProps) => (
  <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>
);
export const ExternalIcon = (p: IconProps) => (
  <Icon {...p}><path d="M14 5h5v5" /><path d="M19 5l-8 8" /><path d="M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></Icon>
);
export const RepostIcon = (p: IconProps) => (
  <Icon {...p}><path d="M7 7h10l-2.5-2.5M17 17H7l2.5 2.5" /><path d="M17 7v5M7 17v-5" /></Icon>
);
export const AlertIcon = (p: IconProps) => (
  <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5M12 16h.01" /></Icon>
);
export const CheckIcon = (p: IconProps) => (
  <Icon {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>
);
export const PlusIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>
);
export const ImageOffIcon = (p: IconProps) => (
  <Icon {...p}><rect x="4" y="5" width="16" height="14" rx="3" /><path d="m4 15 4.5-4.5 4 4 2.5-2.5L20 17" /><path d="M3 3l18 18" /></Icon>
);
export const CalendarIcon = (p: IconProps) => (
  <Icon {...p}><rect x="4" y="5.5" width="16" height="14" rx="3" /><path d="M8 3.5v4M16 3.5v4M4 10h16" /></Icon>
);
export const ShieldIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></Icon>
);
export const UsersIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 19.5c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" />
    <path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.7 3 2.3 3.5 4.7" />
  </Icon>
);
export const ReplyIcon = (p: IconProps) => (
  <Icon {...p}><path d="M20 18.5c0-5-3.5-8.5-9-8.5H5" /><path d="m9 5.5-4.5 4.5L9 14.5" /></Icon>
);
export const HeartIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" /></Icon>
);
export const ArrowUpIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 19V5M6 11l6-6 6 6" /></Icon>
);
export const ChevronLeftIcon = (p: IconProps) => (
  <Icon {...p}><path d="m15 5-7 7 7 7" /></Icon>
);
export const ChevronRightIcon = (p: IconProps) => (
  <Icon {...p}><path d="m9 5 7 7-7 7" /></Icon>
);
export const ChevronDownIcon = (p: IconProps) => (
  <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>
);
export const EyeIcon = (p: IconProps) => (
  <Icon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Icon>
);
export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10.6 6.6A8.7 8.7 0 0 1 12 6.5c6 0 9.5 5.5 9.5 5.5a16 16 0 0 1-2.6 3.2M6.6 7.7C4 9.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Icon>
);

// --- Platform marks (simplified, single-colour) -------------------------------

// Bluesky: a butterfly.
export const BlueskyMark = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M12 10.8C10.9 8.6 7.9 4.6 5.2 3c-2-1.2-2.7-.9-2.7 1.3 0 .9.5 6.6.8 7.5.9 3 4 3.8 6.8 3.3-4.8.8-6 3.4-3.4 6 4.9 5 7-1.3 7.6-3 .1-.3.2-.5.2-.4 0-.1.1.1.2.4.6 1.7 2.7 8 7.6 3 2.6-2.6 1.4-5.2-3.4-6 2.8.5 5.9-.3 6.8-3.3.3-.9.8-6.6.8-7.5 0-2.2-.7-2.5-2.7-1.3-2.7 1.6-5.7 5.6-6.8 7.8z" />
  </svg>
);

// Mastodon: a rounded speech bubble with an "m".
export const MastodonMark = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M12 2.5c-4.9 0-8.5 1.6-8.5 6.6 0 1.2 0 2.6.1 4 .3 4.4 2.3 7.8 7.3 8.4 1.7.2 3.4 0 4.6-.4l-.1-1.9s-1.6.5-3.4.4c-1.8-.1-3.6-.4-3.8-2.5 2.6.6 5.2.6 7.5.2 2.6-.4 4.7-2 4.8-5.7V9.1c0-5-3.6-6.6-8.5-6.6z" />
    <path fill="#fff" d="M7.6 13.4V9.6c0-1.2.9-2 2-2s1.9.6 1.9 1.7v2.2h1v-2.2c0-1.1.8-1.7 1.9-1.7s2 .8 2 2v3.8h-1.7V9.8c0-.6-.3-.9-.8-.9-.6 0-.9.4-.9 1v2.2h-1.9V9.9c0-.6-.3-1-.9-1-.5 0-.8.3-.8.9v3.6z" />
  </svg>
);
