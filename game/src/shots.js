// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// Staged scenes for the screenshots: they set the player's footing and gaze,
// light the torch, and leave the world exactly as the seed generated it.

import { MODE } from './game.js';
import { STAND_Y } from './config.js';
import { miraAmbient } from './comms.js';

export const SHOTS = {
  start: 'the camp and the shaft from above',
  darkdeep: 'a sapphire vault in the dark',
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

  if (name === 'darkdeep') {
    // On the landing of the worked vault, above its two steps: the pier's
    // sapphire seam stands lit at mid-frame, the hall behind it black.
    player.x = 30.5;
    player.y = 167;
    player.z = 23.2;
    player.yaw = 0;
    player.pitch = -0.06;
    player.gems = { amber: 2, sapphire: 6, emerald: 0, opal: 0 };
  } else if (name === 'hollows') {
    player.x = 23.5;
    player.y = 103.2;
    player.z = 27.5;
    player.yaw = -0.38;
    player.pitch = -0.03;
    player.gems = { amber: 4, sapphire: 9, emerald: 7, opal: 3 };
  } else if (name === 'heart') {
    // Close in on the gem, so it hangs above its gold-trimmed plinth.
    player.x = 20.5;
    player.y = 11.2;
    player.z = 35.2;
    player.yaw = 0;
    player.pitch = 0.07;
    player.gems = { amber: 4, sapphire: 9, emerald: 12, opal: 6 };
  }

  player.depth = Math.max(0, STAND_Y - player.y);
  hud.setDepth(player.depth);
  hud.setGems(player.gems);
  hud.setHearts(player.hearts);
  hud.setTorches(player.torches);
  hud.setSlot(0);

  // The panel and the radio must belong to this depth, not to the camp: steady
  // rock in the Darkdeep, a tremor building at 205 m, a magma surge at 297 m.
  hud.setComms(miraAmbient(player.depth));
  if (name === 'darkdeep') hud.setHazard(game.hazard.stage(player.depth, 'stable'));
  else if (name === 'hollows') hud.setHazard(game.hazard.stage(player.depth, 'tremor'));
  else if (name === 'heart') hud.setHazard(game.hazard.stage(player.depth, 'lava'));

  game.stageStill();
}
