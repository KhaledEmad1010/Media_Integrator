import { memo, useState, type CSSProperties, type ReactNode } from 'react';
import { compactNumber, fullDate, PLATFORM_NAME, shortTime } from '../lib/format';
import type { LinkCard as LinkCardData, Platform, Post, QuotedPost } from '../types';
import { Avatar } from './Avatar';
import { AlertIcon, ExternalIcon, HeartIcon, ReplyIcon, RepostIcon } from './Icons';
import { MediaGrid } from './MediaGrid';
import { PlatformBadge } from './PlatformBadge';

const LONG_TEXT = 280; // longer posts start collapsed with "Show more"

// URLs, @mentions and #hashtags inside the plain text. Mentions and hashtags must
// not follow a letter (so "me@mail.com" and "a#b" are left alone).
const TOKEN =
  /(?<url>https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])|(?<![\w@/])(?<mention>@[a-z0-9_](?:[a-z0-9_.-]*[a-z0-9_])?(?:@[a-z0-9-]+(?:\.[a-z0-9-]+)+)?)|(?<![\w&/#])#(?<tag>[\p{L}\p{N}_]+)/giu;

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

// Where a mention or hashtag points to, on the post's own platform.
function mentionUrl(mention: string, platform: Platform, postHost: string | null): string | null {
  const [user, host] = mention.slice(1).split('@');
  if (platform === 'bluesky') return `https://bsky.app/profile/${mention.slice(1)}`;
  const server = host ?? postHost;
  return server ? `https://${server}/@${user}` : null;
}
function tagUrl(tag: string, platform: Platform, postHost: string | null): string | null {
  if (platform === 'bluesky') return `https://bsky.app/hashtag/${encodeURIComponent(tag)}`;
  return postHost ? `https://${postHost}/tags/${encodeURIComponent(tag)}` : null;
}

// Turns the plain text into text + links. SAFE: the text is never parsed as HTML;
// we only split the string and let React create <a> elements, and React escapes
// everything else (no dangerouslySetInnerHTML anywhere in the app).
function richText(text: string, post: Post): ReactNode[] {
  const postHost = hostOf(post.postUrl);
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const { url, mention, tag } = m.groups ?? {};
    const href = url ?? (mention ? mentionUrl(mention, post.platform, postHost) : tag ? tagUrl(tag, post.platform, postHost) : null);
    const label = url ? url.replace(/^https?:\/\//, '') : m[0];
    out.push(
      href ? (
        <a key={start} href={href} target="_blank" rel="noopener noreferrer nofollow" className={url ? 'rt-link' : 'rt-tag'}>
          {label}
        </a>
      ) : (
        m[0]
      ),
    );
    last = start + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Read-only counts: plain text, not buttons, because this app never interacts.
function Stats({ post }: { post: Post }) {
  if (!post.stats) return null;
  const { replies, reposts, likes } = post.stats;
  const repostWord = post.platform === 'mastodon' ? 'boosts' : 'reposts';
  return (
    <p className="post-stats" aria-label={`${replies} replies, ${reposts} ${repostWord}, ${likes} likes`}>
      <span title="Replies"><ReplyIcon size={16} />{compactNumber(replies)}</span>
      <span title={repostWord[0]!.toUpperCase() + repostWord.slice(1)}><RepostIcon size={16} />{compactNumber(reposts)}</span>
      <span title="Likes"><HeartIcon size={16} />{compactNumber(likes)}</span>
    </p>
  );
}

// Link preview: image, site, title and description, all one link.
function LinkCard({ link }: { link: LinkCardData }) {
  const host = hostOf(link.url)?.replace(/^www\./, '');
  return (
    <a className={`link-card${link.imageUrl ? '' : ' link-card-plain'}`} href={link.url} target="_blank" rel="noopener noreferrer nofollow">
      {link.imageUrl && (
        <span className="link-card-image">
          <img src={link.imageUrl} alt="" loading="lazy" decoding="async" />
        </span>
      )}
      <span className="link-card-body">
        {host && <span className="link-card-host">{host}</span>}
        <span className="link-card-title">{link.title}</span>
        {link.description && <span className="link-card-desc">{link.description}</span>}
      </span>
    </a>
  );
}

// The quoted post, as a smaller card inside this one.
function QuoteCard({ quote, platform }: { quote: QuotedPost; platform: Platform }) {
  return (
    <div className="quote-card">
      <a className="quote-head" href={quote.postUrl} target="_blank" rel="noopener noreferrer">
        <Avatar name={quote.authorName} src={quote.authorAvatarUrl} size={24} />
        <strong>{quote.authorName}</strong>
        <span className="quote-handle">{quote.authorHandle}</span>
        <span className="sr-only">(quoted post, opens on {PLATFORM_NAME[platform]})</span>
      </a>
      {quote.text && <p className="quote-text">{quote.text}</p>}
      <MediaGrid media={quote.media} />
    </div>
  );
}

// One post from either platform. It only knows the unified Post model.
function PostCardImpl({ post, index }: { post: Post; index: number }) {
  const isLong = post.text.length > LONG_TEXT;
  const [expanded, setExpanded] = useState(false);
  const [showWarned, setShowWarned] = useState(false);
  const hidden = Boolean(post.contentWarning) && !showWarned;
  const verb = post.platform === 'mastodon' ? 'boosted' : 'reposted';

  return (
    <article className={`card post post-${post.platform}`} style={{ '--i': Math.min(index, 8) } as CSSProperties}>
      {post.isRepost && (
        <p className="post-repost">
          <RepostIcon size={15} />
          <span><strong>{post.repostedBy ?? 'Someone you follow'}</strong> {verb}</span>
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
              {shortTime(post.createdAt)}
            </time>
          </span>
        </div>
        <PlatformBadge platform={post.platform} large />
      </header>

      {post.contentWarning && (
        <div className="post-cw">
          <AlertIcon size={18} />
          <p>
            <span className="post-cw-label">Content warning</span>
            {post.contentWarning}
          </p>
          <button type="button" className="button button-small button-ghost" onClick={() => setShowWarned((v) => !v)} aria-expanded={!hidden}>
            {hidden ? 'Show' : 'Hide'}
          </button>
        </div>
      )}

      {!hidden && (
        <>
          {post.text && (
            <div className={`post-text${isLong && !expanded ? ' post-text-clamped' : ''}`}>{richText(post.text, post)}</div>
          )}
          {isLong && (
            <button type="button" className="link-button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
          {/* A content warning already hid the media once; don't blur it a second time. */}
          <MediaGrid media={post.media} sensitive={Boolean(post.sensitive) && !post.contentWarning} />
          {post.link && post.media.length === 0 && <LinkCard link={post.link} />}
          {post.quote && <QuoteCard quote={post.quote} platform={post.platform} />}
          {!post.text && post.media.length === 0 && !post.link && !post.quote && (
            <p className="post-empty">
              This post has content we can't show here (for example a poll or a shared feed).{' '}
              <a href={post.postUrl} target="_blank" rel="noopener noreferrer">View it on {PLATFORM_NAME[post.platform]}</a>.
            </p>
          )}
        </>
      )}

      <footer className="post-foot">
        <Stats post={post} />
        <a href={post.postUrl} target="_blank" rel="noopener noreferrer" className="post-open">
          Open on {PLATFORM_NAME[post.platform]}
          <ExternalIcon size={14} />
        </a>
      </footer>
    </article>
  );
}

// memo: "Load more" appends posts; cards already on screen do not re-render.
export const PostCard = memo(PostCardImpl);
