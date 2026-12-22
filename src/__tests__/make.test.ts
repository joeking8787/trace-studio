import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import relay, { DEFAULT_MODEL, draw, geminiRequest, pictureFrom, type Env } from '../../worker/index';
import { DAILY_LIMIT, MakeError, madeToday, makePicture, relayUrl } from '../lib/make/client';
import { buildPrompt, titleFrom } from '../lib/make/prompt';
import { cleanWords, IDEAS, isBlocked, MAX_WORDS, pickIdeas } from '../lib/make/safety';

const PNG_B64 = btoa('\x89PNG fake');
const geminiOk = (data = PNG_B64) => ({
  candidates: [{ content: { parts: [{ text: 'Here you go' }, { inlineData: { mimeType: 'image/png', data } }] } }],
});

describe('safety words', () => {
  it('blocks grown-up and scary words, alone or as phrases', () => {
    expect(isBlocked('a scary zombie')).toBe(true);
    expect(isBlocked('Gun!')).toBe(true);
    expect(isBlocked('a middle finger')).toBe(true);
    expect(isBlocked('a bunny riding a bike')).toBe(false);
    expect(isBlocked('a butterfly in a fish tank')).toBe(false);
  });

  it('tidies words and keeps them short', () => {
    expect(cleanWords('  a <b>cat</b>   with\na hat 🎩 ')).toBe('a b cat b with a hat');
    expect(cleanWords('x'.repeat(200))).toHaveLength(MAX_WORDS);
  });

  it('has only safe ideas, and picks different ones', () => {
    for (const i of IDEAS) expect(isBlocked(i)).toBe(false);
    const three = pickIdeas(() => 0.5);
    expect(new Set(three).size).toBe(3);
  });
});

describe('prompt', () => {
  it('wraps her words in colouring-page instructions', () => {
    const p = buildPrompt('a bunny riding a bike');
    expect(p).toContain('The picture: a bunny riding a bike.');
    expect(p).toMatch(/black outlines on a plain white background/);
    expect(p).toMatch(/no text/);
  });

  it('names a picture from her words', () => {
    expect(titleFrom('a bunny riding a bike')).toBe('Bunny riding a bike');
    expect(titleFrom('An owl!')).toBe('Owl');
    expect(titleFrom('  ')).toBe('My Picture');
  });
});

