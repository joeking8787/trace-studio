import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeminiHandoffDialog, HANDOFF_MESSAGES } from '../components/GeminiHandoffDialog';
import {
  clearPending, copyText, GEMINI_URL, handoffPrompt, loadPending, PasteDenied, PENDING_MS, readClipboardImage, savePending,
} from '../lib/make/handoff';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const writeText = vi.fn();
const read = vi.fn();
const setClipboard = (c: unknown) => Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true });
const imageItem = (type = 'image/png') => ({ types: ['text/plain', type], getType: async (t: string) => new Blob(['img'], { type: t }) });

beforeEach(() => {
  localStorage.clear();
  writeText.mockReset().mockResolvedValue(undefined);
  read.mockReset();
  setClipboard({ writeText, read });
});
afterEach(() => setClipboard(undefined));

describe('hand-off helpers', () => {
  it('asks Gemini for an image with the colouring-page instructions', () => {
    const p = handoffPrompt('a bunny riding a bike');
    expect(p.startsWith('Create an image: ')).toBe(true);
    expect(p).toContain('The picture: a bunny riding a bike.');
    expect(p).toContain('suitable for children');
  });

  it('remembers the hand-off for 30 minutes', () => {
    savePending('a cat', 1000);
    expect(loadPending(1000 + 60_000)).toEqual({ words: 'a cat', at: 1000 });
    expect(loadPending(1000 + PENDING_MS + 1)).toBeNull();
    clearPending();
    expect(loadPending(1000)).toBeNull();
    localStorage.setItem('trace.handoff', 'not json');
    expect(loadPending()).toBeNull();
  });

  it('copies with the Clipboard API', async () => {
    expect(await copyText('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('reads the first copied picture', async () => {
    read.mockResolvedValue([{ types: ['text/plain'], getType: vi.fn() }, imageItem('image/jpeg')]);
    const pic = await readClipboardImage();
    expect(pic?.type).toBe('image/jpeg');
  });

  it('returns null when what is copied is not a picture', async () => {
    read.mockResolvedValue([{ types: ['text/plain'], getType: vi.fn() }]);
    expect(await readClipboardImage()).toBeNull();
  });

  it('says paste is denied when not allowed or not supported', async () => {
    read.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await expect(readClipboardImage()).rejects.toBeInstanceOf(PasteDenied);
    setClipboard({ writeText });
    await expect(readClipboardImage()).rejects.toBeInstanceOf(PasteDenied);
  });
});

describe('Gemini hand-off dialog', () => {
  let root: Root;
  let el: HTMLDivElement;
  const onKeep = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    onKeep.mockReset();
    onClose.mockReset();
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
  });
  afterEach(() => {
    act(() => root.unmount());
    el.remove();
  });

  const $ = (sel: string) => el.querySelector(sel) as HTMLElement | null;
  const byText = (text: string) => [...el.querySelectorAll('button, a')].find((b) => b.textContent?.includes(text)) as HTMLElement | undefined;
  const type = (text: string) => {
    const input = $('#make-words') as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      set.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  /** Clicks the Open Gemini link; returns whether the iPad would have followed it. */
  const openGemini = (label = 'Open Gemini') => {
    const link = byText(label)!;
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => { link.dispatchEvent(ev); });
    return !ev.defaultPrevented;
  };
  const show = (pending: { words: string; at: number } | null = null) =>
    act(() => root.render(createElement(GeminiHandoffDialog, { pending, onClose, onKeep })));
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  it('links to Gemini, copies the request, and waits for the picture', async () => {
    show();
    const link = byText('Open Gemini') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(GEMINI_URL);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(el.textContent).toContain('press and hold');
    type('a bunny riding a bike');
    expect(openGemini()).toBe(true);
    expect(writeText).toHaveBeenCalledWith(handoffPrompt('a bunny riding a bike'));
    expect(loadPending()?.words).toBe('a bunny riding a bike');
    await flush();
    expect(el.textContent).toContain('Got your picture?');
    expect(byText('Paste Picture')).toBeTruthy();
  });

  it('does nothing without words', () => {
    show();
    expect(openGemini()).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('keeps blocked words from going to Gemini', () => {
    show();
    type('a scary zombie');
    expect(openGemini()).toBe(false);
    expect($('[role=alert]')?.textContent).toBe(HANDOFF_MESSAGES.blocked);
    expect(writeText).not.toHaveBeenCalled();
    expect(loadPending()).toBeNull();
  });

  it('opens at Paste Picture when coming back, and keeps the pasted picture', async () => {
    savePending('a cat');
    read.mockResolvedValue([imageItem()]);
    show(loadPending());
    expect(el.textContent).toContain('“a cat”');
    await act(async () => byText('Paste Picture')!.click());
    await flush();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onKeep.mock.calls[0][1]).toBe('a cat');
    expect(loadPending()).toBeNull();
  });

  it('explains when nothing is copied yet, or paste is not allowed', async () => {
    show({ words: 'a cat', at: Date.now() });
    read.mockResolvedValue([{ types: ['text/plain'], getType: vi.fn() }]);
    await act(async () => byText('Paste Picture')!.click());
    await flush();
    expect($('[role=alert]')?.textContent).toBe(HANDOFF_MESSAGES.noPicture);
    read.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await act(async () => byText('Paste Picture')!.click());
    await flush();
    expect($('[role=alert]')?.textContent).toBe(HANDOFF_MESSAGES.denied);
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('takes a picture from Photos instead', () => {
    show({ words: 'a cat', at: Date.now() });
    const input = el.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['img'], 'gemini.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onKeep).toHaveBeenCalledWith(file, 'a cat');
  });

  it('copies the words again on request', async () => {
    show({ words: 'a cat', at: Date.now() });
    await act(async () => byText('Copy the words again')!.click());
    expect(writeText).toHaveBeenCalledWith(handoffPrompt('a cat'));
    expect(byText('Copied!')).toBeTruthy();
  });

  it('Cancel forgets the hand-off', () => {
    savePending('a cat');
    show(loadPending());
    act(() => byText('Cancel')!.click());
    expect(onClose).toHaveBeenCalled();
    expect(loadPending()).toBeNull();
  });
});
