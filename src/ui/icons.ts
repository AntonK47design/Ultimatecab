import type { Outfit } from '../world/personKit';
import type { Wish } from '../config/rules';

/**
 * Wish symbols drawn with canvas primitives (no image assets): used for the
 * markers above waiting passengers and for the passenger card in the HUD.
 * Draws into a square of size s at (x, y).
 */
export function drawWishIcon(g: CanvasRenderingContext2D, wish: Wish, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const ink = '#2b2733';
  switch (wish) {
    case 'rush': {
      // stopwatch
      g.fillStyle = ink;
      g.fillRect(42, 6, 16, 10);
      g.fillRect(72, 18, 10, 10);
      g.beginPath();
      g.arc(50, 56, 36, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(50, 56, 28, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ff3d7f';
      g.beginPath();
      g.moveTo(50, 56);
      g.arc(50, 56, 28, -Math.PI / 2, 0.2);
      g.closePath();
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(50, 56);
      g.lineTo(50, 34);
      g.stroke();
      break;
    }
    case 'cake': {
      g.fillStyle = '#f6c2d2';
      g.fillRect(14, 50, 72, 36);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(14, 50);
      for (let i = 0; i <= 6; i++) g.quadraticCurveTo(14 + i * 12 - 6, 66, 14 + i * 12, 50);
      g.lineTo(86, 42);
      g.lineTo(14, 42);
      g.fill();
      g.fillStyle = '#8a5a3c';
      g.fillRect(14, 74, 72, 12);
      g.fillStyle = '#ff3d7f';
      g.fillRect(46, 18, 8, 24);
      g.fillStyle = '#ffc21a';
      g.beginPath();
      g.ellipse(50, 12, 6, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 4;
      g.strokeRect(14, 42, 72, 44);
      break;
    }
    case 'party': {
      // disco ball with sparkle
      g.fillStyle = ink;
      g.fillRect(48, 2, 4, 14);
      g.fillStyle = '#c9d6e3';
      g.beginPath();
      g.arc(50, 54, 36, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.beginPath();
      g.arc(50, 54, 36, 0, Math.PI * 2);
      g.clip();
      for (let yy = 18; yy < 92; yy += 12) {
        for (let xx = 14; xx < 90; xx += 12) {
          const v = (xx * 7 + yy * 13) % 5;
          g.fillStyle = ['#ffffff', '#9fb2c6', '#ff3d7f', '#1fd1c1', '#e3ebf3'][v];
          g.fillRect(xx, yy, 11, 11);
        }
      }
      g.restore();
      g.strokeStyle = ink;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(50, 54, 36, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#ffc21a';
      star(g, 84, 22, 12);
      break;
    }
    case 'tourist': {
      // camera
      g.fillStyle = ink;
      g.fillRect(30, 22, 26, 14);
      g.beginPath();
      g.roundRect(8, 30, 84, 56, 10);
      g.fill();
      g.fillStyle = '#1fd1c1';
      g.beginPath();
      g.arc(50, 58, 22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(50, 58, 12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffc21a';
      g.fillRect(70, 37, 14, 8);
      break;
    }
    case 'grandpa': {
      // Zzz
      g.fillStyle = '#7c9bb5';
      g.strokeStyle = ink;
      g.lineWidth = 5;
      const z = (x: number, y: number, s: number) => {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + s, y);
        g.lineTo(x, y + s);
        g.lineTo(x + s, y + s);
        g.lineWidth = s * 0.28;
        g.strokeStyle = ink;
        g.stroke();
      };
      z(8, 52, 40);
      z(52, 30, 28);
      z(78, 10, 18);
      break;
    }
    default: {
      // plain fare: dollar coin
      g.fillStyle = '#ffc21a';
      g.beginPath();
      g.arc(50, 50, 40, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 6;
      g.stroke();
      g.fillStyle = ink;
      g.font = '900 56px Nunito, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('$', 50, 54);
    }
  }
  g.restore();
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 ? r * 0.35 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

export interface Look {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  hat: 'none' | 'cap' | 'beanie' | 'bun';
  voicePitch: number;
  /** clothes and haircut of the 3D figure (made from the hat when missing) */
  outfit?: Outfit;
}

/** Cartoon face for the HUD passenger card. */
export function drawFace(g: CanvasRenderingContext2D, look: Look, s: number, mood: 'happy' | 'worried' | 'angry' = 'happy') {
  g.save();
  g.scale(s / 100, s / 100);
  g.fillStyle = look.shirt;
  g.beginPath();
  g.ellipse(50, 108, 42, 30, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = look.skin;
  g.beginPath();
  g.roundRect(22, 22, 56, 60, 18);
  g.fill();
  const o = look.outfit;
  if (o?.hair === 'long') {
    g.fillStyle = look.hair;
    g.beginPath();
    g.roundRect(16, 22, 14, 52, 7);
    g.roundRect(70, 22, 14, 52, 7);
    g.fill();
  }
  g.fillStyle = (look.hat === 'cap' || look.hat === 'beanie') && o ? o.accent : look.hair;
  if (o?.hair === 'bald') {
    // just a fringe of hair at the sides
    g.fillRect(20, 34, 6, 14);
    g.fillRect(74, 34, 6, 14);
  } else if (look.hat === 'cap') {
    g.fillRect(18, 16, 64, 16);
    g.fillRect(50, 26, 40, 8);
  } else if (look.hat === 'beanie') {
    g.beginPath();
    g.roundRect(18, 8, 64, 28, 12);
    g.fill();
  } else if (look.hat === 'bun') {
    g.beginPath();
    g.arc(50, 12, 12, 0, Math.PI * 2);
    g.fill();
    g.fillRect(20, 18, 60, 14);
  } else {
    g.fillRect(20, 16, 60, 16);
  }
  g.fillStyle = '#2b2733';
  g.fillRect(36, 46, 7, 10);
  g.fillRect(57, 46, 7, 10);
  g.strokeStyle = '#2b2733';
  g.lineWidth = 5;
  g.beginPath();
  if (mood === 'happy') g.arc(50, 62, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  else if (mood === 'worried') g.arc(50, 74, 8, 1.15 * Math.PI, 1.85 * Math.PI);
  else {
    g.moveTo(40, 70);
    g.lineTo(60, 68);
    g.moveTo(34, 42);
    g.lineTo(44, 46);
    g.moveTo(66, 42);
    g.lineTo(56, 46);
  }
  g.stroke();
  g.restore();
}