describe('makePicture (app side)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    vi.stubEnv('VITE_PICTURE_RELAY', 'https://relay.example/');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reads the relay address from the build, without a trailing slash', () => {
    expect(relayUrl()).toBe('https://relay.example');
  });

  it('posts tidy words to the relay and returns the picture, counting it', async () => {
    fetchMock.mockResolvedValue(new Response('img', { headers: { 'Content-Type': 'image/png' } }));
    const pic = await makePicture('  a cat   in a hat ');
    expect(pic.size).toBe(3);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://relay.example/draw');
    expect(JSON.parse(init.body)).toEqual({ words: 'a cat in a hat' });
    expect(madeToday()).toBe(1);
  });

  it('refuses blocked words without any network call', async () => {
    await expect(makePicture('a gun')).rejects.toMatchObject({ kind: 'blocked' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, { error: 'blocked' }, 'blocked'],
    [422, { error: 'refused' }, 'refused'],
    [429, { error: 'limit' }, 'limit'],
    [502, { error: 'failed' }, 'failed'],
    [500, 'oops', 'failed'],
  ])('turns relay status %s into %s', async (status, body, kind) => {
    fetchMock.mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
    await expect(makePicture('a cat')).rejects.toMatchObject({ kind });
    expect(madeToday()).toBe(0);
  });

  it('says failed when the relay cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Load failed'));
    const e = await makePicture('a cat').catch((x) => x);
    expect(e).toBeInstanceOf(MakeError);
    expect(e.kind).toBe('failed');
  });

  it('says offline when the iPad is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(makePicture('a cat')).rejects.toMatchObject({ kind: 'offline' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('stops at the daily limit, and starts again the next day', async () => {
    const day = new Date(2026, 11, 22, 10);
    localStorage.setItem('trace.made', JSON.stringify({ day: '2026-12-22', count: DAILY_LIMIT }));
    await expect(makePicture('a cat', undefined, day)).rejects.toMatchObject({ kind: 'limit' });
    expect(madeToday(new Date(2026, 11, 23, 8))).toBe(0);
  });

  it('is not set up without a relay address', async () => {
    vi.stubEnv('VITE_PICTURE_RELAY', '');
    await expect(makePicture('a cat')).rejects.toMatchObject({ kind: 'failed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('relay (worker)', () => {
  const ORIGIN = 'https://joeking8787.github.io';
  const fetchMock = vi.fn();
  const store = new Map<string, string>();
  const env = (extra: Partial<Env> = {}): Env => ({
    GEMINI_KEY: 'test-key', ALLOWED_ORIGIN: ORIGIN,
    COUNTS: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) },
    ...extra,
  });
  const req = (words: unknown, origin = ORIGIN, method = 'POST') => new Request('https://relay.example/draw', {
    method, headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify({ words }) : undefined,
  });

  beforeEach(() => {
    store.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks Gemini for a square image with strict safety, using the key as a header', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(geminiOk())));
    const res = await draw(req('a bunny riding a bike'), env());
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...'\x89PNG fake'].map((c) => c.charCodeAt(0)));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODEL}:generateContent`);
    expect(init.headers['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body);
    expect(body).toEqual(geminiRequest('a bunny riding a bike'));
    expect(body.generationConfig.responseModalities).toContain('IMAGE');
    expect(body.generationConfig.imageConfig.aspectRatio).toBe('1:1');
    expect(body.contents[0].parts[0].text).toContain('a bunny riding a bike');
    expect(body.safetySettings.every((s: { threshold: string }) => s.threshold === 'BLOCK_LOW_AND_ABOVE')).toBe(true);
    expect([...store.values()]).toEqual(['1']);
  });

  it('uses the model set in wrangler.toml', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(geminiOk())));
    await draw(req('a cat'), env({ GEMINI_MODEL: 'gemini-next-image' }));
    expect(fetchMock.mock.calls[0][0]).toContain('/models/gemini-next-image:generateContent');
  });

  it('turns away other websites', async () => {
    const res = await draw(req('a cat', 'https://evil.example'), env());
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('repeats the safety word check', async () => {
    const res = await draw(req('a bloody knife'), env());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'blocked' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses empty or very long words', async () => {
    expect((await draw(req(''), env())).status).toBe(400);
    expect((await draw(req('cat '.repeat(100)), env())).status).toBe(400);
  });

  it('says refused when Gemini sends no picture (a safety block)', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } })));
    const res = await draw(req('a cat'), env());
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'refused' });
    expect(store.size).toBe(0);
  });

  it('says failed on a Gemini error', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 500 }));
    expect((await draw(req('a cat'), env())).status).toBe(502);
  });

  it('stops at its own daily limit', async () => {
    store.set(`made:${new Date().toISOString().slice(0, 10)}`, '3');
    const res = await draw(req('a cat'), env({ DAILY_LIMIT: '3' }));
    expect(res.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers the browser preflight and only /draw by POST', async () => {
    const pre = await relay.fetch(new Request('https://relay.example/draw', { method: 'OPTIONS' }), env());
    expect(pre.headers.get('Access-Control-Allow-Methods')).toBe('POST');
    expect((await relay.fetch(new Request('https://relay.example/other'), env())).status).toBe(404);
    expect((await relay.fetch(new Request('https://relay.example/draw'), env())).status).toBe(405);
  });

  it('finds the picture in either spelling of the response', () => {
    expect(pictureFrom(geminiOk())?.type).toBe('image/png');
    expect(pictureFrom({ candidates: [{ content: { parts: [{ inline_data: { mime_type: 'image/jpeg', data: PNG_B64 } }] } }] })?.type).toBe('image/jpeg');
    expect(pictureFrom({ candidates: [{ content: { parts: [{}] } }] })).toBeNull();
  });
});
