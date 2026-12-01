import { icon, LOGO } from './icons';
import { t, type Lang } from './i18n';

/** Title screen shown once per launch, before the menu. */
export function createWelcome(root: HTMLElement, onStart: () => void) {
  let lang: Lang = 'ar';
  let blocks: string[] = [];

  const draw = () => {
    root.innerHTML = `
      <div class="blocks" aria-hidden="true">${blocks.map((src) => `<img src="${src}" alt="">`).join('')}</div>
      <h1>${LOGO}<bdi>${t(lang, 'title')}</bdi></h1>
      <p>${t(lang, 'tagline')}</p>
      <button data-start>${icon('play')}${t(lang, 'play')}</button>`;
  };

  root.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-start]')) onStart();
  });

  return {
    setLang(next: Lang): void {
      lang = next;
      draw();
    },
    setBlocks(images: string[]): void {
      blocks = images;
      draw();
    },
    hide(): void {
      root.hidden = true;
    },
  };
}
