import { BUILTIN_IMAGES, PALETTE } from '../blocks/palette';
import { BLOCKS, CATEGORIES, getBlock, type Category } from '../blocks/registry';
import type { Brush } from '../building/editor';
import { CAR_COLORS, CAR_STYLES, type CarStyle } from '../vehicle/options';
import { icon } from './icons';
import { blockName, t, type Lang } from './i18n';

export function createLibrary(
  root: HTMLElement,
  images: Map<string, string>,
  selected: () => string,
  onPick: (id: string) => void,
  onClose: () => void,
  pictures: {
    brush: Brush;
    ids: () => string[];
    source: (id: string) => string;
    /** Resolves to the new picture's id. */
    upload: (file: File) => Promise<string>;
  },
  car: {
    look: () => { style: CarStyle; color: number };
    change: (style: CarStyle, color: number) => void;
    summon: () => void;
  },
) {
  let lang: Lang = 'ar';
  let category: Category | 'all' = 'all';
  let query = '';
  let failed = false;
  const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });

  const list = () => {
    const found = BLOCKS.filter((b) => (category === 'all' || b.category === category)
      && blockName(lang, b).toLowerCase().includes(query.trim().toLowerCase()));
    root.querySelector('.grid')!.innerHTML = found.length
      ? found.map((b) => `
        <button class="item${b.id === selected() ? ' active' : ''}" data-id="${b.id}">
          <img src="${images.get(b.id)}" alt=""><span>${blockName(lang, b)}</span>
        </button>`).join('')
      : `<p>${t(lang, 'none')}</p>`;
  };

  const draw = () => {
    root.innerHTML = `
      <header><h2>${t(lang, 'library')}</h2><button data-close title="${t(lang, 'close')}" aria-label="${t(lang, 'close')}">${icon('close')}</button></header>
      <input type="search" placeholder="${t(lang, 'search')}" aria-label="${t(lang, 'search')}">
      <section>
        <b>${t(lang, 'color')}</b>
        <div class="swatches">${PALETTE.map((hex, i) =>
          `<button data-color="${i}" style="background:${hex}" aria-label="${t(lang, 'color')} ${i + 1}"
            class="${i === pictures.brush.color ? 'active' : ''}"></button>`).join('')}</div>
        <b>${t(lang, 'pictures')}</b>
        <div class="strip">${[...BUILTIN_IMAGES, ...pictures.ids()].map((id) =>
          `<button data-image="${id}" class="${id === pictures.brush.image ? 'active' : ''}"><img src="${pictures.source(id)}" alt=""></button>`).join('')}
          <button data-upload title="${t(lang, 'upload')}" aria-label="${t(lang, 'upload')}">＋</button></div>
        <p class="error" role="alert">${failed ? t(lang, 'badImage') : ''}</p>
        <b>${t(lang, 'car')}</b>
        <div class="car-row">${CAR_STYLES.map((s) =>
          `<button data-style="${s}" class="${s === car.look().style ? 'active' : ''}">${t(lang, s)}</button>`).join('')}</div>
        <div class="swatches">${CAR_COLORS.map((hex, i) =>
          `<button data-car-color="${i}" style="background:${hex}" aria-label="${t(lang, 'color')} ${i + 1}"
            class="${i === car.look().color ? 'active' : ''}"></button>`).join('')}</div>
        <button class="summon" data-summon>${icon('car')} ${t(lang, 'summonCar')}</button>
      </section>
      <nav>${(['all', ...CATEGORIES] as const).map((c) =>
        `<button data-category="${c}" class="${c === category ? 'active' : ''}">${t(lang, c)}</button>`).join('')}</nav>
      <div class="grid"></div>`;
    const search = root.querySelector('input')!;
    search.value = query;
    search.addEventListener('input', () => {
      query = search.value;
      list();
    });
    list();
  };

  /** Choosing a colour or picture also takes a block that can show it. */
  const take = (material: 'paint' | 'picture') => {
    const current = getBlock(selected());
    if (current.material === material) return onPick(current.id);
    onPick(material === 'paint' ? 'cube_paint' : 'panel_picture');
  };

  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      pictures.brush.image = await pictures.upload(chosen);
      failed = false;
    } catch (error) {
      console.warn(error);
      failed = true;
    }
    draw();
  });

  root.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button) return;
    if (button.hasAttribute('data-close')) onClose();
    else if (button.dataset.style || button.dataset.carColor) {
      const look = car.look();
      car.change((button.dataset.style as CarStyle) ?? look.style, Number(button.dataset.carColor ?? look.color));
      const top = root.scrollTop;
      draw();
      root.scrollTop = top;
    } else if (button.hasAttribute('data-summon')) car.summon();
    else if (button.dataset.id) onPick(button.dataset.id);
    else if (button.dataset.color) {
      pictures.brush.color = Number(button.dataset.color);
      take('paint');
    } else if (button.dataset.image) {
      pictures.brush.image = button.dataset.image;
      take('picture');
    } else if (button.hasAttribute('data-upload')) file.click();
    else if (button.dataset.category) {
      category = button.dataset.category as Category | 'all';
      draw();
    }
  });

  return {
    setOpen(open: boolean): void {
      root.hidden = !open;
      if (open) draw();
    },
    isOpen: () => !root.hidden,
    setLang(next: Lang): void {
      lang = next;
      query = '';
    },
  };
}
