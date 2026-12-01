import { getBlock } from '../blocks/registry';
import { icon } from './icons';
import { blockName, t, type Lang } from './i18n';

export function createHotbar(root: HTMLElement, images: Map<string, string>, onLibrary: () => void) {
  const slots = ['cube_wood', 'cube_stone', 'cube_brick', 'cube_glass', 'pillar_stone',
    'slab_wood', 'stair_stone', 'ramp_wood', 'cube_concrete'];
  let active = 0;
  let lang: Lang = 'ar';

  const draw = () => {
    root.innerHTML = `
      <p id="current">${blockName(lang, getBlock(slots[active]))}</p>
      <div class="slots">${slots.map((id, i) => `
        <button class="slot${i === active ? ' active' : ''}" data-slot="${i}" title="${blockName(lang, getBlock(id))}">
          <img src="${images.get(id)}" alt=""><small>${i + 1}</small>
        </button>`).join('')}
        <button class="slot" data-library title="${t(lang, 'library')} (E)">${icon('library')}<small>E</small></button>
      </div>`;
  };

  root.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (button?.dataset.slot) select(Number(button.dataset.slot));
    else if (button?.hasAttribute('data-library')) onLibrary();
  });

  function select(index: number): void {
    active = (index + slots.length) % slots.length;
    draw();
  }
  draw();

  return {
    select,
    scroll: (step: number) => select(active + step),
    selected: () => slots[active],
    /** Selects the block if it is already on the bar, otherwise replaces the active slot. */
    assign(id: string): void {
      const at = slots.indexOf(id);
      if (at >= 0) return select(at);
      slots[active] = id;
      draw();
    },
    setLang(next: Lang): void {
      lang = next;
      draw();
    },
  };
}
