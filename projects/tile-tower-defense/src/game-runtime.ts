import type { PreparedArt } from './preload';
import Phaser from 'phaser';
import { IslandScene } from './IslandScene';
import { UI } from './ui';
import { GameAudio } from './audio';
import { ResultScreen } from './result-screen';
import { StatisticsPanel } from './statistics';
import type { GameStore } from './store';
import type { GameplayTutorial } from './gameplay-tutorial';

export type GameLoadProgress = { stage: 'assets' | 'scene'; progress?: number };

export function startGame(store: GameStore, art: PreparedArt, tutorial: GameplayTutorial) {
  return new Promise<void>((resolve, reject) => {
    const scene = new IslandScene(store, {
      art,
      failed: reject,
      ready: () => {
        try {
          new UI(store, scene, tutorial);
          new GameAudio(store, scene);
          new ResultScreen(store);
          new StatisticsPanel(store);
          resolve();
        } catch (error) {
          reject(error);
        }
      },
    });
    new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#c6d3d6',
      pixelArt: false,
      antialias: true,
      roundPixels: true,
      scale: { mode: Phaser.Scale.RESIZE },
      audio: { noAudio: true },
      scene: [scene],
      banner: false,
    });
  });
}
