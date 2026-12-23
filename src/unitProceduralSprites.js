/**
 * Детализированные процедурные 2D-спрайты (128×160, стопы на y=146) для всех юнитов,
 * у которых не было собственного отдельного изображения:
 * - Замок людей (militia, royal_griffin, swordsman, chaplain, paladin, archangel, seraph)
 * - Некрополис (ud_skeleton, ud_zombie, ud_wraith, ud_vampire, ud_lich, ud_dread_knight, ud_bone_dragon, ud_reaper)
 * - Цитадель стихий (el_pixie, el_air, el_water, el_earth, el_fire, el_energy, el_storm, el_phoenix)
 * - Враги и боссы (goblin, skeleton, orc, dark_knight, captain, elder_dragon, lich_archon, void_behemoth)
 */

const W = 128;
const H = 160;

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { c, ctx };
}

function lg(ctx, x1, y1, x2, y2, stops) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const [t, col] of stops) g.addColorStop(t, col);
  return g;
}

function rg(ctx, x, y, r1, r2, stops) {
  const g = ctx.createRadialGradient(x, y, r1, x, y, r2);
  for (const [t, col] of stops) g.addColorStop(t, col);
  return g;
}

function limb(ctx, x1, y1, x2, y2, w1, w2, cols, stroke = '#181412') {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * w1 * 0.5, y1 - ny * w1 * 0.5);
  ctx.lineTo(x2 - nx * w2 * 0.5, y2 - ny * w2 * 0.5);
  ctx.lineTo(x2 + nx * w2 * 0.5, y2 + ny * w2 * 0.5);
  ctx.lineTo(x1 + nx * w1 * 0.5, y1 + ny * w1 * 0.5);
  ctx.closePath();
  ctx.fillStyle = lg(ctx, x1 - nx * w1 * 0.5, y1 - ny * w1 * 0.5, x1 + nx * w1 * 0.5, y1 + ny * w1 * 0.5, [
    [0, cols[0]],
    [0.5, cols[1]],
    [1, cols[2] || cols[1]],
  ]);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function glow(ctx, x, y, r, inner, outer = 'rgba(0,0,0,0)') {
  ctx.fillStyle = rg(ctx, x, y, 2, r, [
    [0, inner],
    [1, outer],
  ]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function eyeDot(ctx, x, y, r, col) {
  glow(ctx, x, y, r * 3.2, col);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function boot(ctx, x, y, w = 13, h = 11, col = '#4a3525') {
  ctx.fillStyle = col;
  ctx.strokeStyle = '#18120e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.45, y - h);
  ctx.lineTo(x + w * 0.35, y - h);
  ctx.lineTo(x + w * 0.72, y - 2);
  ctx.quadraticCurveTo(x + w * 0.5, y + 2, x - w * 0.48, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawFeatheredWing(ctx, ox, oy, dir, scale, light, mid, dark, edge = '#2a2218') {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(dir * scale, scale);
  ctx.fillStyle = lg(ctx, 0, -40, 62, 24, [
    [0, light],
    [0.52, mid],
    [1, dark],
  ]);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(18, -46, 52, -52, 66, -24);
  ctx.lineTo(54, -10);
  ctx.lineTo(62, 2);
  ctx.lineTo(44, 6);
  ctx.lineTo(49, 18);
  ctx.lineTo(30, 14);
  ctx.lineTo(28, 26);
  ctx.lineTo(12, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.quadraticCurveTo(32, -32, 54, -20);
  ctx.moveTo(10, -4);
  ctx.quadraticCurveTo(28, -12, 48, 0);
  ctx.stroke();
  ctx.restore();
}

function drawDragonWing(ctx, ox, oy, dir, scale, bone, memTop, memBot) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(dir * scale, scale);
  ctx.fillStyle = lg(ctx, 6, -42, 56, 20, [
    [0, memTop],
    [1, memBot],
  ]);
  ctx.strokeStyle = '#181414';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(22, -46);
  ctx.lineTo(64, -36);
  ctx.quadraticCurveTo(48, -18, 56, -4);
  ctx.quadraticCurveTo(38, -2, 38, 18);
  ctx.quadraticCurveTo(22, 6, 12, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = bone;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(22, -46);
  ctx.lineTo(64, -36);
  ctx.moveTo(22, -46);
  ctx.lineTo(54, -5);
  ctx.moveTo(22, -46);
  ctx.lineTo(36, 16);
  ctx.stroke();
  ctx.restore();
}

// =====================================================================
//  ЗАМОК ЛЮДЕЙ
// =====================================================================

function bakeMilitia() {
  const { c, ctx } = makeCanvas();
  // Копьё за плечом
  limb(ctx, 88, 16, 94, 146, 5, 4.5, ['#c89862', '#8f6236', '#52341b']);
  ctx.fillStyle = lg(ctx, 84, 4, 92, 24, [[0, '#f4f8fc'], [0.5, '#adb9c7'], [1, '#586472']]);
  ctx.strokeStyle = '#1c2024';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(88, 2);
  ctx.lineTo(94, 19);
  ctx.lineTo(88, 24);
  ctx.lineTo(82, 19);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ноги
  limb(ctx, 51, 90, 48, 134, 12, 9.5, ['#6f5d49', '#524435', '#342a20']);
  limb(ctx, 68, 90, 72, 134, 12, 9.5, ['#6f5d49', '#524435', '#342a20']);
  boot(ctx, 48, 145);
  boot(ctx, 73, 145);

  // Туника и стёганый гамбезон
  ctx.fillStyle = lg(ctx, 40, 48, 78, 108, [[0, '#7289a3'], [0.5, '#4c627c'], [1, '#2b394a']]);
  ctx.strokeStyle = '#171d26';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(43, 49);
  ctx.quadraticCurveTo(60, 44, 77, 49);
  ctx.lineTo(81, 106);
  ctx.lineTo(59, 111);
  ctx.lineTo(39, 106);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Кожаная перевязь и пояс
  limb(ctx, 42, 82, 79, 82, 7, 7, ['#8a5d3b', '#5e3d24', '#382314']);
  ctx.fillStyle = '#d9b25c';
  ctx.fillRect(55, 78, 9, 8);

  // Руки
  limb(ctx, 76, 54, 92, 68, 10, 8.5, ['#6a7d91', '#4a5a6b', '#2c3640']);
  ctx.fillStyle = '#e0b48d';
  ctx.beginPath();
  ctx.arc(92, 69, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Голова + железный шишак (кетельхет)
  ctx.fillStyle = '#e4b892';
  ctx.strokeStyle = '#2b1d14';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(61, 36, 9, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2b2420';
  ctx.fillRect(63, 33, 2.5, 2.5);
  ctx.fillRect(57, 33, 2.2, 2.5);
  ctx.fillStyle = lg(ctx, 44, 18, 78, 34, [[0, '#edf2f7'], [0.5, '#9eaab8'], [1, '#4c5662']]);
  ctx.strokeStyle = '#1d2228';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(42, 31);
  ctx.quadraticCurveTo(61, 12, 80, 31);
  ctx.quadraticCurveTo(61, 36, 42, 31);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Деревянный круглый щит
  ctx.fillStyle = rg(ctx, 35, 78, 3, 22, [[0, '#b8834d'], [0.7, '#754d29'], [1, '#3d2612']]);
  ctx.strokeStyle = '#9aa6b4';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(38, 82, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = lg(ctx, 33, 77, 43, 87, [[0, '#eef3f8'], [1, '#687482']]);
  ctx.beginPath();
  ctx.arc(38, 82, 5.5, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function bakeRoyalGriffin() {
  const { c, ctx } = makeCanvas();
  // Крылья
  drawFeatheredWing(ctx, 48, 66, -1, 0.92, '#fff5d6', '#d9a44a', '#784c18');
  drawFeatheredWing(ctx, 74, 62, 1, 1.0, '#fff9e6', '#e8b658', '#85531a');

  // Задние лапы и хвост
  ctx.strokeStyle = '#b58034';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(32, 92);
  ctx.bezierCurveTo(10, 88, 12, 118, 22, 128);
  ctx.stroke();
  limb(ctx, 42, 94, 34, 138, 14, 9, ['#d9a85a', '#a87730', '#5e3d14']);
  limb(ctx, 56, 98, 52, 140, 14, 9, ['#d9a85a', '#a87730', '#5e3d14']);
  // Передние орлиные лапы с когтями
  limb(ctx, 72, 90, 82, 139, 13, 8, ['#f5d27a', '#c99536', '#755018']);
  limb(ctx, 84, 92, 98, 138, 12, 8, ['#f5d27a', '#c99536', '#755018']);
  for (const [cx, cy] of [[34, 144], [52, 145], [84, 144], [100, 144]]) {
    ctx.fillStyle = '#241a10';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Львиное тело
  ctx.fillStyle = lg(ctx, 32, 62, 92, 108, [[0, '#f2cc7e'], [0.55, '#c48d3b'], [1, '#6e4719']]);
  ctx.strokeStyle = '#2e1d0b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(61, 86, 30, 19, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Белая перьевая грудь и голова орла
  ctx.fillStyle = lg(ctx, 64, 34, 96, 86, [[0, '#ffffff'], [0.55, '#e8e2d3'], [1, '#a89f8d']]);
  ctx.beginPath();
  ctx.ellipse(80, 62, 18, 22, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Королевский золотой нагрудник
  ctx.fillStyle = lg(ctx, 66, 62, 94, 80, [[0, '#fff3b8'], [0.5, '#e0b044'], [1, '#8c6118']]);
  ctx.beginPath();
  ctx.moveTo(64, 72);
  ctx.quadraticCurveTo(82, 86, 97, 71);
  ctx.lineTo(94, 62);
  ctx.quadraticCurveTo(80, 72, 68, 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Голова и клюв
  ctx.fillStyle = rg(ctx, 84, 36, 3, 18, [[0, '#ffffff'], [0.65, '#eae4d5'], [1, '#b0a692']]);
  ctx.beginPath();
  ctx.ellipse(86, 40, 13, 12, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Корона
  ctx.fillStyle = '#f5ca52';
  ctx.beginPath();
  ctx.moveTo(78, 30);
  ctx.lineTo(80, 20);
  ctx.lineTo(85, 27);
  ctx.lineTo(90, 19);
  ctx.lineTo(93, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Клюв
  ctx.fillStyle = lg(ctx, 94, 36, 114, 48, [[0, '#ffe47a'], [1, '#c9881c']]);
  ctx.beginPath();
  ctx.moveTo(95, 36);
  ctx.quadraticCurveTo(114, 38, 108, 50);
  ctx.lineTo(95, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 90, 38, 2.2, 'rgba(255, 210, 60, 0.85)');
  return c;
}

function bakeSwordsman() {
  const { c, ctx } = makeCanvas();
  // Синий плащ
  ctx.fillStyle = lg(ctx, 18, 44, 72, 138, [[0, '#5a82c9'], [0.5, '#2b4f8c'], [1, '#142647']]);
  ctx.strokeStyle = '#101c33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(45, 44);
  ctx.bezierCurveTo(22, 62, 16, 104, 22, 136);
  ctx.lineTo(74, 132);
  ctx.lineTo(70, 46);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const steel = ['#f2f6fa', '#adbac9', '#596675'];
  limb(ctx, 49, 88, 46, 135, 14, 11, steel);
  limb(ctx, 68, 88, 72, 135, 14, 11, steel);
  boot(ctx, 46, 145, 15, 12, '#697585');
  boot(ctx, 73, 145, 15, 12, '#697585');

  // Белый табард с золотым крестом
  ctx.fillStyle = lg(ctx, 44, 48, 76, 118, [[0, '#ffffff'], [0.6, '#d9dfe6'], [1, '#8c99a8']]);
  ctx.beginPath();
  ctx.moveTo(45, 48);
  ctx.lineTo(74, 48);
  ctx.lineTo(78, 116);
  ctx.lineTo(60, 124);
  ctx.lineTo(42, 116);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0b044';
  ctx.fillRect(57, 56, 6, 48);
  ctx.fillRect(46, 70, 28, 6);

  // Стальная кираса
  ctx.fillStyle = lg(ctx, 40, 44, 78, 78, [[0, '#f4f8fc'], [0.4, '#b8c6d4'], [1, '#586472']]);
  ctx.beginPath();
  ctx.roundRect(41, 44, 38, 34, 8);
  ctx.fill();
  ctx.stroke();

  // Большой меч
  limb(ctx, 76, 52, 92, 66, 12, 10, steel);
  ctx.save();
  ctx.translate(94, 62);
  ctx.rotate(0.28);
  ctx.fillStyle = lg(ctx, -4, -64, 5, 0, [[0, '#ffffff'], [0.45, '#b8c6d6'], [1, '#667485']]);
  ctx.strokeStyle = '#1d2228';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(5, -50);
  ctx.lineTo(4, -2);
  ctx.lineTo(-4, -2);
  ctx.lineTo(-5, -50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e6b84c';
  ctx.fillRect(-11, -3, 22, 5);
  ctx.strokeRect(-11, -3, 22, 5);
  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(-2.5, 2, 5, 14);
  ctx.restore();

  // Закрытый рыцарский шлем
  ctx.fillStyle = rg(ctx, 56, 22, 2, 18, [[0, '#ffffff'], [0.5, '#b8c4d1'], [1, '#4c5764']]);
  ctx.strokeStyle = '#1a1e24';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(48, 16, 23, 26, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#14181e';
  ctx.fillRect(53, 27, 16, 4);
  ctx.fillStyle = '#4c7cc9';
  ctx.beginPath();
  ctx.moveTo(57, 16);
  ctx.quadraticCurveTo(42, 4, 34, 18);
  ctx.quadraticCurveTo(48, 18, 60, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Щит-утюг
  ctx.fillStyle = lg(ctx, 18, 62, 50, 114, [[0, '#4d7ac4'], [0.5, '#294c8a'], [1, '#142647']]);
  ctx.strokeStyle = '#e6b84c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(20, 62);
  ctx.lineTo(49, 62);
  ctx.quadraticCurveTo(50, 96, 34.5, 114);
  ctx.quadraticCurveTo(19, 96, 20, 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f2ca5c';
  ctx.fillRect(32, 68, 5, 34);
  ctx.fillRect(24, 78, 21, 5);
  return c;
}

function bakeChaplain() {
  const { c, ctx } = makeCanvas();
  // Светлая аура за спиной
  glow(ctx, 64, 48, 44, 'rgba(255, 236, 158, 0.35)');
  boot(ctx, 51, 145, 12, 10);
  boot(ctx, 72, 145, 12, 10);

  // Белая ряса с золотым шитьём
  ctx.fillStyle = lg(ctx, 36, 48, 86, 142, [[0, '#fffdf5'], [0.5, '#e8e0cc'], [1, '#a6987a']]);
  ctx.strokeStyle = '#3d3324';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(46, 48);
  ctx.lineTo(74, 48);
  ctx.lineTo(88, 142);
  ctx.quadraticCurveTo(60, 147, 32, 142);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Золотой стольник
  ctx.fillStyle = lg(ctx, 55, 48, 67, 142, [[0, '#fff0ad'], [0.5, '#e0b044'], [1, '#9c6e18']]);
  ctx.fillRect(55, 48, 10, 94);
  ctx.strokeRect(55, 48, 10, 94);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(58.5, 66, 3, 28);
  ctx.fillRect(52, 74, 16, 3);

  // Золотой посох солнца
  limb(ctx, 94, 34, 92, 146, 5, 4.5, ['#ffe28a', '#c9932c', '#735012']);
  glow(ctx, 94, 24, 24, 'rgba(255, 234, 130, 0.8)');
  ctx.fillStyle = '#fff9d6';
  ctx.strokeStyle = '#c48f20';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(94, 24, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Плечевая мантия и голова
  ctx.fillStyle = lg(ctx, 36, 42, 84, 68, [[0, '#5a8ad9'], [0.5, '#2b559e'], [1, '#162d59']]);
  ctx.strokeStyle = '#e0b044';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(42, 44);
  ctx.quadraticCurveTo(60, 36, 78, 44);
  ctx.lineTo(84, 64);
  ctx.quadraticCurveTo(60, 56, 36, 64);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ecc29b';
  ctx.strokeStyle = '#3d281a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(60, 32, 9.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d9b55c';
  ctx.beginPath();
  ctx.moveTo(48, 26);
  ctx.quadraticCurveTo(60, 4, 72, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakePaladin() {
  const { c, ctx } = makeCanvas();
  // Конь (бело-золотой)
  limb(ctx, 34, 98, 26, 142, 13, 8, ['#ffffff', '#cfd8e3', '#7f8fa3']);
  limb(ctx, 48, 102, 46, 143, 13, 8, ['#e8eef5', '#bcc8d6', '#6d7c8f']);
  limb(ctx, 76, 98, 84, 142, 13, 8, ['#ffffff', '#cfd8e3', '#7f8fa3']);
  limb(ctx, 88, 96, 102, 141, 12, 8, ['#e8eef5', '#bcc8d6', '#6d7c8f']);
  // Тело коня и сине-золотая попона
  ctx.fillStyle = lg(ctx, 26, 76, 96, 112, [[0, '#ffffff'], [0.6, '#d6dfe8'], [1, '#8494a8']]);
  ctx.strokeStyle = '#252d36';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(62, 92, 34, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = lg(ctx, 28, 82, 92, 118, [[0, '#3a6ec9'], [0.6, '#1f448a'], [1, '#10244d']]);
  ctx.strokeStyle = '#f2ca5c';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(30, 82);
  ctx.lineTo(90, 82);
  ctx.lineTo(95, 116);
  ctx.lineTo(62, 110);
  ctx.lineTo(27, 118);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Шея и голова коня
  limb(ctx, 80, 90, 98, 56, 20, 14, ['#ffffff', '#d8e2ec', '#8c9cb0']);
  ctx.fillStyle = lg(ctx, 92, 46, 118, 66, [[0, '#fff5bf'], [0.5, '#e0b044'], [1, '#8f6518']]);
  ctx.strokeStyle = '#2e2212';
  ctx.beginPath();
  ctx.moveTo(92, 50);
  ctx.lineTo(116, 62);
  ctx.lineTo(110, 72);
  ctx.lineTo(90, 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Всадник-паладин
  const gold = ['#fff8cf', '#e8be52', '#9c6e18'];
  limb(ctx, 50, 42, 72, 42, 22, 22, ['#f4f8fc', '#c7d3e0', '#6d7b8c']);
  ctx.fillStyle = lg(ctx, 48, 40, 76, 76, [[0, '#fff8cf'], [0.5, '#e0b044'], [1, '#8c6118']]);
  ctx.strokeStyle = '#2b200c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(47, 36, 27, 34, 6);
  ctx.fill();
  ctx.stroke();
  // Копьё-пика
  limb(ctx, 76, 62, 116, 8, 5.5, 3, gold);
  ctx.fillStyle = '#5798ff';
  ctx.beginPath();
  ctx.moveTo(106, 20);
  ctx.lineTo(122, 26);
  ctx.lineTo(102, 34);
  ctx.closePath();
  ctx.fill();
  // Шлем с синим плюмажем
  ctx.fillStyle = rg(ctx, 58, 22, 2, 14, [[0, '#ffffff'], [0.5, '#cbd6e2'], [1, '#586472']]);
  ctx.beginPath();
  ctx.roundRect(50, 14, 19, 21, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#14181e';
  ctx.fillRect(55, 22, 12, 3);
  ctx.fillStyle = '#4c88e8';
  ctx.beginPath();
  ctx.moveTo(58, 14);
  ctx.quadraticCurveTo(38, 0, 32, 18);
  ctx.quadraticCurveTo(46, 16, 60, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakeArchangel() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 66, 56, 'rgba(255, 240, 178, 0.38)');
  drawFeatheredWing(ctx, 52, 62, -1, 1.12, '#ffffff', '#e6f0ff', '#9cb4d6', '#4a5c78');
  drawFeatheredWing(ctx, 74, 62, 1, 1.12, '#ffffff', '#e6f0ff', '#9cb4d6', '#4a5c78');

  // Белые ноги в золотых поножах
  limb(ctx, 52, 86, 49, 134, 13, 10, ['#fff8cf', '#e8be52', '#9c6e18']);
  limb(ctx, 69, 86, 73, 134, 13, 10, ['#fff8cf', '#e8be52', '#9c6e18']);
  boot(ctx, 49, 142, 13, 10, '#c49328');
  boot(ctx, 73, 142, 13, 10, '#c49328');

  // Белая туника + золотой доспех
  ctx.fillStyle = lg(ctx, 42, 46, 80, 118, [[0, '#ffffff'], [0.6, '#e2ebf5'], [1, '#a2b4c9']]);
  ctx.strokeStyle = '#c99728';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 46);
  ctx.lineTo(78, 46);
  ctx.lineTo(84, 122);
  ctx.lineTo(62, 130);
  ctx.lineTo(40, 122);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = lg(ctx, 44, 42, 78, 76, [[0, '#fff9d6'], [0.5, '#e8bc4a'], [1, '#9c6e18']]);
  ctx.beginPath();
  ctx.roundRect(45, 42, 34, 34, 8);
  ctx.fill();
  ctx.stroke();

  // Пылающий небесный меч
  glow(ctx, 104, 32, 26, 'rgba(255, 212, 92, 0.55)');
  ctx.save();
  ctx.translate(98, 56);
  ctx.rotate(0.22);
  ctx.fillStyle = lg(ctx, -5, -62, 6, 0, [[0, '#ffffff'], [0.4, '#ffe078'], [1, '#ff7b24']]);
  ctx.strokeStyle = '#c45b10';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(6, -46);
  ctx.lineTo(4.5, -2);
  ctx.lineTo(-4.5, -2);
  ctx.lineTo(-6, -46);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd966';
  ctx.fillRect(-11, -3, 22, 5);
  ctx.restore();

  // Нимб и голова
  ctx.strokeStyle = '#ffe985';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(62, 14, 17, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f2c79d';
  ctx.strokeStyle = '#4a321e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(62, 30, 9.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f2d98a';
  ctx.beginPath();
  ctx.arc(62, 25, 10.5, Math.PI, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 66, 29, 1.5, 'rgba(255, 240, 160, 0.9)');
  return c;
}

function bakeSeraph() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 62, 64, 'rgba(255, 232, 128, 0.52)');
  // Шесть сияющих крыльев
  drawFeatheredWing(ctx, 50, 48, -1, 1.05, '#ffffff', '#fff2b0', '#e0a238', '#8a5810');
  drawFeatheredWing(ctx, 76, 48, 1, 1.05, '#ffffff', '#fff2b0', '#e0a238', '#8a5810');
  drawFeatheredWing(ctx, 50, 74, -1, 0.92, '#fffef0', '#ffd978', '#c97b1e', '#754108');
  drawFeatheredWing(ctx, 76, 74, 1, 0.92, '#fffef0', '#ffd978', '#c97b1e', '#754108');
  drawFeatheredWing(ctx, 54, 96, -1, 0.72, '#ffffff', '#ffe99e', '#d9932c', '#7a4b10');
  drawFeatheredWing(ctx, 72, 96, 1, 0.72, '#ffffff', '#ffe99e', '#d9932c', '#7a4b10');

  // Парящий доспех и юбка света
  ctx.fillStyle = lg(ctx, 42, 42, 84, 140, [[0, '#ffffff'], [0.4, '#ffeb99'], [1, '#d98f26']]);
  ctx.strokeStyle = '#6e4208';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(46, 42);
  ctx.lineTo(80, 42);
  ctx.lineTo(88, 134);
  ctx.lineTo(64, 145);
  ctx.lineTo(40, 134);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Сияющая солнечная алебарда
  limb(ctx, 98, 12, 94, 144, 5, 4, ['#ffffff', '#ffe070', '#c47b14'], '#6e4208');
  glow(ctx, 98, 22, 26, 'rgba(255, 220, 96, 0.85)');
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e08b18';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(98, 4);
  ctx.lineTo(116, 22);
  ctx.lineTo(98, 42);
  ctx.lineTo(86, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Двойной солнечный нимб и сияющий лик
  ctx.strokeStyle = '#fff5b8';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(63, 26, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.ellipse(63, 28, 9.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 59, 27, 1.9, '#ffffff');
  eyeDot(ctx, 67, 27, 1.9, '#ffffff');
  return c;
}

// =====================================================================
//  НЕКРОПОЛИС (НЕЖИТЬ)
// =====================================================================

function bakeSkeleton() {
  const { c, ctx } = makeCanvas();
  const bone = ['#f2eedf', '#c7c1aa', '#757060'];
  // Костяные ноги
  limb(ctx, 52, 86, 48, 140, 7, 5, bone, '#22201a');
  limb(ctx, 68, 86, 72, 140, 7, 5, bone, '#22201a');
  boot(ctx, 48, 146, 12, 8, '#544e40');
  boot(ctx, 73, 146, 12, 8, '#544e40');

  // Позвоночник и рёбра
  limb(ctx, 60, 44, 60, 88, 7, 6, bone, '#22201a');
  ctx.fillStyle = bone[1];
  ctx.strokeStyle = '#22201a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(60, 86, 12, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const ry = 49 + i * 8;
    ctx.strokeStyle = bone[0];
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(60, ry, 14 - i * 1.2, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#2a261e';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Ржавый меч
  limb(ctx, 74, 48, 92, 66, 6, 4.5, bone, '#22201a');
  ctx.save();
  ctx.translate(93, 64);
  ctx.rotate(0.32);
  ctx.fillStyle = lg(ctx, -3, -52, 4, 0, [[0, '#c7d1d6'], [0.6, '#7a756b'], [1, '#47362b']]);
  ctx.strokeStyle = '#1f1c18';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -54);
  ctx.lineTo(4.5, -40);
  ctx.lineTo(3.5, -2);
  ctx.lineTo(-3.5, -2);
  ctx.lineTo(-4, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5c4d3c';
  ctx.fillRect(-9, -3, 18, 4);
  ctx.restore();

  // Череп с бирюзовыми глазницами
  ctx.fillStyle = rg(ctx, 56, 26, 2, 16, [[0, '#f7f4e8'], [0.65, '#c2bba4'], [1, '#6e6858']]);
  ctx.strokeStyle = '#22201a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(60, 29, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d1cab4';
  ctx.fillRect(54, 36, 12, 7);
  ctx.strokeRect(54, 36, 12, 7);
  ctx.fillStyle = '#121a1a';
  ctx.beginPath();
  ctx.arc(56, 29, 3.2, 0, Math.PI * 2);
  ctx.arc(65, 29, 3.2, 0, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 56, 29, 1.4, 'rgba(106, 240, 224, 0.9)');
  eyeDot(ctx, 65, 29, 1.4, 'rgba(106, 240, 224, 0.9)');

  // Круглый обветшалый щит
  ctx.fillStyle = '#544a3d';
  ctx.strokeStyle = '#2e2a24';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(37, 74, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8c8878';
  ctx.beginPath();
  ctx.arc(37, 74, 4.5, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function bakeZombie() {
  const { c, ctx } = makeCanvas();
  const skin = ['#99b88c', '#698a5f', '#384d33'];
  const rag = ['#615346', '#3d342c', '#211c17'];
  limb(ctx, 50, 92, 46, 138, 15, 11, rag);
  limb(ctx, 69, 92, 75, 138, 15, 11, rag);
  boot(ctx, 46, 145, 14, 11, '#2b241e');
  boot(ctx, 76, 145, 14, 11, '#2b241e');

  // Сгорбленный торс в лохмотьях
  ctx.fillStyle = lg(ctx, 38, 48, 84, 112, [[0, '#786858'], [0.55, '#473e34'], [1, '#24201a']]);
  ctx.strokeStyle = '#181410';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(40, 48);
  ctx.quadraticCurveTo(60, 40, 82, 54);
  ctx.lineTo(84, 108);
  ctx.lineTo(74, 118);
  ctx.lineTo(62, 106);
  ctx.lineTo(48, 116);
  ctx.lineTo(38, 102);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Вытянутые руки
  limb(ctx, 78, 56, 104, 70, 12, 9, skin);
  limb(ctx, 44, 58, 76, 78, 12, 9, skin);

  // Зелёная гниющая голова
  ctx.fillStyle = rg(ctx, 63, 35, 2, 16, [[0, '#a8c997'], [0.6, '#65855a'], [1, '#31422c']]);
  ctx.strokeStyle = '#1b2418';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(66, 38, 12.5, 13.5, 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 70, 36, 2, 'rgba(170, 255, 120, 0.85)');
  // Испарения чумы
  glow(ctx, 90, 56, 16, 'rgba(130, 224, 96, 0.32)');
  return c;
}

function bakeWraith() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 72, 52, 'rgba(106, 232, 218, 0.32)');
  // Развевающийся призрачный саван
  ctx.fillStyle = lg(ctx, 32, 22, 88, 144, [
    [0, 'rgba(190, 255, 248, 0.96)'],
    [0.45, 'rgba(72, 168, 164, 0.85)'],
    [1, 'rgba(18, 52, 58, 0.35)'],
  ]);
  ctx.strokeStyle = '#163d40';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(46, 28);
  ctx.quadraticCurveTo(64, 12, 82, 28);
  ctx.bezierCurveTo(96, 62, 102, 106, 86, 142);
  ctx.lineTo(74, 130);
  ctx.lineTo(62, 144);
  ctx.lineTo(48, 128);
  ctx.lineTo(32, 142);
  ctx.bezierCurveTo(22, 104, 30, 62, 46, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Тёмный капюшон и светящиеся глаза
  ctx.fillStyle = '#0d1f21';
  ctx.beginPath();
  ctx.ellipse(64, 36, 12, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 60, 35, 2.3, 'rgba(128, 255, 240, 0.95)');
  eyeDot(ctx, 69, 35, 2.3, 'rgba(128, 255, 240, 0.95)');

  // Призрачные когти
  ctx.strokeStyle = '#d4fff9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(80, 66);
  ctx.lineTo(108, 56);
  ctx.moveTo(82, 72);
  ctx.lineTo(110, 68);
  ctx.moveTo(80, 78);
  ctx.lineTo(104, 82);
  ctx.stroke();
  return c;
}

function bakeVampire() {
  const { c, ctx } = makeCanvas();
  // Огромный багрово-чёрный плащ с высоким воротником
  ctx.fillStyle = lg(ctx, 22, 24, 84, 140, [[0, '#a82234'], [0.45, '#59101b'], [1, '#1c0609']]);
  ctx.strokeStyle = '#120406';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(46, 22);
  ctx.lineTo(62, 42);
  ctx.lineTo(78, 22);
  ctx.bezierCurveTo(102, 54, 108, 100, 98, 138);
  ctx.lineTo(62, 126);
  ctx.lineTo(24, 138);
  ctx.bezierCurveTo(16, 100, 24, 54, 46, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Кожаный и серебряный камзол
  limb(ctx, 51, 90, 48, 136, 12, 9, ['#473c44', '#261e24', '#140f12']);
  limb(ctx, 68, 90, 72, 136, 12, 9, ['#473c44', '#261e24', '#140f12']);
  boot(ctx, 48, 145);
  boot(ctx, 73, 145);
  ctx.fillStyle = lg(ctx, 44, 46, 78, 96, [[0, '#cf4458'], [0.5, '#6e1624'], [1, '#26080d']]);
  ctx.strokeStyle = '#d9b25c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(45, 46, 32, 48, 7);
  ctx.fill();
  ctx.stroke();

  // Бледное лицо аристократа
  ctx.fillStyle = rg(ctx, 59, 34, 2, 14, [[0, '#f2e8eb'], [0.7, '#c7b8be'], [1, '#7a6c72']]);
  ctx.beginPath();
  ctx.ellipse(61, 35, 9.5, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#18141c';
  ctx.beginPath();
  ctx.arc(61, 29, 10.5, Math.PI, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 57, 34, 1.8, 'rgba(255, 68, 86, 0.95)');
  eyeDot(ctx, 66, 34, 1.8, 'rgba(255, 68, 86, 0.95)');

  // Изогнутый багровый клинок
  ctx.save();
  ctx.translate(92, 74);
  ctx.rotate(0.4);
  ctx.fillStyle = lg(ctx, -3, -52, 4, 0, [[0, '#ffffff'], [0.6, '#d6b4bc'], [1, '#992a3b']]);
  ctx.strokeStyle = '#240b0f';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.quadraticCurveTo(9, -28, 3, 0);
  ctx.lineTo(-3, 0);
  ctx.quadraticCurveTo(1, -28, 0, -52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  return c;
}

function bakeLich() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 96, 32, 28, 'rgba(130, 255, 146, 0.48)');
  // Балахон некроманта
  ctx.fillStyle = lg(ctx, 32, 34, 88, 144, [[0, '#5a3f7a'], [0.5, '#2b1c40'], [1, '#120b1c']]);
  ctx.strokeStyle = '#a89254';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(46, 40);
  ctx.lineTo(78, 40);
  ctx.lineTo(92, 142);
  ctx.quadraticCurveTo(60, 147, 28, 142);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Посох черепа со сферой яда
  limb(ctx, 96, 40, 94, 146, 5, 4.5, ['#8f7254', '#54402e', '#261b12']);
  glow(ctx, 96, 28, 18, 'rgba(128, 255, 118, 0.85)');
  ctx.fillStyle = '#c8ffc2';
  ctx.beginPath();
  ctx.arc(96, 28, 7.5, 0, Math.PI * 2);
  ctx.fill();
  // Золотая корона и череп лича
  ctx.fillStyle = '#dfd9c5';
  ctx.strokeStyle = '#1c1814';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(62, 30, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0b84c';
  ctx.beginPath();
  ctx.moveTo(50, 22);
  ctx.lineTo(52, 8);
  ctx.lineTo(58, 18);
  ctx.lineTo(62, 4);
  ctx.lineTo(66, 18);
  ctx.lineTo(72, 8);
  ctx.lineTo(74, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 58, 30, 2.2, 'rgba(130, 255, 110, 0.95)');
  eyeDot(ctx, 66, 30, 2.2, 'rgba(130, 255, 110, 0.95)');
  return c;
}

function bakeDreadKnight() {
  const { c, ctx } = makeCanvas();
  // Тёмный конь с зелёным огнём в глазах
  limb(ctx, 34, 98, 26, 142, 13, 8, ['#454a5c', '#252836', '#10121a']);
  limb(ctx, 48, 102, 46, 143, 13, 8, ['#3c4152', '#1f222e', '#0d0f14']);
  limb(ctx, 76, 98, 84, 142, 13, 8, ['#454a5c', '#252836', '#10121a']);
  limb(ctx, 88, 96, 102, 141, 12, 8, ['#3c4152', '#1f222e', '#0d0f14']);
  ctx.fillStyle = lg(ctx, 26, 76, 96, 112, [[0, '#4f5569'], [0.6, '#232733'], [1, '#0e1017']]);
  ctx.strokeStyle = '#6ad9cf';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(62, 92, 34, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  limb(ctx, 80, 90, 98, 56, 20, 14, ['#454a5c', '#252836', '#10121a']);
  eyeDot(ctx, 104, 56, 2, 'rgba(106, 255, 224, 0.9)');

  // Рыцарь смерти
  ctx.fillStyle = lg(ctx, 44, 34, 78, 76, [[0, '#5d6a82'], [0.5, '#2b3242'], [1, '#12151e']]);
  ctx.strokeStyle = '#101218';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(45, 36, 30, 38, 7);
  ctx.fill();
  ctx.stroke();
  // Рогатый шлем
  ctx.beginPath();
  ctx.roundRect(50, 15, 20, 22, 8);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#9aa8bd';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(50, 22);
  ctx.quadraticCurveTo(38, 12, 42, 4);
  ctx.moveTo(70, 22);
  ctx.quadraticCurveTo(82, 12, 78, 4);
  ctx.stroke();
  eyeDot(ctx, 56, 25, 1.8, 'rgba(106, 255, 224, 0.95)');
  eyeDot(ctx, 64, 25, 1.8, 'rgba(106, 255, 224, 0.95)');
  // Проклятый двуручник
  ctx.save();
  ctx.translate(92, 48);
  ctx.rotate(0.45);
  ctx.fillStyle = lg(ctx, -4, -54, 4, 4, [[0, '#b8fff5'], [0.5, '#4c7078'], [1, '#1b262b']]);
  ctx.fillRect(-4, -54, 8, 56);
  ctx.strokeRect(-4, -54, 8, 56);
  ctx.restore();
  return c;
}

function bakeBoneDragon() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 72, 58, 'rgba(106, 232, 206, 0.28)');
  drawDragonWing(ctx, 54, 62, -1, 1.05, '#dfd9c5', 'rgba(72, 148, 134, 0.42)', 'rgba(20, 48, 46, 0.16)');
  drawDragonWing(ctx, 74, 58, 1, 1.08, '#ede7d4', 'rgba(72, 148, 134, 0.48)', 'rgba(20, 48, 46, 0.18)');

  const bone = ['#f2eedf', '#c7c1aa', '#6e6a5c'];
  // Костяные лапы и хвост
  ctx.strokeStyle = bone[1];
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(40, 100);
  ctx.bezierCurveTo(10, 106, 12, 134, 28, 140);
  ctx.stroke();
  limb(ctx, 48, 96, 40, 140, 10, 7, bone);
  limb(ctx, 78, 96, 86, 140, 10, 7, bone);
  // Грудная клетка
  ctx.fillStyle = '#182b29';
  ctx.beginPath();
  ctx.ellipse(62, 84, 24, 18, -0.1, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = bone[0];
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(62, 74 + i * 7, 20 - i * 2, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Костяная шея и череп дракона
  limb(ctx, 74, 72, 92, 34, 14, 10, bone);
  ctx.fillStyle = bone[0];
  ctx.strokeStyle = '#1f1d18';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(82, 34);
  ctx.lineTo(118, 38);
  ctx.lineTo(112, 49);
  ctx.lineTo(86, 48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 94, 34, 3, 'rgba(120, 255, 224, 0.95)');
  return c;
}

function bakeReaper() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 62, 62, 'rgba(104, 245, 212, 0.42)');
  // Балахон верховного жнеца
  ctx.fillStyle = lg(ctx, 24, 20, 96, 148, [[0, '#36615d'], [0.45, '#182b2e'], [1, '#081012']]);
  ctx.strokeStyle = '#6af0d4';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(42, 22);
  ctx.quadraticCurveTo(64, 8, 84, 22);
  ctx.lineTo(100, 144);
  ctx.lineTo(64, 134);
  ctx.lineTo(26, 144);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Огромная спектральная коса
  limb(ctx, 98, 12, 86, 148, 5, 4, ['#a8ffe8', '#429e8d', '#18423a']);
  glow(ctx, 66, 22, 28, 'rgba(120, 255, 228, 0.65)');
  ctx.fillStyle = lg(ctx, 24, 8, 102, 44, [[0, '#f0fffc'], [0.45, '#6bf0d4'], [1, '#1e7a6d']]);
  ctx.strokeStyle = '#0d3630';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(100, 14);
  ctx.quadraticCurveTo(56, -4, 18, 36);
  ctx.quadraticCurveTo(58, 18, 98, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Капюшон, золотая тиара и горящие глаза
  ctx.fillStyle = '#071214';
  ctx.beginPath();
  ctx.ellipse(62, 36, 13, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 57, 36, 2.5, 'rgba(130, 255, 232, 1)');
  eyeDot(ctx, 67, 36, 2.5, 'rgba(130, 255, 232, 1)');
  return c;
}

// =====================================================================
//  ЦИТАДЕЛЬ СТИХИЙ (ЭЛЕМЕНТАЛИ)
// =====================================================================

function bakePixie() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 68, 48, 'rgba(148, 255, 206, 0.45)');
  // Крылья бабочки-феи
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(64, 62);
    ctx.scale(dir, 1);
    ctx.fillStyle = lg(ctx, 0, -28, 46, 28, [
      [0, 'rgba(220, 255, 240, 0.92)'],
      [0.5, 'rgba(102, 232, 192, 0.72)'],
      [1, 'rgba(72, 162, 255, 0.48)'],
    ]);
    ctx.strokeStyle = '#d4fff0';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(22, -40, 50, -34, 42, -4);
    ctx.bezierCurveTo(46, 14, 24, 34, 0, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Изящное тело в лепестковом платье
  ctx.fillStyle = lg(ctx, 52, 54, 76, 120, [[0, '#d8ffe9'], [0.5, '#5ad69c'], [1, '#1e7a5e']]);
  ctx.strokeStyle = '#144234';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(57, 54);
  ctx.lineTo(71, 54);
  ctx.lineTo(78, 108);
  ctx.lineTo(64, 120);
  ctx.lineTo(50, 108);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  limb(ctx, 58, 114, 56, 142, 6, 4, ['#ffe3cf', '#e8b698', '#c48f70'], '#5c3c2a');
  limb(ctx, 70, 114, 72, 142, 6, 4, ['#ffe3cf', '#e8b698', '#c48f70'], '#5c3c2a');
  ctx.fillStyle = '#ffe5cf';
  ctx.beginPath();
  ctx.arc(64, 40, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffe078';
  ctx.beginPath();
  ctx.arc(64, 35, 10, Math.PI, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 90, 62, 2.2, 'rgba(255, 252, 178, 0.95)');
  return c;
}

function bakeAirElemental() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 72, 56, 'rgba(168, 236, 255, 0.42)');
  // Смерч вместо ног
  for (let i = 0; i < 6; i++) {
    const yy = 140 - i * 14;
    const rw = 10 + i * 5.2;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(215, 248, 255, 0.85)' : 'rgba(128, 206, 235, 0.65)';
    ctx.strokeStyle = 'rgba(72, 148, 184, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(64 + Math.sin(i * 1.4) * 3, yy, rw, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Воздушный торс и плечи
  ctx.fillStyle = lg(ctx, 36, 24, 92, 82, [[0, '#ffffff'], [0.5, '#b8efff'], [1, '#4ca6d4']]);
  ctx.strokeStyle = '#2d729c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(64, 52, 24, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Завихряющиеся руки
  ctx.strokeStyle = '#e0f8ff';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(42, 48);
  ctx.bezierCurveTo(18, 42, 14, 76, 30, 86);
  ctx.moveTo(86, 48);
  ctx.bezierCurveTo(110, 42, 114, 76, 98, 86);
  ctx.stroke();
  // Голова и сияющие глаза
  ctx.fillStyle = '#e8fbff';
  ctx.beginPath();
  ctx.arc(64, 28, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 60, 27, 2.3, '#ffffff');
  eyeDot(ctx, 68, 27, 2.3, '#ffffff');
  return c;
}

function bakeWaterElemental() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 76, 56, 'rgba(72, 178, 255, 0.42)');
  // Водяное тело
  ctx.fillStyle = lg(ctx, 34, 22, 92, 144, [
    [0, '#b8f0ff'],
    [0.45, '#3b9be8'],
    [1, '#124682'],
  ]);
  ctx.strokeStyle = '#0d2e57';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(64, 16);
  ctx.bezierCurveTo(86, 26, 98, 60, 92, 94);
  ctx.bezierCurveTo(100, 118, 92, 142, 64, 145);
  ctx.bezierCurveTo(36, 142, 28, 118, 36, 94);
  ctx.bezierCurveTo(30, 60, 42, 26, 64, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Пенные волны и руки-струи
  ctx.strokeStyle = 'rgba(220, 248, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(42, 134);
  ctx.quadraticCurveTo(64, 124, 86, 134);
  ctx.moveTo(44, 60);
  ctx.quadraticCurveTo(22, 66, 26, 94);
  ctx.moveTo(84, 60);
  ctx.quadraticCurveTo(106, 66, 102, 94);
  ctx.stroke();
  eyeDot(ctx, 58, 38, 2.6, 'rgba(200, 250, 255, 0.95)');
  eyeDot(ctx, 70, 38, 2.6, 'rgba(200, 250, 255, 0.95)');
  return c;
}

function bakeEarthElemental() {
  const { c, ctx } = makeCanvas();
  const stone = ['#c2a67a', '#826b4c', '#453828'];
  // Тяжёлые каменные колонны-ноги
  limb(ctx, 46, 92, 42, 144, 22, 24, stone, '#241c14');
  limb(ctx, 82, 92, 86, 144, 22, 24, stone, '#241c14');
  // Массивный валун-торс
  ctx.fillStyle = lg(ctx, 28, 24, 98, 98, [[0, '#d4b88a'], [0.55, '#82694b'], [1, '#3d3020']]);
  ctx.strokeStyle = '#241c14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(34, 34);
  ctx.lineTo(64, 20);
  ctx.lineTo(96, 36);
  ctx.lineTo(92, 94);
  ctx.lineTo(64, 102);
  ctx.lineTo(36, 94);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Мох на плечах и камни-кулаки
  ctx.fillStyle = '#5d8a45';
  ctx.beginPath();
  ctx.ellipse(42, 34, 14, 6, -0.2, 0, Math.PI * 2);
  ctx.ellipse(86, 34, 14, 6, 0.2, 0, Math.PI * 2);
  ctx.fill();
  limb(ctx, 32, 46, 20, 106, 20, 24, stone, '#241c14');
  limb(ctx, 96, 46, 108, 106, 20, 24, stone, '#241c14');
  // Горящие янтарные глаза-руны
  eyeDot(ctx, 56, 46, 2.8, 'rgba(255, 204, 72, 0.95)');
  eyeDot(ctx, 72, 46, 2.8, 'rgba(255, 204, 72, 0.95)');
  return c;
}

function bakeFireElemental() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 78, 60, 'rgba(255, 138, 42, 0.58)');
  // Пылающий силуэт из живого огня
  ctx.fillStyle = lg(ctx, 64, 10, 64, 146, [
    [0, '#fff9b8'],
    [0.35, '#ff9c2e'],
    [0.72, '#db3814'],
    [1, '#540e06'],
  ]);
  ctx.strokeStyle = '#6e1a08';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(64, 8);
  ctx.bezierCurveTo(86, 32, 106, 44, 98, 78);
  ctx.bezierCurveTo(108, 98, 92, 142, 64, 145);
  ctx.bezierCurveTo(36, 142, 20, 98, 30, 78);
  ctx.bezierCurveTo(22, 44, 42, 32, 64, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Внутреннее бело-жёлтое ядро пламени
  ctx.fillStyle = rg(ctx, 64, 62, 4, 34, [[0, '#ffffff'], [0.55, '#ffe066'], [1, 'rgba(255,100,0,0)']]);
  ctx.beginPath();
  ctx.ellipse(64, 68, 22, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  eyeDot(ctx, 56, 46, 2.8, '#ffffff');
  eyeDot(ctx, 72, 46, 2.8, '#ffffff');
  return c;
}

function bakeEnergyElemental() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 70, 58, 'rgba(176, 128, 255, 0.56)');
  // Орбитальные кольца энергии
  ctx.strokeStyle = 'rgba(130, 232, 255, 0.85)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(64, 72, 44, 14, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(210, 152, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(64, 72, 44, 14, 0.35, 0, Math.PI * 2);
  ctx.stroke();

  // Парящая кристаллическая фигура
  ctx.fillStyle = lg(ctx, 42, 18, 86, 140, [[0, '#f0e6ff'], [0.45, '#9d66f5'], [1, '#2b1669']]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.lineTo(94, 62);
  ctx.lineTo(74, 138);
  ctx.lineTo(64, 144);
  ctx.lineTo(54, 138);
  ctx.lineTo(34, 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 57, 46, 2.6, '#ffffff');
  eyeDot(ctx, 71, 46, 2.6, '#ffffff');
  return c;
}

function bakeStormElemental() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 68, 62, 'rgba(92, 212, 255, 0.52)');
  // Грозовое тело титана
  ctx.fillStyle = lg(ctx, 32, 22, 98, 142, [[0, '#d8f8ff'], [0.45, '#469ad4'], [1, '#182b59']]);
  ctx.strokeStyle = '#0f1c3d';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(36, 36);
  ctx.lineTo(64, 22);
  ctx.lineTo(92, 36);
  ctx.lineTo(86, 108);
  ctx.lineTo(64, 144);
  ctx.lineTo(42, 108);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Молнии в руках
  ctx.strokeStyle = '#fff59e';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(100, 32);
  ctx.lineTo(114, 54);
  ctx.lineTo(102, 60);
  ctx.lineTo(118, 92);
  ctx.moveTo(28, 32);
  ctx.lineTo(14, 54);
  ctx.lineTo(26, 60);
  ctx.lineTo(10, 92);
  ctx.stroke();
  // Корона бури
  ctx.fillStyle = '#ffe985';
  ctx.beginPath();
  ctx.moveTo(48, 28);
  ctx.lineTo(52, 8);
  ctx.lineTo(64, 18);
  ctx.lineTo(76, 8);
  ctx.lineTo(80, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 56, 40, 3, '#fff9bd');
  eyeDot(ctx, 72, 40, 3, '#fff9bd');
  return c;
}

function bakePhoenix() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 62, 66, 'rgba(255, 182, 58, 0.58)');
  drawFeatheredWing(ctx, 54, 64, -1, 1.15, '#fff9b0', '#ff9824', '#c92e10', '#5e1406');
  drawFeatheredWing(ctx, 74, 64, 1, 1.15, '#fff9b0', '#ff9824', '#c92e10', '#5e1406');
  // Пылающий хвост
  ctx.strokeStyle = '#ff9824';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 96);
  ctx.bezierCurveTo(42, 118, 48, 140, 34, 144);
  ctx.moveTo(64, 96);
  ctx.bezierCurveTo(64, 120, 66, 138, 64, 146);
  ctx.moveTo(64, 96);
  ctx.bezierCurveTo(86, 118, 82, 140, 94, 144);
  ctx.stroke();
  // Тело огненной птицы
  ctx.fillStyle = lg(ctx, 48, 24, 80, 102, [[0, '#ffffff'], [0.4, '#ffda52'], [1, '#d94112']]);
  ctx.strokeStyle = '#6e1d08';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(64, 68, 16, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Голова, хохолок и клюв
  ctx.beginPath();
  ctx.arc(64, 34, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff59e';
  ctx.beginPath();
  ctx.moveTo(64, 24);
  ctx.lineTo(54, 4);
  ctx.lineTo(64, 14);
  ctx.lineTo(74, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffb830';
  ctx.beginPath();
  ctx.moveTo(72, 32);
  ctx.lineTo(86, 36);
  ctx.lineTo(72, 42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 68, 32, 2.2, '#ffffff');
  return c;
}

// =====================================================================
//  БРОДЯЧИЕ ВРАГИ И БОССЫ
// =====================================================================

function bakeGoblin() {
  const { c, ctx } = makeCanvas();
  const skin = ['#90c45c', '#5b8a34', '#33521b'];
  limb(ctx, 52, 98, 49, 140, 10, 8, skin);
  limb(ctx, 68, 98, 72, 140, 10, 8, skin);
  boot(ctx, 49, 145, 11, 9);
  boot(ctx, 72, 145, 11, 9);
  ctx.fillStyle = '#6e4e34';
  ctx.strokeStyle = '#24180e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(45, 62, 32, 42, 8);
  ctx.fill();
  ctx.stroke();
  // Огромные уши и хитрая морда
  ctx.fillStyle = skin[1];
  ctx.beginPath();
  ctx.moveTo(46, 48);
  ctx.lineTo(26, 38);
  ctx.lineTo(48, 56);
  ctx.moveTo(76, 48);
  ctx.lineTo(96, 38);
  ctx.lineTo(74, 56);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(62, 50, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 58, 49, 2.2, 'rgba(255, 224, 68, 0.95)');
  eyeDot(ctx, 67, 49, 2.2, 'rgba(255, 224, 68, 0.95)');
  // Зазубренный кинжал
  ctx.fillStyle = '#b8c4cf';
  ctx.beginPath();
  ctx.moveTo(86, 76);
  ctx.lineTo(106, 56);
  ctx.lineTo(96, 82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakeOrc() {
  const { c, ctx } = makeCanvas();
  const skin = ['#78ad58', '#487533', '#27421b'];
  limb(ctx, 46, 92, 42, 138, 17, 13, skin);
  limb(ctx, 74, 92, 78, 138, 17, 13, skin);
  boot(ctx, 42, 145, 16, 12);
  boot(ctx, 79, 145, 16, 12);
  ctx.fillStyle = lg(ctx, 34, 42, 88, 96, [[0, '#78ad58'], [0.5, '#487533'], [1, '#26401a']]);
  ctx.strokeStyle = '#182412';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(34, 44, 52, 52, 12);
  ctx.fill();
  ctx.stroke();
  // Кожаный наплечник и тесак
  ctx.fillStyle = '#5c3c24';
  ctx.fillRect(36, 76, 48, 10);
  ctx.fillStyle = '#9aa8b8';
  ctx.beginPath();
  ctx.moveTo(92, 34);
  ctx.lineTo(114, 24);
  ctx.lineTo(108, 74);
  ctx.lineTo(92, 68);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Голова орка с клыками
  ctx.fillStyle = skin[1];
  ctx.beginPath();
  ctx.arc(60, 32, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f2ebd6';
  ctx.beginPath();
  ctx.moveTo(52, 40);
  ctx.lineTo(54, 32);
  ctx.lineTo(57, 40);
  ctx.moveTo(64, 40);
  ctx.lineTo(66, 32);
  ctx.lineTo(69, 40);
  ctx.fill();
  eyeDot(ctx, 56, 29, 2.2, 'rgba(255, 118, 64, 0.95)');
  eyeDot(ctx, 66, 29, 2.2, 'rgba(255, 118, 64, 0.95)');
  return c;
}

function bakeCaptain() {
  const { c, ctx } = makeCanvas();
  // Алый плащ командира
  ctx.fillStyle = lg(ctx, 18, 44, 72, 138, [[0, '#d9483e'], [0.5, '#8c1f1a'], [1, '#3d0c0a']]);
  ctx.beginPath();
  ctx.moveTo(44, 42);
  ctx.lineTo(20, 136);
  ctx.lineTo(74, 134);
  ctx.lineTo(72, 44);
  ctx.closePath();
  ctx.fill();
  const steel = ['#f2f6fa', '#9aa8b8', '#48525e'];
  limb(ctx, 48, 86, 44, 136, 15, 12, steel);
  limb(ctx, 70, 86, 74, 136, 15, 12, steel);
  boot(ctx, 44, 145, 16, 12);
  boot(ctx, 75, 145, 16, 12);
  ctx.fillStyle = lg(ctx, 38, 42, 82, 88, [[0, '#9e3530'], [0.5, '#591815'], [1, '#260807']]);
  ctx.strokeStyle = '#e0b044';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(40, 44, 40, 44, 8);
  ctx.fill();
  ctx.stroke();
  // Алебарда
  limb(ctx, 94, 10, 92, 146, 5, 4.5, ['#c89862', '#7a522e', '#3b2412']);
  ctx.fillStyle = '#d4dee8';
  ctx.strokeStyle = '#1d2228';
  ctx.beginPath();
  ctx.moveTo(94, 10);
  ctx.lineTo(116, 26);
  ctx.lineTo(94, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Шлем с высоким алым плюмажем
  ctx.fillStyle = rg(ctx, 56, 24, 2, 16, [[0, '#ffffff'], [0.5, '#9eaab8'], [1, '#444e59']]);
  ctx.beginPath();
  ctx.roundRect(48, 18, 24, 25, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d9382e';
  ctx.beginPath();
  ctx.moveTo(60, 18);
  ctx.quadraticCurveTo(42, 0, 26, 22);
  ctx.quadraticCurveTo(46, 16, 62, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakeElderDragon() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 70, 66, 'rgba(255, 92, 48, 0.42)');
  drawDragonWing(ctx, 52, 62, -1, 1.15, '#c94c38', 'rgba(186, 52, 34, 0.78)', 'rgba(82, 16, 10, 0.45)');
  drawDragonWing(ctx, 74, 58, 1, 1.15, '#e05a42', 'rgba(212, 68, 42, 0.85)', 'rgba(92, 18, 12, 0.5)');
  const scales = ['#e05a42', '#9e281d', '#4d100a'];
  ctx.strokeStyle = scales[1];
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(38, 100);
  ctx.bezierCurveTo(6, 108, 10, 138, 30, 142);
  ctx.stroke();
  limb(ctx, 48, 96, 40, 142, 13, 9, scales);
  limb(ctx, 78, 96, 86, 142, 13, 9, scales);
  ctx.fillStyle = lg(ctx, 32, 66, 94, 106, [[0, '#e86848'], [0.6, '#9c261b'], [1, '#470f0a']]);
  ctx.strokeStyle = '#240806';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(62, 84, 28, 20, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  limb(ctx, 76, 72, 92, 32, 18, 13, scales);
  ctx.fillStyle = scales[0];
  ctx.beginPath();
  ctx.moveTo(82, 26);
  ctx.lineTo(120, 38);
  ctx.lineTo(114, 50);
  ctx.lineTo(84, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  eyeDot(ctx, 96, 32, 3.2, '#ffe066');
  return c;
}

function bakeVoidBehemoth() {
  const { c, ctx } = makeCanvas();
  glow(ctx, 64, 72, 66, 'rgba(148, 68, 224, 0.45)');
  const hide = ['#9c66c4', '#582d7d', '#241038'];
  limb(ctx, 44, 92, 38, 144, 24, 26, hide, '#140821');
  limb(ctx, 84, 92, 90, 144, 24, 26, hide, '#140821');
  ctx.fillStyle = lg(ctx, 22, 26, 106, 104, [[0, '#a872d1'], [0.55, '#582d7d'], [1, '#200d33']]);
  ctx.strokeStyle = '#140821';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(64, 62, 40, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  limb(ctx, 28, 48, 14, 114, 22, 28, hide, '#140821');
  limb(ctx, 100, 48, 114, 114, 22, 28, hide, '#140821');
  // Рога бездны
  ctx.strokeStyle = '#e0b8ff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(46, 34);
  ctx.quadraticCurveTo(26, 10, 40, 6);
  ctx.moveTo(82, 34);
  ctx.quadraticCurveTo(102, 10, 88, 6);
  ctx.stroke();
  eyeDot(ctx, 52, 44, 3.8, 'rgba(255, 112, 242, 1)');
  eyeDot(ctx, 76, 44, 3.8, 'rgba(255, 112, 242, 1)');
  return c;
}

const PROCEDURAL_BAKE_MAP = {
  // Замок людей
  militia: bakeMilitia,
  royal_griffin: bakeRoyalGriffin,
  swordsman: bakeSwordsman,
  chaplain: bakeChaplain,
  paladin: bakePaladin,
  archangel: bakeArchangel,
  seraph: bakeSeraph,
  // Некрополис
  ud_skeleton: bakeSkeleton,
  ud_zombie: bakeZombie,
  ud_wraith: bakeWraith,
  ud_vampire: bakeVampire,
  ud_lich: bakeLich,
  ud_dread_knight: bakeDreadKnight,
  ud_bone_dragon: bakeBoneDragon,
  ud_reaper: bakeReaper,
  // Цитадель стихий
  el_pixie: bakePixie,
  el_air: bakeAirElemental,
  el_water: bakeWaterElemental,
  el_earth: bakeEarthElemental,
  el_fire: bakeFireElemental,
  el_energy: bakeEnergyElemental,
  el_storm: bakeStormElemental,
  el_phoenix: bakePhoenix,
  // Враги и боссы
  goblin: bakeGoblin,
  skeleton: bakeSkeleton,
  orc: bakeOrc,
  dark_knight: bakeDreadKnight,
  captain: bakeCaptain,
  elder_dragon: bakeElderDragon,
  lich_archon: bakeLich,
  void_behemoth: bakeVoidBehemoth,
};

export const PROCEDURAL_UNIT_KEYS = Object.keys(PROCEDURAL_BAKE_MAP);

export function hasProceduralUnitBaker(key) {
  return Boolean(key && PROCEDURAL_BAKE_MAP[key]);
}

export function bakeProceduralUnitSprite(key) {
  const fn = PROCEDURAL_BAKE_MAP[key];
  return fn ? fn() : null;
}
