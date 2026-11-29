// Staged scenes for the screenshots: they set the player's footing and gaze,
// light the torch, and leave the world exactly as the seed generated it.

import { MODE } from './game.js';
import { STAND_Y } from './config.js';

export const SHOTS = {
  start: 'the camp and the shaft from above',
  camp: 'first person at the camp',
  hollows: 'a torch in the Crystal Hollows',
  heart: 'the Heart of the Mountain',
};

/** Put the game into one of the staged scenes. */
export function stageShot(name, game) {
  const { player, hud } = game;

  if (name === 'start') {
    game.startTitle();
    hud.showHud(false);
    hud.showTitle(true);
    return;
  }

  hud.showHud(true);
  hud.showTitle(false);
  hud.hideEnd();

  if (name === 'camp') {
    player.x = 20.5;
    player.y = STAND_Y;
    player.z = 32.4;
    player.yaw = 0;
    player.pitch = -0.02;
    player.gems = { amber: 0, sapphire: 0, emerald: 0, opal: 0 };
  } else if (name === 'hollows') {
    player.x = 20.5;
    player.y = 103.2;
    player.z = 27.5;
    player.yaw = -0.25;
    player.pitch = 0.06;
    player.gems = { amber: 4, sapphire: 9, emerald: 7, opal: 3 };
    player.depth = Math.max(0, STAND_Y - player.y);
  } else if (name === 'heart') {
    player.x = 20.5;
    player.y = 9;
    player.z = 19.5;
    player.yaw = Math.PI;
    player.pitch = 0.26;
    player.gems = { amber: 4, sapphire: 9, emerald: 12, opal: 6 };
    player.depth = Math.max(0, STAND_Y - player.y);
  }

  player.depth = Math.max(0, STAND_Y - player.y);
  hud.setDepth(player.depth);
  hud.setGems(player.gems);
  hud.setHearts(player.hearts);
  hud.setTorches(player.torches);
  hud.setSlot(0);
  game.stageStill();
}
