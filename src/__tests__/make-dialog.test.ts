import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GalleryScreen } from '../components/GalleryScreen';
import { MakePictureDialog, MESSAGES } from '../components/MakePictureDialog';
import { Toolbar } from '../components/Toolbar';
import type { PictureRecord } from '../lib/db';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let el: HTMLDivElement;
const fetchMock = vi.fn();
const onKeep = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_PICTURE_RELAY', 'https://relay.example');
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:pic', revokeObjectURL: () => {} }));
  fetchMock.mockReset();
  onKeep.mockReset();
  onClose.mockReset();
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const $ = (sel: string) => el.querySelector(sel) as HTMLElement | null;
const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined;
const type = (text: string) => {
  const input = $('#make-words') as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = () => act(() => root.render(createElement(MakePictureDialog, { onClose, onKeep })));

describe('Make a Picture dialog', () => {
  it('asks what to draw, with ideas, and Draw it! waits for words', () => {
    open();
    expect($('label')?.textContent).toBe('What should I draw?');
    expect(button('Draw it!')?.disabled).toBe(true);
    expect(el.querySelectorAll('.chip.c-butter')).toHaveLength(3);
    expect(el.textContent).toContain('20 more today');
    act(() => (el.querySelector('.chip.c-butter') as HTMLButtonElement).click());
    expect(($('#make-words') as HTMLInputElement).value).not.toBe('');
    expect(button('Draw it!')?.disabled).toBe(false);
  });

  it('draws, shows the picture, and Trace it! keeps it with her words', async () => {
    let answer!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((r) => { answer = r; }));
    open();
    type('a bunny riding a bike');
    act(() => button('Draw it!')!.click());
    expect(el.textContent).toContain('Drawing your picture…');
    await act(async () => answer(new Response('img', { headers: { 'Content-Type': 'image/png' } })));
    await flush();
    expect($('.make-result img')?.getAttribute('alt')).toBe('A drawing of a bunny riding a bike');
    expect(button('Try Again')).toBeTruthy();
    expect(el.textContent).toContain('19 more today');
    act(() => button('Trace it!')!.click());
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onKeep.mock.calls[0][1]).toBe('a bunny riding a bike');
  });

  it('says so kindly when a word is on the safety list, without sending anything', () => {
    open();
    type('a scary zombie');
    act(() => button('Draw it!')!.click());
    expect($('[role=alert]')?.textContent).toBe(MESSAGES.blocked);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so kindly when Gemini will not draw it', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'refused' }), { status: 422 }));
    open();
    type('a cat');
    await act(async () => button('Draw it!')!.click());
    await flush();
    expect($('[role=alert]')?.textContent).toBe(MESSAGES.refused);
    expect(($('#make-words') as HTMLInputElement).value).toBe('a cat');
  });

  it('asks for a grown-up when the iPad is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    type('a cat');
    expect($('[role=alert]')?.textContent).toBe(MESSAGES.offline);
    expect(button('Draw it!')?.disabled).toBe(true);
  });

  it('stops for the day at the limit', () => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('trace.made', JSON.stringify({ day, count: 20 }));
    open();
    type('a cat');
    expect($('[role=alert]')?.textContent).toBe(MESSAGES.limit);
    expect(button('Draw it!')?.disabled).toBe(true);
  });

  it('Cancel while drawing goes back to the words and keeps nothing', async () => {
    fetchMock.mockImplementation((_u, init: RequestInit) => new Promise((_r, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    open();
    type('a cat');
    act(() => button('Draw it!')!.click());
    act(() => button('Cancel')!.click());
    await flush();
    expect($('#make-words')).toBeTruthy();
    expect($('[role=alert]')).toBeNull();
    expect(onKeep).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Make a Picture in the toolbar and gallery', () => {
  const tools = (canMake: boolean) => act(() => root.render(createElement(Toolbar, {
    active: null, hidden: false, canTrace: false, canMake, onTool: () => {},
  })));

  it('shows the toolbar button only when the relay is set up', () => {
    tools(false);
    expect(button('Make a Picture')).toBeUndefined();
    tools(true);
    expect(button('Make a Picture')).toBeTruthy();
  });

  it('tags made drawings MADE in the gallery', () => {
    const made: PictureRecord = { id: 'm', name: 'Bunny riding a bike', createdAt: 1, source: 'made', photo: new Blob(['p']), prompt: 'a bunny riding a bike' };
    const pic: PictureRecord = { id: 'p', name: 'Picture 1', createdAt: 0, source: 'photos', photo: new Blob(['p']) };
    act(() => root.render(createElement(GalleryScreen, {
      filter: 'Pictures', onFilter: () => {}, pictures: [made, pic], newCount: 0, current: undefined,
      onPick: () => {}, onAddPhotos: () => {}, onDelete: () => {}, onTexta: () => {},
    })));
    const tags = [...el.querySelectorAll('.tile-tag')].map((t) => t.textContent);
    expect(tags).toEqual(['MADE', 'PICTURE']);
    expect(el.querySelector('[aria-label="Trace Bunny riding a bike drawing"]')).toBeTruthy();
  });
});
