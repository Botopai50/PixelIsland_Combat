import './style.css';
import { loadHeroSpriteSheet } from './engine/character/HeroBillboardSprites';
import { loadHeroFullBodySheet } from './engine/character/HeroFullBodyBillboard';
import { Game } from './game/Game';

const app = document.getElementById('app')!;
void Promise.all([loadHeroSpriteSheet(), loadHeroFullBodySheet()]).then(async () => {
  if (new URLSearchParams(location.search).has('exportHeroSheet')) {
    app.style.cssText = 'color:#eef;font:14px monospace;padding:20px;background:#111;min-height:100vh;';
    app.textContent = 'Gerando folha completa do herói (todas as animações × todos os ângulos)...';
    const { exportHeroFullSpritesheet } = await import('./engine/ui/HeroSheetExporter');
    const res = await exportHeroFullSpritesheet();
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Heroi_Todas_Animacoes_Todos_Angulos.png';
    a.textContent = `Baixar PNG (${res.width}x${res.height}, ${res.frames} poses × ${res.angles} ângulos)`;
    a.style.cssText = 'color:#7ff;font-size:16px;display:block;margin-bottom:12px;';
    const pre = document.createElement('pre');
    pre.textContent = res.layoutText;
    app.textContent = '';
    app.appendChild(a);
    app.appendChild(pre);
    a.click();
    return;
  }
  const game = new Game(app);
  // acesso pelo console para experimentos: window.game
  (window as unknown as { game: Game }).game = game;
}).catch(error => {
  console.error(error);
  app.textContent = 'Não foi possível iniciar o jogo.';
});
