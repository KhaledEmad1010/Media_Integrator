import { memo, useState, type CSSProperties, type ReactNode } from 'react';
import { fullDate, PLATFORM_NAME, relativeTime } from '../lib/format';
import type { Post } from '../types';
import { Avatar } from './Avatar';
import { ExternalIcon, RepostIcon } from './Icons';
import { MediaGrid } from './MediaGrid';
import { PlatformBadge } from './PlatformBadge';

const LONG_TEXT = 280; // longer posts start collapsed with "See more"
const URL_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;

// Turns URLs inside the plain text into clickable links. SAFE: the text is never
// parsed as HTML; we only split the string and let React create <a> elements,
// and React escapes everything else (no dangerouslySetInnerHTML anywhere).
function linkify(text: string): ReactNode[] {
  return text.split(URL_PATTERN).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">
        {part.replace(/^https?:\/\//, '')}
      </a>
    ) : (
      part
    ),
  );
}

// One post from either platform. It only knows the unified Post model.
function PostCardImpl({ post, index }: { post: Post; index: number }) {
  const isLong = post.text.length > LONG_TEXT;
  const [expanded, setExpanded] = useState(false);

  return (
    <article className={`card post post-${post.platform}`} style={{ '--i': Math.min(index, 8) } as CSSProperties}>
      {post.isRepost && (
        <p className="post-repost">
          <RepostIcon size={14} />
          Reposted by <span>{post.repostedBy ?? 'someone you follow'}</span>
        </p>
      )}

      <header className="post-head">
        <Avatar name={post.authorName} src={post.authorAvatarUrl} size={44} />
        <div className="post-who">
          <strong className="post-name">{post.authorName}</strong>
          <span className="post-meta">
            <span className="post-handle">{post.authorHandle}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={post.createdAt} title={fullDate(post.createdAt)}>
              {relativeTime(post.createdAt)}
            </time>
          </span>
        </div>
        <PlatformBadge platform={post.platform} />
      </header>

      {post.text && (
        <div className={`post-text${isLong && !expanded ? ' post-text-clamped' : ''}`}>{linkify(post.text)}</div>
      )}
      {isLong && (
        <button type="button" className="link-button" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show less' : 'See more'}
        </button>
      )}

      <MediaGrid media={post.media} />

      <footer className="post-foot">
        <a href={post.postUrl} target="_blank" rel="noopener noreferrer" className="post-open">
          View on {PLATFORM_NAME[post.platform]}
          <ExternalIcon size={14} />
        </a>
      </footer>
    </article>
  );
}

// memo: "Load more" appends posts; cards already on screen do not re-render.
export const PostCard = memo(PostCardImpl);
