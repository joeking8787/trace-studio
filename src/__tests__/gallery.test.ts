/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GalleryScreen, type GalleryFilter } from '../components/GalleryScreen';
import { CATEGORIES, STENCILS } from '../data/stencils';
import type { PictureRecord } from '../lib/db';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('library drawings', () => {
  const girls = STENCILS.filter((s) => s.category === 'Girls');

  it('has the 16 drawings split from the sheet, each its own file', () => {
    expect(girls).toHaveLength(16);
    for (const s of girls) {
      expect(s.src).toBe(`library/${s.id}.png`);
      const file = join(process.cwd(), 'public', s.src!);
      expect(existsSync(file)).toBe(true);
      const png = readFileSync(file);
      // Square, with an alpha channel (colour type 6), so the paper is see-through.
      expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
      expect(png[25]).toBe(6);
    }
  });

  it('gives every drawing a different id and a known category', () => {
    expect(new Set(STENCILS.map((s) => s.id)).size).toBe(STENCILS.length);
    for (const s of STENCILS) {
      expect(CATEGORIES).toContain(s.category);
      expect(!!s.d !== !!s.src).toBe(true);
    }
  });
});

describe('one gallery', () => {
  let root: Root;
  let el: HTMLDivElement;
  const pic = (id: string, texta: boolean): PictureRecord => ({
    id, name: `Pic ${id}`, createdAt: 0, source: 'photos', photo: new Blob(['p']),
    ...(texta ? { texta: new Blob(['t']) } : {}),
  });
  const pictures = [pic('a', false), pic('b', true)];
  const onTexta = vi.fn();
  const onPick = vi.fn();

  const show = (filter: GalleryFilter) => act(() => root.render(createElement(GalleryScreen, {
    filter, onFilter: () => {}, pictures, newCount: 0, current: undefined, onPick,
    onAddPhotos: () => {}, onDelete: () => {}, onTexta,
  })));
  const tiles = () => [...el.querySelectorAll('.grid .tile')].map((t) => t.getAttribute('aria-label'));
  const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  const click = (b: Element) => act(() => (b as HTMLButtonElement).click());

  beforeEach(() => {
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    el = document.createElement('div');
    document.body.append(el);
    root = createRoot(el);
  });
  afterEach(() => {
    act(() => root.unmount());
    el.remove();
    vi.clearAllMocks();
  });

  it('shows added pictures, their texta colourings and the library together, with no My Pictures tab', () => {
    show('All');
    expect(el.querySelector('[role="tab"]')).toBeNull();
    expect(el.textContent).not.toContain('My Pictures');
    expect(tiles()).toEqual([
      'Trace Pic a picture', 'Trace Pic b picture', 'Trace Pic b texta colouring',
      ...STENCILS.map((s) => `Trace ${s.name}`),
    ]);
  });

  it('narrows to texta colourings or to one kind of drawing', () => {
    show('Texta');
    expect(tiles()).toEqual(['Trace Pic b texta colouring']);
    show('Girls');
    expect(tiles()).toHaveLength(16);
    expect(tiles()).toContain('Trace Rainy Day');
  });

  it('colours the chosen pictures in with textas', () => {
    show('All');
    click(button('Select'));
    click(el.querySelector('[aria-label="Select Pic a picture"]')!);
    expect(button('Texta Colour').disabled).toBe(false);
    click(button('Texta Colour'));
    expect(onTexta).toHaveBeenCalledWith(['a']);
  });

  it('asks before colouring a picture in again, and does nothing when told no', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show('All');
    click(button('Select'));
    click(button('Select All'));
    click(button('Texta Colour'));
    expect(confirm).toHaveBeenCalled();
    expect(onTexta).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    click(button('Texta Colour'));
    expect(onTexta).toHaveBeenCalledWith(['a', 'b']);
  });

  it('has no Black Sketch or Search Online', () => {
    show('All');
    click(button('Select'));
    expect(el.textContent).not.toContain('Black Sketch');
    expect(el.textContent).not.toContain('Sketches');
    expect(el.textContent).not.toContain('Search');
  });

  it('keeps library drawings out of a selection', () => {
    show('All');
    click(button('Select'));
    const lib = el.querySelector('[aria-label="Select Rainy Day"]') as HTMLButtonElement;
    expect(lib.disabled).toBe(true);
  });
});
