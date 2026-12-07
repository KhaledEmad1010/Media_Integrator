import { describe, expect, it } from 'vitest';
import { htmlToText } from '../src/lib/html';

describe('htmlToText (Mastodon content -> plain text)', () => {
  it('removes every tag but keeps the text and line structure', () => {
    expect(htmlToText('<p>Hi <a href="x"><span>@bob</span></a></p><p>line<br/>two</p>')).toBe('Hi @bob\n\nline\ntwo');
  });

  it('drops script and style contents entirely', () => {
    expect(htmlToText('<p>ok</p><script>alert("x")</script><style>p{}</style>')).toBe('ok');
  });

  it('decodes entities AFTER removing tags, so escaped markup stays harmless text', () => {
    expect(htmlToText('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot; &#39;s&#39; &#x1F600;')).toBe(
      '<img src=x onerror=alert(1)> & "q" \'s\' 😀',
    );
  });

  it('leaves unknown or invalid entities unchanged', () => {
    expect(htmlToText('&bogus; &#0; &#xFFFFFFF;')).toBe('&bogus; &#0; &#xFFFFFFF;');
  });
});
