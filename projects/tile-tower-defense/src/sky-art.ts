import Phaser from 'phaser';

/** Distant, non-interactive islands. Water fades into the cloud bank. */
export function skyIslet(scene: Phaser.Scene) {
  const key = 'sky-islet';
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 144, 112)!;
    const ctx = texture.context;
    // Chipped vertical columns with a dark side and a mossy crown.
    for (let i = 0; i < 32; i++) {
      const x = 8 + i * 4,
        slope = Math.abs(i - 16);
      const y = 35 + Math.floor(slope / 4) + (i % 3);
      const h = 12 + Math.floor((16 - slope) * 1.5) + ((i * 7) % 11);
      ctx.fillStyle = i > 16 ? '#50798a' : '#708c91';
      ctx.fillRect(x, y, 4, h);
      ctx.fillStyle = i % 3 ? '#3e62785e' : '#c6cba950';
      ctx.fillRect(x, y + 6, 3, h - 9);
      ctx.fillStyle = '#527b71';
      ctx.fillRect(x, y - 2, 4, 7 + (i % 4));
      ctx.fillStyle = '#90a976';
      ctx.fillRect(x, y - 4, 4, 6);
      ctx.fillStyle = '#c2cc89';
      ctx.fillRect(x, y - 5, 4, 2);
    }
    for (const [x, h] of [
      [22, 13],
      [37, 22],
      [51, 15],
      [87, 25],
      [101, 19],
      [109, 12],
    ]) {
      for (let y = 0; y < h; y += 2) {
        const w = Math.floor(y / 4) + 1;
        ctx.fillStyle = '#497674';
        ctx.fillRect(x - w, 34 - h + y, 2 * w, 3);
        ctx.fillStyle = '#729170';
        ctx.fillRect(x - w, 34 - h + y, w, 2);
      }
    }
    const fall = ctx.createLinearGradient(0, 34, 0, 110);
    fall.addColorStop(0, '#e1fff6');
    fall.addColorStop(0.45, '#a1e2ea');
    fall.addColorStop(1, '#bde6ee00');
    ctx.fillStyle = fall;
    for (const [x, w] of [
      [60, 8],
      [69, 3],
      [75, 2],
    ]) {
      ctx.fillRect(x, 33, w, 76);
    }
    ctx.fillStyle = '#f9fff3';
    ctx.fillRect(61, 35, 2, 24);
    ctx.fillRect(66, 60, 2, 11);
    for (const [x, y] of [
      [4, 15],
      [15, 9],
      [27, 14],
    ]) {
      ctx.fillStyle = '#527688';
      ctx.fillRect(x, y, 3, 1);
      ctx.fillRect(x + 5, y, 3, 1);
      ctx.fillRect(x + 3, y + 1, 2, 1);
    }
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  return scene.add.image(0, 0, key).setDepth(-915);
}
