import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchAll, type Source } from '../lib/search';
import { searchIconify } from '../lib/search/iconify';
import { doodleSvg, matchCategories } from '../lib/search/quickdraw';
import { cleanQuery, expand, isBlocked } from '../lib/search/safety';
import worker, { type Env } from '../../worker/index';

afterEach(() => vi.unstubAllGlobals());

const reply = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, ...init });

describe('safety', () => {
  it('blocks whole words and two-word phrases, not words inside words', () => {
    expect(isBlocked('gun')).toBe(true);
    expect(isBlocked('Beer-Mug')).toBe(true);
    expect(isBlocked('middle finger')).toBe(true);
    expect(isBlocked('butterfly')).toBe(false);
    expect(isBlocked('warning sign')).toBe(false);
    expect(isBlocked('crossed fingers')).toBe(false);
  });
  it('cleans typed searches and swaps kid words', () => {
    expect(cleanQuery('  Kitty!!  <script> ')).toBe('kitty script');
    expect(expand('bunny')).toBe('rabbit');
    expect(expand('cat')).toBe('cat');
  });
});

describe('searchAll', () => {
  const ok = (id: string, title = id): Source => ({ id: 'kawaii', label: 'x', run: async () => [{ id, title, thumb: 't', full: 'f', credit: '', source: 'kawaii' }] });

  it('makes no calls for a blocked word', async () => {
    const run = vi.fn();
    const out = await searchAll('Gun', 'all', [{ id: 'kawaii', label: 'x', run }]);
    expect(out.blocked).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
  it('keeps results from working sources when another fails, and drops blocked titles', async () => {
    const bad: Source = { id: 'emoji', label: 'y', run: async () => { throw new Error('down'); } };
    const out = await searchAll('cat', 'all', [ok('a'), ok('b', 'beer mug'), bad]);
    expect(out.results.map((r) => r.id)).toEqual(['a']);
    expect(out.failed).toEqual(['emoji']);
  });
  it('only runs the chosen source', async () => {
    const emoji = vi.fn(async () => []);
    await searchAll('cat', ['kawaii'], [ok('a'), { id: 'emoji', label: 'y', run: emoji }]);
    expect(emoji).not.toHaveBeenCalled();
  });
});

describe('Iconify', () => {
  it('keeps only chosen sets, drops skin-tone copies and blocked names', async () => {
    const fetchMock = vi.fn(async (_url: string) => reply({ icons: ['fluent-emoji:cat', 'fluent-emoji:beer-mug', 'noto:cat-face-medium-skin-tone', 'mdi:cat', 'twemoji:cat-face'] }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await searchIconify('cat', 'emoji');
    expect(out.map((r) => r.id)).toEqual(['iconify:fluent-emoji:cat', 'iconify:twemoji:cat-face']);
    expect(out[0].full).toBe('https://api.iconify.design/fluent-emoji/cat.svg?height=1024');
    expect(String(fetchMock.mock.calls[0][0])).toContain('prefixes=fluent-emoji%2Cnoto%2Copenmoji%2Ctwemoji');
  });
});

describe('Quick, Draw!', () => {
  it('matches categories by whole word', () => {
    const all = ['cat', 'teddy-bear', 'bear', 'catfish', 'hot dog'];
    expect(matchCategories('bear', all)).toEqual(['teddy-bear', 'bear']);
    expect(matchCategories('cats', all)).toEqual(['cat']);
    expect(matchCategories('dog', all)).toEqual(['hot dog']);
  });
  it('draws strokes as an SVG with a size the app can render', () => {
    const svg = doodleSvg([[[0, 10], [0, 20]]], 1024);
    expect(svg).toContain('width="1024"');
    expect(svg).toContain('points="0,0 10,20"');
  });
});

describe('search proxy worker', () => {
  const env: Env = { PIXABAY_KEY: 'secret-key', ALLOWED_ORIGIN: 'https://app.example' };
  const ctx = { waitUntil: () => {} };
  const call = (path: string) => worker.fetch(new Request(`https://proxy.example${path}`), env, ctx);

  it('asks Pixabay with safe search, hides the key and filters tags', async () => {
    const fetchMock = vi.fn(async (_url: string) => reply({ hits: [
      { id: 1, tags: 'cat, kitten', previewURL: 'https://cdn.pixabay.com/p.png', webformatURL: 'https://pixabay.com/get/w.png', user: 'ann' },
      { id: 2, tags: 'cat, beer', previewURL: 'x', webformatURL: 'y', user: 'bob' },
    ] }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/search?q=cat&kind=clipart');
    const text = await res.text();
    const sent = new URL(String(fetchMock.mock.calls[0][0]));
    expect(sent.searchParams.get('safesearch')).toBe('true');
    expect(sent.searchParams.get('image_type')).toBe('vector');
    expect(text).not.toContain('secret-key');
    const { results } = JSON.parse(text);
    expect(results).toHaveLength(1);
    expect(results[0].full).toBe('https://proxy.example/image?url=' + encodeURIComponent('https://pixabay.com/get/w.png'));
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
  });
  it('refuses blocked words without calling Pixabay', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await (await call('/search?q=knife')).json()).toEqual({ results: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('only fetches images from Pixabay', async () => {
    vi.stubGlobal('fetch', vi.fn());
    expect((await call('/image?url=' + encodeURIComponent('https://evil.example/x.png'))).status).toBe(403);
  });
});
