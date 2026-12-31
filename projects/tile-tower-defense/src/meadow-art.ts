import type { BiomeId } from '../shared/config/biomes';

// Palettes run from the outline through the shadow and lit faces to the top edge.
const stone = {
  sky: ['#393f39', '#545e56', '#818678', '#a3ac94', '#d7d4ae'],
  highlands: ['#36333f', '#514d59', '#706977', '#968993', '#d5c1ab'],
  ocean: ['#123840', '#19515b', '#337982', '#59a59a', '#a7d6b3'],
  volcano: ['#291d31', '#423043', '#614960', '#85677b', '#bc9491'],
};
/** Small scenery baked into the empty tile only. All coordinates are relative to its center. */
export function paintMeadow(ctx: CanvasRenderingContext2D, biome: BiomeId, variant: number) {
  const rock = stone[biome];
  function polygon(fill: string, points: number[], outline?: string) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) {
      ctx.lineTo(points[i], points[i + 1]);
    }
    ctx.closePath();
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function shadow(x: number, y: number, r: number) {
    ctx.fillStyle = '#19122366';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.39, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function boulder(x: number, y: number, scale: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    shadow(2, 1, 16);
    polygon(rock[1], [-12, -1, -9, -14, -2, -19, 8, -17, 12, -11, 13, 0, 5, 4, -6, 3], rock[0]);
    polygon(rock[2], [-12, -1, -9, -14, 0, -10, -2, 2, -7, 3]);
    polygon(rock[3], [-9, -14, -2, -19, 8, -17, 10, -13, 0, -10]);
    polygon(rock[4], [-9, -14, -2, -19, 7, -17, -2, -17, -7, -13]);
    polygon(rock[0], [5, 4, 7, -6, 10, 1]);
    ctx.restore();
  }
  function foliage(x: number, y: number, scale: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    shadow(0, 0, 15);
    if (biome === 'sky') {
      // Layer overlapping leaf cushions with a few sunlit leaves.
      for (const [cx, cy, r] of [
        [-8, -5, 7],
        [1, -9, 10],
        [9, -4, 6],
        [-2, -3, 6],
      ]) {
        for (const [color, dy, radius] of [
          ['#25492d', 0, r + 1],
          ['#407336', -1, r],
          ['#78a93e', -3, r - 2],
        ] as const) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(cx, cy + dy, radius, radius * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#bad95f';
        ctx.fillRect(cx - 3, cy - r + 1, 4, 2);
        ctx.fillRect(cx + 2, cy - r + 3, 2, 2);
      }
    } else if (biome === 'highlands') {
      // Windblown tussocks of dry grass and short heather stems.
      for (let i = 0; i < 15; i++) {
        const dx = ((i * 7) % 23) - 11;
        const dy = -(6 + ((i * 5) % 11));
        ctx.strokeStyle = ['#65572d', '#a38b42', '#e2c073'][i % 3];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dx, 0);
        ctx.quadraticCurveTo(dx - 2, dy * 0.7, dx - 6, dy);
        ctx.stroke();
        if (i % 4 === 0) {
          ctx.fillStyle = '#ae6683';
          ctx.fillRect(dx - 7, dy, 4, 5);
          ctx.fillStyle = '#f8b8b2';
          ctx.fillRect(dx - 7, dy, 3, 2);
        }
      }
    } else if (biome === 'ocean') {
      // A branching sea fan, with thinner, lighter tips.
      ctx.lineCap = 'round';
      for (const [color, width] of [
        ['#713549', 5],
        ['#e36a58', 3],
        ['#ffb286', 1],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-2, -8);
        ctx.lineTo(1, -13);
        ctx.lineTo(0, -20);
        for (const sign of [-1, 1]) {
          ctx.moveTo(-1, -6);
          ctx.lineTo(9 * sign, -9);
          ctx.lineTo(10 * sign, -16);
          ctx.moveTo(9 * sign, -10);
          ctx.lineTo(15 * sign, -11);
          ctx.lineTo(16 * sign, -15);
          ctx.moveTo(1, -13);
          ctx.lineTo(5 * sign, -16);
          ctx.lineTo(5 * sign, -19);
        }
        ctx.stroke();
      }
    } else {
      // Low, dark basalt shelves, with small embers in the gaps.
      ctx.scale(1, 0.6);
      boulder(-7, 1, 0.69);
      boulder(4, 4, 0.53);
      boulder(13, 2, 0.29);
      ctx.fillStyle = '#ed7742';
      ctx.fillRect(-6, 5, 5, 2);
      ctx.fillRect(6, -6, 3, 2);
    }
    ctx.restore();
  }
  function flowers(x: number, y: number) {
    for (const [dx, dy] of [
      [-6, 1],
      [1, -4],
      [7, 2],
    ]) {
      ctx.fillStyle = '#43512b';
      ctx.fillRect(x + dx, y + dy, 2, 6);
      ctx.fillStyle = biome === 'highlands' ? '#dca2f7' : '#fff6cf';
      ctx.fillRect(x + dx - 2, y + dy - 2, 6, 4);
      ctx.fillRect(x + dx, y + dy - 4, 2, 8);
      ctx.fillStyle = '#ffae35';
      ctx.fillRect(x + dx, y + dy - 1, 2, 2);
    }
  }
  function fissure() {
    for (const [color, width] of [
      ['#321c2b', 6],
      ['#de5022', 3],
      ['#ffb438', 1],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-26, 5);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-7, 2);
      ctx.lineTo(3, -2);
      ctx.lineTo(12, 1);
      ctx.lineTo(27, -5);
      ctx.moveTo(3, -2);
      ctx.lineTo(0, -8);
      ctx.lineTo(-9, -12);
      ctx.moveTo(-7, 2);
      ctx.lineTo(-4, 7);
      ctx.lineTo(-6, 13);
      ctx.stroke();
    }
  }
  switch (variant) {
    case 0:
      boulder(-10, 1, 0.64);
      boulder(4, 4, 1);
      boulder(17, 5, 0.38);
      break;
    case 2:
      foliage(9, 4, 1);
      foliage(-9, 6, 0.56);
      break;
    case 4:
      if (biome === 'volcano') {
        fissure();
      } else if (biome === 'ocean') {
        foliage(-8, 3, 0.86);
        boulder(6, 5, 0.58);
      } else {
        flowers(-7, 2);
      }
      break;
    case 6:
      boulder(-14, 2, 0.52);
      boulder(-3, 4, 0.29);
      break;
    case 7:
      boulder(10, 1, 0.78);
      foliage(-3, 6, 0.56);
      break;
    case 9:
      foliage(-10, 3, 0.75);
      if (biome === 'sky' || biome === 'highlands') {
        flowers(4, 4);
      }
      break;
    case 10:
      if (biome === 'volcano') {
        ctx.scale(-0.74, 0.7);
        fissure();
        boulder(-15, 6, 0.44);
      } else {
        boulder(12, 2, 0.47);
        foliage(-10, 3, 0.67);
      }
  }
}
