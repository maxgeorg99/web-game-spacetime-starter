import Phaser from 'phaser';

// Coordinates in the 192 px cell, with the path at (96, 133). The torch
// hits first, skips once and comes to rest clear of the goblin's feet.
const fall = [
  // Body x, y, angle, torch x, y, angle, free hand x, y
  [93, 97, 0, 44, 109, 0, 125, 92],
  [99, 99, -18, 38, 118, -35, 128, 99],
  [105, 103, -39, 34, 114, -51, 132, 110],
  [110, 109, -55, 32, 118, -38, 134, 118],
  [110, 112, -46, 32, 118, -38, 135, 120],
] as const;

/** Build once so the normal sprite animation handles mirroring, fading and cleanup. */
export function torchGoblinFall(scene: Phaser.Scene) {
  const key = 'torch-goblin-fall';
  const size = 192;
  const count = 2 + fall.length;
  if (!scene.textures.exists(key)) {
    const source = scene.textures.get('death/torch_goblin').getSourceImage() as HTMLImageElement;
    const texture = scene.textures.createCanvas(key, size * count, size)!;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const ctx = texture.context;
    ctx.imageSmoothingEnabled = false;
    for (let frame = 0; frame < count; frame++) {
      const left = frame * size;
      texture.add(frame, 0, left, 0, size, size);
      if (frame < 2) {
        ctx.drawImage(source, left, 0, size, size, left - (29 - frame), -8, size, size);
        continue;
      }

      // The third source frame has a clean gap between hand and torch.
      // Split the crop at y=116 so neither silhouette picks up stray pixels.
      const [x, y, angle, tx, ty, tilt, handX, handY] = fall[frame - 2];
      const release = 2 * size;
      ctx.fillStyle = 'rgba(24, 29, 46, 0.3)';
      ctx.beginPath();
      ctx.ellipse(left + x, 126, 30, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(left + tx, 128, 24, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(left + x, y);
      ctx.scale(1, frame === 6 ? 0.73 : frame === 5 ? 0.84 : 1);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.drawImage(source, release + 76, 76, 60, 32, -37, -29, 60, 32);
      ctx.drawImage(source, release + 76, 108, 65, 8, -37, 3, 65, 8);
      ctx.drawImage(source, release + 90, 116, 52, 19, -23, 11, 52, 19);
      ctx.restore();
      ctx.save();
      ctx.drawImage(source, release + 137, 94, 15, 12, left + handX - 7, handY - 6, 15, 12);
      ctx.translate(left + tx, ty);
      ctx.rotate((tilt * Math.PI) / 180);
      ctx.drawImage(source, release + 40, 96, 33, 20, -24, -21, 33, 20);
      ctx.drawImage(source, release + 40, 116, 46, 23, -24, -1, 46, 23);
      ctx.restore();
    }
    texture.refresh();
  }
  return scene.anims.generateFrameNumbers(key, { start: 0, end: count - 1 });
}
