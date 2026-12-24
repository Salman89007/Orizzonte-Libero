import './styles/main.css';
import { GameEngine } from './core/GameEngine';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) {
    throw new Error('Missing #game-canvas or #ui-root mount elements');
  }

  const engine = new GameEngine(canvas, uiRoot);
  await engine.init();
}

bootstrap().catch((err) => {
  console.error('[Orizzonte Libero] Fatal startup error:', err);
  const uiRoot = document.getElementById('ui-root');
  if (uiRoot) {
    uiRoot.innerHTML = `
      <div style="padding:32px;color:#fff;font-family:sans-serif;background:#111;height:100%;">
        <h2>Orizzonte Libero — Initialization Error</h2>
        <pre style="margin-top:12px;color:#ff8080;white-space:pre-wrap;">${String(err)}</pre>
      </div>
    `;
  }
});
