import './ui/styles.css';
import { GameEngine } from './GameEngine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

if (canvas && hudRoot) {
  const engine = new GameEngine(canvas, hudRoot);
  (window as unknown as { __AETHELGARD__?: GameEngine }).__AETHELGARD__ = engine;
}
