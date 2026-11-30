// =====================================================================
// Página inicial: mini-animações em loop nos 3 cartões.
// Com "reduzir movimento" mostra só uma imagem parada.
// =====================================================================
import { prepararCanvas, animar, prefereMenosMovimento, retanguloRedondo, seta } from '../common/ui.js';

const COR = { parkour: '#ff8a3d', drone: '#3dd6ff', colisao: '#ff4d6d', azul: '#5b9dff' };

// ---------------------------------------------------------------------
function cenaParkour(ctx, w, h, t) {
  const ciclo = 2.4;
  const f = (t % ciclo) / ciclo; // 0 → 1
  const chao = h;
  const b1 = { x0: -10, x1: w * 0.36, topo: h * 0.48 };
  const b2 = { x0: w * 0.6, x1: w + 10, topo: h * 0.56 };
  for (const b of [b1, b2]) {
    const g = ctx.createLinearGradient(0, b.topo, 0, chao);
    g.addColorStop(0, '#1f2a4d');
    g.addColorStop(1, '#10172d');
    ctx.fillStyle = g;
    ctx.fillRect(b.x0, b.topo, b.x1 - b.x0, chao - b.topo);
    ctx.strokeStyle = 'rgba(200,212,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.topo);
    ctx.lineTo(b.x1, b.topo);
    ctx.stroke();
    for (let y = b.topo + 16; y < chao; y += 26) {
      for (let x = b.x0 + 18; x < b.x1 - 14; x += 26) {
        ctx.fillStyle = Math.sin(x * 7.1 + y * 3.3) > 0.4 ? 'rgba(255,196,92,0.22)' : 'rgba(140,160,220,0.07)';
        ctx.fillRect(x, y, 12, 14);
      }
    }
  }
  // parábola de b1 para b2
  const x0 = b1.x1 - 4;
  const y0 = b1.topo;
  const x1 = b2.x0 + w * 0.12;
  const y1 = b2.topo;
  const altura = h * 0.22;
  const ponto = (u) => ({ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u - 4 * altura * u * (1 - u) });
  const u = Math.min(1, Math.max(0, (f - 0.1) / 0.6));
  ctx.fillStyle = COR.parkour;
  for (let i = 0; i <= 30; i++) {
    const ui = i / 30;
    if (ui > u) break;
    const q = ponto(ui);
    ctx.globalAlpha = 0.3 + 0.7 * ui;
    ctx.beginPath();
    ctx.arc(q.x, q.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = f > 0.85 ? 1 - (f - 0.85) / 0.15 : 1;
  const q = ponto(u);
  // boneco
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.strokeStyle = COR.parkour;
  ctx.fillStyle = COR.parkour;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.shadowColor = COR.parkour;
  ctx.shadowBlur = 10;
  const voa = u > 0 && u < 1;
  const L = voa
    ? [[[0, -12], [7, -8], [4, -2]], [[0, -12], [5, -6], [0, -1]], [[0, -12], [3, -24]], [[3, -22], [10, -26]], [[3, -22], [9, -24]]]
    : [[[-3, 0], [-2, -7], [0, -13]], [[3, 0], [2, -7], [0, -13]], [[0, -13], [1, -24]], [[1, -22], [-4, -15]], [[1, -22], [5, -15]]];
  for (const l of L) {
    ctx.beginPath();
    l.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(voa ? 5 : 1.5, -29, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------
function cenaDrone(ctx, w, h, t) {
  const cx = w / 2;
  const cy = h * 0.45 + Math.sin(t * 1.6) * 6;
  // chão
  ctx.fillStyle = '#10172d';
  ctx.fillRect(0, h * 0.86, w, h * 0.14);
  ctx.strokeStyle = 'rgba(166,175,202,0.4)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.lineTo(w, h * 0.86);
  ctx.stroke();
  ctx.fillStyle = 'rgba(61,214,255,0.12)';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.88, 60 - Math.sin(t * 1.6) * 4, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // setas
  seta(ctx, cx, cy - 10, cx, cy - 10 - h * 0.24, COR.drone, 3);
  seta(ctx, cx, cy + 6, cx, cy + 6 + h * 0.24, '#ff7b7b', 3);
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = COR.drone;
  ctx.fillText('4T', cx + 8, cy - h * 0.22);
  ctx.fillStyle = '#ff7b7b';
  ctx.fillText('P = mg', cx + 8, cy + h * 0.26);
  // drone
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#cfd6ec';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-54, -3);
  ctx.lineTo(54, -3);
  ctx.stroke();
  ctx.strokeStyle = '#7f89a8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-14, 6); ctx.lineTo(-22, 20); ctx.moveTo(14, 6); ctx.lineTo(22, 20);
  ctx.stroke();
  for (const mx of [-54, 54]) {
    ctx.fillStyle = '#2b3558';
    ctx.fillRect(mx - 6, -12, 12, 11);
    ctx.fillStyle = 'rgba(61,214,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(mx, -16, 28, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const c = Math.cos(t * 22 + mx);
    ctx.strokeStyle = '#e8ecf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(mx - 28 * c, -16);
    ctx.lineTo(mx + 28 * c, -16);
    ctx.stroke();
  }
  ctx.fillStyle = '#26305a';
  retanguloRedondo(ctx, -26, -12, 52, 19, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(61,214,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.shadowColor = COR.drone;
  ctx.shadowBlur = 10;
  ctx.fillStyle = COR.drone;
  ctx.beginPath();
  ctx.arc(-12, -3, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------
function cenaColisao(ctx, w, h, t) {
  const ciclo = 3;
  const f = (t % ciclo) / ciclo;
  const yEstrada = h * 0.55;
  const faixa = h * 0.13;
  ctx.fillStyle = '#1b2244';
  ctx.fillRect(0, yEstrada - faixa * 1.5, w, faixa * 3);
  ctx.strokeStyle = 'rgba(232,236,248,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, yEstrada - faixa * 1.5); ctx.lineTo(w, yEstrada - faixa * 1.5);
  ctx.moveTo(0, yEstrada + faixa * 1.5); ctx.lineTo(w, yEstrada + faixa * 1.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232,236,248,0.25)';
  for (const yy of [yEstrada - faixa / 2, yEstrada + faixa / 2]) {
    for (let x = 0; x < w; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + 14, yy);
      ctx.stroke();
    }
  }
  const comp = w * 0.2;
  const larg = faixa * 0.75;
  const meio = w / 2;
  // antes do choque (f < 0.45) aproximam-se; depois afastam-se mais devagar
  const fc = 0.45;
  let x1;
  let x2;
  if (f < fc) {
    const u = f / fc;
    x1 = -comp + (meio - comp / 2 + comp) * u;
    x2 = w + comp - (w + comp - meio - comp / 2) * u;
  } else {
    const u = (f - fc) / (1 - fc);
    x1 = meio - comp / 2 - u * w * 0.18;
    x2 = meio + comp / 2 + u * w * 0.28;
  }
  const carro = (x, cor, dir) => {
    ctx.save();
    ctx.translate(x, yEstrada);
    ctx.scale(dir, 1);
    ctx.fillStyle = cor;
    retanguloRedondo(ctx, -comp / 2, -larg / 2, comp, larg, larg * 0.3);
    ctx.fill();
    ctx.fillStyle = 'rgba(11,16,32,0.7)';
    retanguloRedondo(ctx, -comp * 0.18, -larg * 0.36, comp * 0.26, larg * 0.72, 4);
    ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.fillRect(comp / 2 - 4, -larg * 0.38, 3, larg * 0.2);
    ctx.fillRect(comp / 2 - 4, larg * 0.18, 3, larg * 0.2);
    ctx.restore();
  };
  carro(x1, COR.azul, 1);
  carro(x2, COR.colisao, -1);
  // faíscas no choque
  if (f > fc && f < fc + 0.12) {
    const k = (f - fc) / 0.12;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 6 + k * 34;
      ctx.fillStyle = i % 2 ? '#fbbf24' : '#fff3c4';
      ctx.beginPath();
      ctx.arc(meio + Math.cos(a) * r, yEstrada + Math.sin(a) * r, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#a6afca';
  ctx.textAlign = 'center';
  ctx.fillText(f < fc ? 'p = m₁v₁ + m₂v₂' : "p' = p ✓", meio, yEstrada - faixa * 1.5 - 16);
}

// ---------------------------------------------------------------------
const CENAS = { parkour: cenaParkour, drone: cenaDrone, colisao: cenaColisao };
const parado = prefereMenosMovimento();
const telas = [...document.querySelectorAll('canvas[data-anim]')].map((c) => {
  const cena = CENAS[c.dataset.anim];
  const tela = { c, cena, visivel: true, info: null };
  // imagem parada representativa quando não há animação
  const tParado = { parkour: 1.1, drone: 0.4, colisao: 1.45 }[c.dataset.anim];
  tela.desenhar = (t) => {
    const { ctx, w, h } = tela.info;
    if (!w) return;
    ctx.clearRect(0, 0, w, h);
    cena(ctx, w, h, parado ? tParado : t);
  };
  tela.info = prepararCanvas(c, () => tela.desenhar(performance.now() / 1000));
  return tela;
});

// só anima o que está visível no ecrã
const io = new IntersectionObserver((entradas) => {
  for (const e of entradas) {
    const t = telas.find((x) => x.c === e.target);
    if (t) t.visivel = e.isIntersecting;
  }
});
telas.forEach((t) => io.observe(t.c));

if (parado) {
  telas.forEach((t) => t.desenhar(0));
  document.fonts?.ready.then(() => telas.forEach((t) => t.desenhar(0)));
} else {
  animar((dt, tempo) => {
    for (const t of telas) if (t.visivel) t.desenhar(tempo / 1000);
  });
}
