// =====================================================================
// Tópico 1: Parkour (animação + interface)
// A física vem de js/physics/parkour.js; aqui só se desenha e se liga à UI.
// =====================================================================
import {
  analisarSalto, posicao, velocidade, validarEntradas, EXEMPLOS, G, LIMITE_QUEDA_SEGURA,
} from '../physics/parkour.js';
import * as ui from '../common/ui.js';

const $ = (s) => document.querySelector(s);
const DEF = EXEMPLOS[0].valores;
const CAMARA_LENTA = 0.5; // a animação corre a metade da velocidade real
const ALTURA_PESSOA = 1.75; // m

const el = {
  canvas: $('#canvas'),
  resultado: $('#resultado'),
  stats: $('#stats'),
  msg: $('#msg'),
  passos: $('#passos'),
  hud: $('#hud'),
  simular: $('#btn-simular'),
  repor: $('#btn-repor'),
  tabela: $('#tabela-validacao'),
  desafio: $('#btn-desafio'),
  placar: $('#placar'),
};

const estado = {
  p: { ...DEF },
  analise: null, // resultado da última simulação
  fase: 'parado', // parado | agachar | voo | queda | fim
  t: 0, // tempo físico do voo (s)
  tFase: 0,
  queda: null, // queda "visual" depois de bater na parede
  particulas: [],
  pararAnim: null,
  desafio: { ativo: false, pontos: 0, seguidos: 0, vidas: 3, nivel: 1, aEspera: false, fimDeJogo: false },
};

// ---------------------------------------------------------------------
// Controlos
// ---------------------------------------------------------------------
const controlos = ui.criarControlos($('#controlos'), [
  { id: 'v0', nome: 'Velocidade de salto', simbolo: 'v_0', unidade: 'm/s', min: 1, max: 12, step: 0.1, valor: DEF.v0 },
  { id: 'angulo', nome: 'Ângulo do salto', simbolo: '\\theta', unidade: '°', min: 0, max: 60, step: 1, valor: DEF.angulo },
  { id: 'h1', nome: 'Prédio de partida', simbolo: 'h_1', unidade: 'm', min: 5, max: 40, step: 0.5, valor: DEF.h1 },
  { id: 'h2', nome: 'Prédio de chegada', simbolo: 'h_2', unidade: 'm', min: 5, max: 40, step: 0.5, valor: DEF.h2 },
  { id: 'd', nome: 'Distância entre prédios', simbolo: 'd', unidade: 'm', min: 1, max: 8, step: 0.1, valor: DEF.d },
], aoMudarValores);

function aoMudarValores(valores) {
  if (estado.fase === 'voo' || estado.fase === 'agachar') return; // não estragar a animação em curso
  estado.p = valores;
  estado.analise = null;
  estado.fase = 'parado';
  estado.particulas = [];
  el.msg.textContent = '';
  if (el.resultado.textContent) {
    ui.mostrarResultado(el.resultado, 'info', 'Valores alterados', 'Carrega em <strong>Simular</strong> para ver o novo salto.');
    el.stats.innerHTML = '';
  }
  desenhar();
}

// ---------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------
const tela = ui.prepararCanvas(el.canvas, () => desenhar());
const cores = {
  accent: ui.corCSS('--accent'),
  texto: '#e8ecf8',
  muted: '#a6afca',
  dim: '#7f89a8',
  ok: ui.corCSS('--ok'),
  erro: ui.corCSS('--erro'),
  aviso: ui.corCSS('--aviso'),
};

/** Calcula a "câmara": escala igual em x e y (desenho à escala). */
function vista(p, a) {
  const { w, h } = tela;
  const pad = { l: 58, r: 14, t: 16, b: 30 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;

  let x0 = -3;
  let x1 = Math.max(p.d + 5, a ? a.xFinal + 2.5 : 0);
  let yTop = Math.max(p.h1, p.h2) + (a ? Math.max(a.hMax - Math.max(p.h1, p.h2), 0) + 2.5 : 5);
  let yBot = a && a.tipo !== 'chega' ? Math.max(0, a.yFinal - 3) : Math.max(0, Math.min(p.h1, p.h2) - 4);
  if (a && a.tipo === 'chao') yBot = 0;

  const s = Math.min(plotW / (x1 - x0), plotH / (yTop - yBot));
  const extraX = plotW / s - (x1 - x0);
  x0 -= extraX * 0.45;
  x1 += extraX * 0.55;
  const extraY = plotH / s - (yTop - yBot);
  const desce = Math.min(extraY * 0.6, yBot);
  yBot -= desce;
  yTop += extraY - desce;

  return {
    s, x0, x1, yBot, yTop, pad,
    X: (x) => pad.l + (x - x0) * s,
    Y: (y) => pad.t + plotH - (y - yBot) * s,
  };
}

let vistaAtual = null;

function desenhar() {
  const { ctx, w, h } = tela;
  if (!w) return;
  const p = estado.p;
  const a = estado.analise;
  const mostrarSalto = a && estado.fase !== 'parado';
  const v = vista(p, mostrarSalto ? a : null);
  vistaAtual = v;

  ctx.clearRect(0, 0, w, h);
  desenharFundo(ctx, w, h);
  desenharPredios(ctx, v, p, w, h);
  desenharRegua(ctx, v, h);
  desenharCota(ctx, v, p);

  if (mostrarSalto) {
    desenharTrajeto(ctx, v, p, a);
  } else {
    // Praticante parado na borda do 1.º prédio
    boneco(ctx, v.X(-0.45), v.Y(p.h1), tamanhoBoneco(v), 'pe', cores.accent);
    ui.etiqueta(ctx, 'Pronto para saltar', v.X(-0.45), v.Y(p.h1) - tamanhoBoneco(v) - 18, { cor: cores.muted, tamanho: 12 });
  }

  desenharParticulas(ctx, v);
  desenharHud(ctx, w);
}

function desenharFundo(ctx, w, h) {
  // estrelas fixas (pseudo-aleatórias, sempre iguais)
  ctx.save();
  for (let i = 0; i < 60; i++) {
    const x = (Math.sin(i * 127.1) * 0.5 + 0.5) * w;
    const y = (Math.sin(i * 311.7) * 0.5 + 0.5) * h * 0.6;
    ctx.globalAlpha = 0.15 + 0.35 * (Math.sin(i * 74.7) * 0.5 + 0.5);
    ctx.fillStyle = '#cfd8ff';
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  ctx.restore();
}

function desenharPredios(ctx, v, p, w, h) {
  const chaoY = v.Y(0);
  const base = Math.min(chaoY, h);
  const predio = (xa, xb, altura, idx) => {
    const X0 = Math.max(v.X(xa), -50); // xa, xb em metros → píxeis
    const X1 = Math.min(v.X(xb), w + 50);
    const topo = v.Y(altura);
    const g = ctx.createLinearGradient(0, topo, 0, base);
    g.addColorStop(0, '#1d2747');
    g.addColorStop(1, '#111830');
    ctx.fillStyle = g;
    ctx.fillRect(X0, topo, X1 - X0, base - topo);
    // janelas (à escala: 1,2 m × 1,4 m, a cada 2,6 m × 3 m)
    ctx.save();
    ctx.beginPath();
    ctx.rect(X0, topo, X1 - X0, base - topo);
    ctx.clip();
    const jW = 1.2 * v.s;
    const jH = 1.4 * v.s;
    if (jW > 3) {
      for (let andar = 1; andar * 3 <= altura; andar++) {
        const yj = v.Y(altura - andar * 3 + 2.2);
        if (yj > base) break;
        for (let k = 0; k < 40; k++) {
          const xm = idx === 0 ? -1.9 - k * 2.6 : p.d + 1.0 + k * 2.6;
          const xj = v.X(xm);
          if (xj < -jW || xj > w) continue;
          const aceso = Math.sin(andar * 12.9898 + k * 78.233 + idx * 3.1) > 0.35;
          ctx.fillStyle = aceso ? 'rgba(255, 196, 92, 0.24)' : 'rgba(140, 160, 220, 0.07)';
          ctx.fillRect(xj, yj, jW, jH);
        }
      }
    }
    ctx.restore();
    // aresta do telhado
    ctx.strokeStyle = 'rgba(200, 212, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X0, topo);
    ctx.lineTo(X1, topo);
    ctx.stroke();
    // parede do lado do vão
    ctx.strokeStyle = 'rgba(200, 212, 255, 0.22)';
    ctx.beginPath();
    const xv = idx === 0 ? v.X(0) : v.X(p.d);
    ctx.moveTo(xv, topo);
    ctx.lineTo(xv, base);
    ctx.stroke();
    // altura do prédio
    const xr = idx === 0 ? v.X(0) - 8 : v.X(p.d) + 8;
    ui.etiqueta(ctx, `h${idx === 0 ? '₁' : '₂'} = ${ui.fmt(altura, 1)} m`, xr, topo + 18, {
      alinhar: idx === 0 ? 'right' : 'left', cor: cores.texto, fundo: 'rgba(11,16,32,0.7)', tamanho: 12,
    });
  };
  predio(v.x0 - 5, 0, p.h1, 0);
  predio(p.d, v.x1 + 5, p.h2, 1);

  // chão (se estiver visível) ou "corte" a indicar que os prédios continuam para baixo
  if (chaoY <= h + 1) {
    ctx.fillStyle = '#0a0e1b';
    ctx.fillRect(0, chaoY, w, h - chaoY);
    ctx.strokeStyle = 'rgba(166, 175, 202, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, chaoY);
    ctx.lineTo(w, chaoY);
    ctx.stroke();
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(166, 175, 202, 0.35)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(v.X(0), h - 8);
    ctx.lineTo(v.X(p.d), h - 8);
    ctx.stroke();
    ctx.restore();
    ui.etiqueta(ctx, 'os prédios continuam até ao chão ↓', (v.X(0) + v.X(p.d)) / 2, h - 22, { cor: cores.dim, tamanho: 11, fundo: 'rgba(11,16,32,0.6)' });
  }
}

function desenharRegua(ctx, v, h) {
  const passo = ui.passoRegua(1 / v.s, 36);
  ctx.save();
  ctx.fillStyle = 'rgba(11, 16, 32, 0.78)';
  ctx.fillRect(0, 0, v.pad.l - 8, h);
  ctx.strokeStyle = 'rgba(166, 175, 202, 0.45)';
  ctx.fillStyle = cores.muted;
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const xr = v.pad.l - 10;
  ctx.beginPath();
  ctx.moveTo(xr, 0);
  ctx.lineTo(xr, h);
  ctx.stroke();
  const ini = Math.ceil(v.yBot / passo) * passo;
  for (let y = ini; y <= v.yTop; y += passo) {
    const Y = v.Y(y);
    if (Y < 8 || Y > h - 4) continue;
    ctx.beginPath();
    ctx.moveTo(xr - 6, Y);
    ctx.lineTo(xr, Y);
    ctx.stroke();
    ctx.fillText(`${ui.fmt(y, passo < 1 ? 1 : 0)}`, xr - 9, Y);
    // linhas guia muito suaves
    ctx.save();
    ctx.strokeStyle = 'rgba(166, 175, 202, 0.06)';
    ctx.beginPath();
    ctx.moveTo(xr, Y);
    ctx.lineTo(tela.w, Y);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(12, v.pad.t + 30);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = cores.dim;
  ctx.fillText('altura (m)', 0, 0);
  ctx.restore();
  ctx.restore();
}

function desenharCota(ctx, v, p) {
  const yC = Math.min(p.h1, p.h2) - Math.min(2.2, 18 / v.s);
  const Y = v.Y(yC);
  const xa = v.X(0) + 2;
  const xb = v.X(p.d) - 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(232, 236, 248, 0.6)';
  ctx.fillStyle = 'rgba(232, 236, 248, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(xa, Y);
  ctx.lineTo(xb, Y);
  ctx.stroke();
  for (const [x, dir] of [[xa, 1], [xb, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x, Y);
    ctx.lineTo(x + 7 * dir, Y - 4);
    ctx.lineTo(x + 7 * dir, Y + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ui.etiqueta(ctx, `d = ${ui.fmt(p.d, 1)} m`, (xa + xb) / 2, Y - 16, { tamanho: 12 });
}

const tamanhoBoneco = (v) => Math.max(ALTURA_PESSOA * v.s, 30);

function desenharTrajeto(ctx, v, p, a) {
  const t = estado.t;
  // rasto pontilhado
  ctx.save();
  ctx.fillStyle = cores.accent;
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const ti = (a.tVoo * i) / n;
    if (ti > t) break;
    const q = posicao(p, ti);
    ctx.globalAlpha = 0.35 + 0.65 * (i / n);
    ctx.beginPath();
    ctx.arc(v.X(q.x), v.Y(q.y), 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // marcador da altura máxima
  if (a.vy0 > 0 && t >= a.tHMax) {
    const q = posicao(p, a.tHMax);
    const X = v.X(q.x);
    const Y = v.Y(q.y);
    ctx.save();
    ctx.strokeStyle = cores.accent;
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(v.X(0), Y);
    ctx.lineTo(X + 40, Y);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = cores.accent;
    ctx.translate(X, Y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
    ui.etiqueta(ctx, `h_máx = ${ui.fmt(a.hMax, 2)} m`, X, Y - 20, { cor: cores.accent, borda: cores.accent, tamanho: 12 });
  }

  // altura na vertical da borda do 2.º prédio, y(t_d): o coração do algoritmo
  if (a.tBorda !== null && t >= a.tBorda && a.yBorda > v.yBot) {
    const X = v.X(p.d);
    const Y = v.Y(a.yBorda);
    const cor = a.chega ? cores.ok : cores.erro;
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X, Y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ui.etiqueta(ctx, `y(t_d) = ${ui.fmt(a.yBorda, 2)} m`, X + 12, Y + 20, { cor, borda: cor, alinhar: 'left', tamanho: 12 });
  }

  // praticante
  let pos;
  let pose;
  if (estado.fase === 'agachar') {
    pos = { x: -0.3, y: p.h1 };
    pose = 'agachado';
  } else if (estado.fase === 'queda' && estado.queda) {
    pos = { x: p.d - 0.25, y: estado.queda.y };
    pose = estado.queda.noChao ? 'caido' : 'queda';
  } else {
    pos = posicao(p, t);
    if (estado.fase === 'fim') {
      pose = a.chega ? 'aterrar' : a.tipo === 'chao' ? 'caido' : 'queda';
      if (a.tipo === 'parede') pos.x -= 0.25;
    } else {
      pose = 'voo';
    }
  }
  const H = tamanhoBoneco(v);
  boneco(ctx, v.X(pos.x), v.Y(pos.y), H, pose, cores.accent);

  // vetor velocidade (e componentes) durante o voo
  if (estado.fase === 'voo') {
    const vel = velocidade(p, t);
    const k = Math.min(9, Math.max(4, 0.15 * v.s)); // px por m/s
    const cx = v.X(pos.x);
    const cy = v.Y(pos.y) - H * 0.5;
    ui.seta(ctx, cx, cy, cx + vel.vx * k, cy, 'rgba(232,236,248,0.45)', 2);
    ui.seta(ctx, cx, cy, cx, cy - vel.vy * k, 'rgba(232,236,248,0.45)', 2);
    ui.seta(ctx, cx, cy, cx + vel.vx * k, cy - vel.vy * k, '#ffffff', 3, `v = ${ui.fmt(vel.v, 1)} m/s`);
  }
}

/** Boneco "stick figure". (x, y) = pés; H = altura em px. */
function boneco(ctx, x, y, H, pose, cor) {
  const u = H / 7;
  const POSES = {
    pe: { cab: [0.3, -6.3], linhas: [[[-0.5, 0], [-0.3, -1.7], [0, -3.4]], [[0.5, 0], [0.3, -1.7], [0, -3.4]], [[0, -3.4], [0.2, -5.5]], [[0.2, -5.2], [-0.5, -4.2], [-0.7, -3.2]], [[0.2, -5.2], [0.8, -4.2], [1.0, -3.3]]] },
    agachado: { cab: [1.05, -4.5], linhas: [[[-0.6, 0], [0.7, -1.2], [-0.4, -2.2]], [[0.3, 0], [1.2, -1.1], [-0.4, -2.2]], [[-0.4, -2.2], [0.6, -3.8]], [[0.5, -3.6], [-0.5, -3.0], [-1.3, -3.5]], [[0.5, -3.6], [-0.3, -3.3], [-1.1, -3.9]]] },
    voo: { cab: [0.9, -5.8], linhas: [[[0, -2.9], [1.1, -2.3], [0.6, -0.9]], [[0, -2.9], [0.8, -1.8], [0.1, -0.7]], [[0, -2.9], [0.5, -5.0]], [[0.45, -4.7], [1.4, -5.3], [2.1, -5.8]], [[0.45, -4.7], [1.3, -4.8], [2.0, -5.2]]] },
    aterrar: { cab: [1.1, -4.4], linhas: [[[-0.4, 0], [0.8, -1.1], [-0.2, -2.1]], [[0.4, 0], [1.3, -1.0], [-0.2, -2.1]], [[-0.2, -2.1], [0.7, -3.7]], [[0.6, -3.5], [1.6, -3.2], [2.2, -2.6]], [[0.6, -3.5], [1.4, -2.8], [1.9, -2.2]]] },
    queda: { cab: [-0.2, -6.2], linhas: [[[-0.6, 0], [-0.2, -1.6], [0, -3.3]], [[0.4, -0.2], [0.5, -1.7], [0, -3.3]], [[0, -3.3], [-0.1, -5.4]], [[-0.1, -5.1], [-1.0, -5.8], [-1.4, -6.7]], [[-0.1, -5.1], [0.8, -5.9], [1.1, -6.8]]] },
  };
  ctx.save();
  ctx.translate(x, y);
  let def = POSES[pose] || POSES.pe;
  if (pose === 'caido') {
    def = POSES.pe;
    ctx.translate(-3.2 * u, -0.7 * u);
    ctx.rotate(-Math.PI / 2);
    ctx.translate(0, 3.2 * u);
  }
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = Math.max(2.2, u * 0.55);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = cor;
  ctx.shadowBlur = 10;
  for (const l of def.linhas) {
    ctx.beginPath();
    l.forEach(([a, b], i) => (i ? ctx.lineTo(a * u, b * u) : ctx.moveTo(a * u, b * u)));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(def.cab[0] * u, def.cab[1] * u, 0.75 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function desenharParticulas(ctx, v) {
  ctx.save();
  for (const q of estado.particulas) {
    ctx.globalAlpha = Math.max(0, q.vida / q.vidaMax);
    ctx.fillStyle = q.cor;
    ctx.beginPath();
    ctx.arc(v.X(q.x), v.Y(q.y), q.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function criarParticulas(x, y, cor, n, forca) {
  if (ui.prefereMenosMovimento()) return; // efeito decorativo
  for (let i = 0; i < n; i++) {
    const ang = Math.PI * (0.1 + 0.8 * Math.random());
    const vel = forca * (0.4 + Math.random());
    estado.particulas.push({
      x, y, vx: Math.cos(ang) * vel * (Math.random() < 0.5 ? -1 : 1), vy: Math.sin(ang) * vel,
      vida: 0.6 + Math.random() * 0.5, vidaMax: 1.1, r: 1.5 + Math.random() * 2.2, cor,
    });
  }
}

function atualizarParticulas(dt) {
  for (const q of estado.particulas) {
    q.vy -= G * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vida -= dt;
  }
  estado.particulas = estado.particulas.filter((q) => q.vida > 0);
}

function desenharHud(ctx, w) {
  if (estado.fase === 'parado' || !estado.analise) return;
  ui.etiqueta(ctx, `t = ${ui.fmt(estado.t, 2)} s`, w - 12, 22, { alinhar: 'right', tamanho: 13 });
  if (estado.fase === 'voo') {
    ui.etiqueta(ctx, `câmara lenta ×${ui.fmt(CAMARA_LENTA, 1)}`, w - 12, 50, { alinhar: 'right', cor: cores.dim, tamanho: 11 });
  }
}

// ---------------------------------------------------------------------
// Simulação
// ---------------------------------------------------------------------
function simular() {
  if (estado.desafio.ativo && (estado.desafio.aEspera || estado.desafio.fimDeJogo)) return;
  const p = controlos.valores();
  const erros = validarEntradas(p);
  if (erros.length) {
    el.msg.textContent = erros.join(' ');
    return;
  }
  el.msg.textContent = '';
  estado.p = p;
  estado.analise = analisarSalto(p);
  estado.fase = 'agachar';
  estado.tFase = 0;
  estado.t = 0;
  estado.queda = null;
  estado.particulas = [];
  ui.mostrarResultado(el.resultado, null);
  el.stats.innerHTML = '';
  mostrarContas(p, estado.analise);

  estado.pararAnim?.();
  // A animação do salto é o próprio conteúdo (e é pedida pelo utilizador), por isso corre
  // sempre. Com "reduzir movimento" só se tiram os efeitos decorativos (partículas).
  if (estado.desafio.ativo) el.simular.disabled = true;
  mostrarPalcoSeEscondido();
  estado.pararAnim = ui.animar(passoAnimacao);
}

/** No telemóvel o botão fica longe do canvas: faz scroll até à animação. */
function mostrarPalcoSeEscondido() {
  const r = el.canvas.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) {
    el.canvas.scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'center' });
  }
}

function passoAnimacao(dt) {
  const a = estado.analise;
  const dtFis = dt * CAMARA_LENTA;
  if (estado.fase === 'agachar') {
    estado.tFase += dt;
    if (estado.tFase >= 0.3) estado.fase = 'voo';
  } else if (estado.fase === 'voo') {
    estado.t = Math.min(estado.t + dtFis, a.tVoo);
    if (estado.t >= a.tVoo) {
      estado.fase = 'fim';
      terminarVoo();
    }
  } else if (estado.fase === 'queda') {
    const q = estado.queda;
    if (!q.noChao) {
      q.vy -= G * dtFis * 2;
      q.y += q.vy * dtFis * 2;
      const fundo = Math.max(0, (vistaAtual?.yBot ?? 0) - 2.5);
      if (q.y <= fundo) {
        q.y = fundo;
        q.noChao = true; // chegou ao chão (ou saiu do ecrã por baixo)
        if (fundo === 0) criarParticulas(estado.p.d - 0.5, 0, 'rgba(180,190,220,0.8)', 14, 3);
      }
    }
  }
  atualizarParticulas(dtFis);
  desenhar();
  const continuar = estado.fase === 'voo' || estado.fase === 'agachar' || estado.particulas.length > 0
    || (estado.fase === 'queda' && !estado.queda.noChao);
  if (!continuar) {
    el.simular.disabled = false;
    if (estado.desafio.ativo) aposJogadaDesafio();
  }
  return continuar;
}

function terminarVoo() {
  const a = estado.analise;
  const p = estado.p;
  if (a.chega) {
    criarParticulas(a.xFinal, p.h2, 'rgba(200,210,235,0.85)', a.perigosa ? 26 : 14, a.perigosa ? 4 : 2.5);
  } else if (a.tipo === 'parede') {
    criarParticulas(p.d, a.yBorda, cores.erro, 22, 4);
    estado.fase = 'queda';
    estado.queda = { y: a.yBorda, vy: 0, noChao: false };
  } else {
    criarParticulas(a.xFinal, 0, 'rgba(200,210,235,0.85)', 18, 3);
  }
  mostrarResultadoFinal(p, a);
}

function mostrarResultadoFinal(p, a) {
  const kmh = a.vImpacto * 3.6;
  if (a.chega && !a.perigosa) {
    ui.mostrarResultado(el.resultado, 'ok', 'Chegou ao outro prédio!',
      `Passou a borda ${ui.fmt(a.yBorda - p.h2, 2)} m acima e aterrou ${ui.fmt(a.distanciaNoTelhado, 2)} m dentro do telhado.`);
  } else if (a.chega) {
    ui.mostrarResultado(el.resultado, 'aviso', 'Chegou, mas a aterragem é perigosa!',
      `Cai ${ui.fmt(a.quedaVertical, 1)} m na vertical e bate a ${ui.fmt(a.vImpacto, 1)} m/s (${ui.fmt(kmh, 0)} km/h). Acima de ${ui.fmt(LIMITE_QUEDA_SEGURA, 1)} m de queda, o risco de lesão é alto.`);
  } else if (a.tipo === 'parede') {
    ui.mostrarResultado(el.resultado, 'erro', 'Caiu! Bateu na parede do 2.º prédio.',
      `Passou ${ui.fmt(a.faltaAltura, 2)} m abaixo da borda. Precisava de mais velocidade ou de outro ângulo.`);
  } else {
    ui.mostrarResultado(el.resultado, 'erro', 'Caiu entre os prédios!',
      `Nem chegou à parede: faltaram ${ui.fmt(a.faltaDistancia, 2)} m na horizontal.`);
  }

  const folga = a.yBorda === null ? null : a.yBorda - p.h2;
  ui.mostrarStats(el.stats, [
    { valor: ui.fmt(a.tVoo, 2), unidade: 's', legenda: 'Tempo de voo' },
    { valor: ui.fmt(a.hMax, 2), unidade: 'm', legenda: 'Altura máxima' },
    { valor: ui.fmt(a.xFinal, 2), unidade: 'm', legenda: 'Alcance horizontal', extra: 'desde a borda de partida' },
    { valor: ui.fmt(a.vImpacto, 2), unidade: 'm/s', legenda: 'Velocidade de impacto', extra: `${ui.fmt(kmh, 1)} km/h`, estado: a.perigosa ? 'aviso' : null },
    {
      valor: a.yBorda === null ? '—' : ui.fmt(a.yBorda, 2),
      unidade: 'm',
      legenda: 'Altura na borda, y(t_d)',
      extra: folga === null ? '' : folga >= 0 ? `folga de ${ui.fmt(folga, 2)} m sobre h₂` : `faltaram ${ui.fmt(-folga, 2)} m`,
      estado: a.chega ? 'ok' : 'erro',
    },
  ]);
}

function repor() {
  estado.pararAnim?.();
  if (estado.desafio.ativo) sairDesafio();
  controlos.repor();
  estado.p = controlos.valores();
  estado.analise = null;
  estado.fase = 'parado';
  estado.particulas = [];
  estado.queda = null;
  el.simular.disabled = false;
  ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'Carrega em <strong>Simular</strong> para ver o salto.');
  el.stats.innerHTML = '';
  mostrarContas(estado.p, analisarSalto(estado.p));
  desenhar();
}

// ---------------------------------------------------------------------
// Contas passo a passo (símbolos → números → resultado)
// ---------------------------------------------------------------------
function mostrarContas(p, a) {
  const { fx, fxp } = ui;
  const g = fx(G, 2);
  const passos = [];
  passos.push({
    titulo: 'Ler os dados',
    eqs: [`v_0 = ${fx(p.v0)}\\ \\text{m/s},\\quad \\theta = ${fx(p.angulo, 0)}^\\circ,\\quad h_1 = ${fx(p.h1)}\\ \\text{m},\\quad h_2 = ${fx(p.h2)}\\ \\text{m},\\quad d = ${fx(p.d)}\\ \\text{m},\\quad g = ${g}\\ \\text{m/s}^2`],
  });
  passos.push({
    titulo: 'Decompor a velocidade inicial',
    texto: 'Na horizontal a velocidade é constante. Na vertical começa com v<sub>y0</sub> e vai diminuindo por causa da gravidade.',
    eqs: [
      `v_x = v_0\\cos\\theta = ${fx(p.v0)}\\cdot\\cos ${fx(p.angulo, 0)}^\\circ = ${fx(a.vx, 3)}\\ \\text{m/s}`,
      `v_{y0} = v_0\\sin\\theta = ${fx(p.v0)}\\cdot\\sin ${fx(p.angulo, 0)}^\\circ = ${fx(a.vy0, 3)}\\ \\text{m/s}`,
    ],
  });
  passos.push({
    titulo: 'Instante em que passa na vertical da borda do 2.º prédio',
    eqs: [`t_d = \\dfrac{d}{v_x} = \\dfrac{${fx(p.d)}}{${fx(a.vx, 3)}} = ${fx(a.tBorda, 3)}\\ \\text{s}`],
  });
  passos.push({
    titulo: 'Altura nesse instante',
    eqs: [
      'y(t_d) = h_1 + v_{y0}\\,t_d - \\tfrac{1}{2}\\,g\\,t_d^2',
      `y(t_d) = ${fx(p.h1)} + ${fx(a.vy0, 3)}\\cdot ${fx(a.tBorda, 3)} - \\tfrac{1}{2}\\cdot ${g}\\cdot ${fx(a.tBorda, 3)}^2 = ${fx(a.yBorda, 3)}\\ \\text{m}`,
    ],
  });
  if (a.chega) {
    passos.push({
      titulo: 'Decisão: chega?',
      estado: 'ok',
      eqs: [`y(t_d) = ${fx(a.yBorda, 2)}\\ \\text{m} \\;\\ge\\; h_2 = ${fx(p.h2, 2)}\\ \\text{m} \\quad\\Rightarrow\\quad \\textbf{chega!}`],
    });
    passos.push({
      titulo: 'Tempo de voo (quando a altura volta a ser h₂)',
      texto: 'Resolve-se a equação do 2.º grau e fica-se com a raiz positiva, a da descida.',
      eqs: [
        'h_1 + v_{y0}\\,t - \\tfrac{1}{2}g\\,t^2 = h_2 \\;\\Rightarrow\\; t = \\dfrac{v_{y0} + \\sqrt{v_{y0}^2 + 2g\\,(h_1 - h_2)}}{g}',
        `t = \\dfrac{${fx(a.vy0, 3)} + \\sqrt{${fx(a.vy0, 3)}^2 + 2\\cdot ${g}\\cdot ${fxp(p.h1 - p.h2)}}}{${g}} = ${fx(a.tVoo, 3)}\\ \\text{s}`,
      ],
    });
    passos.push({
      titulo: 'Ponto de aterragem',
      eqs: [`x = v_x\\,t = ${fx(a.vx, 3)}\\cdot ${fx(a.tVoo, 3)} = ${fx(a.xFinal, 2)}\\ \\text{m} \\quad (${fx(a.distanciaNoTelhado, 2)}\\ \\text{m dentro do telhado})`],
    });
  } else {
    passos.push({
      titulo: 'Decisão: chega?',
      estado: 'erro',
      eqs: [
        `y(t_d) = ${fx(a.yBorda, 2)}\\ \\text{m} \\;<\\; h_2 = ${fx(p.h2, 2)}\\ \\text{m} \\quad\\Rightarrow\\quad \\textbf{cai!}`,
        a.tipo === 'parede'
          ? `\\text{Faltou: } h_2 - y(t_d) = ${fx(p.h2, 2)} - ${fx(a.yBorda, 2)} = ${fx(a.faltaAltura, 2)}\\ \\text{m}\\ \\ (\\text{bate na parede})`
          : `y(t_d) < 0 \\Rightarrow \\text{toca no chão antes: } t = \\dfrac{v_{y0} + \\sqrt{v_{y0}^2 + 2g\\,h_1}}{g} = ${fx(a.tVoo, 3)}\\ \\text{s},\\ \\ x = ${fx(a.xFinal, 2)}\\ \\text{m} < d`,
      ],
    });
  }
  passos.push(a.vy0 > 0
    ? {
      titulo: 'Altura máxima (quando v_y = 0)',
      eqs: [`h_{\\max} = h_1 + \\dfrac{v_{y0}^2}{2g} = ${fx(p.h1)} + \\dfrac{${fx(a.vy0, 3)}^2}{2\\cdot ${g}} = ${fx(a.hMax, 2)}\\ \\text{m}`],
    }
    : {
      titulo: 'Altura máxima',
      texto: 'Como θ = 0, a velocidade vertical inicial é zero e ele só desce: o ponto mais alto é a própria partida.',
      eqs: [`h_{\\max} = h_1 = ${fx(p.h1)}\\ \\text{m}`],
    });
  passos.push({
    titulo: `Velocidade ${a.chega ? 'de impacto' : 'no momento do embate'}`,
    eqs: [
      `v_y = v_{y0} - g\\,t = ${fx(a.vy0, 3)} - ${g}\\cdot ${fx(a.tVoo, 3)} = ${fx(a.vyFinal, 2)}\\ \\text{m/s}`,
      `v = \\sqrt{v_x^2 + v_y^2} = \\sqrt{${fx(a.vx, 2)}^2 + ${fxp(a.vyFinal, 2)}^2} = ${fx(a.vImpacto, 2)}\\ \\text{m/s} \\;=\\; ${fx(a.vImpacto * 3.6, 1)}\\ \\text{km/h}`,
    ],
  });
  const lhs = a.vImpacto ** 2;
  const rhs = p.v0 ** 2 + 2 * G * (p.h1 - a.yFinal);
  passos.push({
    titulo: 'Verificação: conservação da energia',
    texto: 'Sem atrito do ar, a energia mecânica conserva-se. A velocidade final tem de cumprir esta igualdade, que serve de prova dos nove.',
    estado: Math.abs(lhs - rhs) < 1e-6 ? 'ok' : 'erro',
    eqs: [`v^2 = v_0^2 + 2g\\,(h_1 - y_f) \\;\\Rightarrow\\; ${fx(a.vImpacto, 2)}^2 = ${fx(lhs, 2)} \\;\\;=\\;\\; ${fx(p.v0)}^2 + 2\\cdot ${g}\\cdot ${fxp(p.h1 - a.yFinal)} = ${fx(rhs, 2)}\\ \\checkmark`],
  });
  if (a.chega) {
    passos.push({
      titulo: 'Extra: a aterragem é segura?',
      estado: a.perigosa ? 'aviso' : 'ok',
      eqs: [`h_{\\max} - h_2 = ${fx(a.hMax, 2)} - ${fx(p.h2, 2)} = ${fx(a.quedaVertical, 2)}\\ \\text{m} \\;${a.perigosa ? '>' : '\\le'}\\; ${fx(LIMITE_QUEDA_SEGURA, 1)}\\ \\text{m} \\;\\Rightarrow\\; \\text{${a.perigosa ? 'aterragem perigosa' : 'aterragem segura'}}`],
    });
  }
  ui.mostrarPassos(el.passos, passos);
}

// ---------------------------------------------------------------------
// Validação: a tabela é calculada pelas próprias funções de física
// ---------------------------------------------------------------------
function montarValidacao() {
  el.tabela.innerHTML = '';
  EXEMPLOS.forEach((ex, i) => {
    const p = ex.valores;
    const a = analisarSalto(p);
    const tag = a.chega ? (a.perigosa ? ['aviso', 'Chega (perigosa)'] : ['ok', 'Chega']) : ['erro', a.tipo === 'parede' ? 'Cai (parede)' : 'Cai (vão)'];
    const linhas = a.chega
      ? [`t = ${ui.fmt(a.tVoo, 2)} s`, `x = ${ui.fmt(a.xFinal, 2)} m`, `v = ${ui.fmt(a.vImpacto, 2)} m/s`]
      : [`y(t_d) = ${ui.fmt(a.yBorda, 2)} m`, `faltou ${ui.fmt(a.faltaAltura, 2)} m`];
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="case-name">${i + 1}. ${ui.escapar(ex.nome)}</span>${i === 0 ? '<span class="tag is-info">valores por defeito</span>' : ''}</td>
      <td class="mono" data-label="Entradas">v₀ = ${ui.fmt(p.v0, 1)} m/s<br>θ = ${p.angulo}°<br>h₁ = ${ui.fmt(p.h1, 1)} m<br>h₂ = ${ui.fmt(p.h2, 1)} m<br>d = ${ui.fmt(p.d, 1)} m</td>
      <td class="mono" data-label="Resultado"><span class="tag is-${tag[0]}">${tag[1]}</span><br>${linhas.join('<br>')}</td>
      <td data-label="Porque é coerente">${ui.escapar(ex.porque)}</td>
      <td><button class="btn btn-sm" type="button">Carregar</button></td>`;
    tr.querySelector('button').addEventListener('click', () => carregarExemplo(p));
    el.tabela.appendChild(tr);
  });
}

function carregarExemplo(p) {
  if (estado.desafio.ativo) sairDesafio();
  estado.pararAnim?.();
  estado.fase = 'parado';
  controlos.setMuitos(p);
  document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
  setTimeout(simular, ui.prefereMenosMovimento() ? 0 : 350);
}

// ---------------------------------------------------------------------
// Modo desafio
// ---------------------------------------------------------------------
const RECORDE = 'fm-parkour-recorde';
const aleat = (a, b) => a + Math.random() * (b - a);
const arred = (x, passo) => Math.round(x / passo) * passo;

function comecarDesafio() {
  const d = estado.desafio;
  Object.assign(d, { ativo: true, pontos: 0, seguidos: 0, vidas: 3, nivel: 1, aEspera: false, fimDeJogo: false });
  controlos.bloquear(['h1', 'h2', 'd'], true);
  el.desafio.textContent = 'Recomeçar desafio';
  novoNivel();
  document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
}

function novoNivel() {
  const d = estado.desafio;
  const h1 = arred(aleat(10, 35), 0.5);
  const h2 = Math.min(40, Math.max(5, arred(h1 + aleat(-8, 2), 0.5)));
  const dist = arred(aleat(2, Math.min(7.5, 3 + d.nivel * 0.6)), 0.1);
  estado.pararAnim?.();
  estado.fase = 'parado';
  estado.analise = null;
  estado.particulas = [];
  estado.queda = null;
  controlos.setMuitos({ h1, h2, d: dist });
  d.aEspera = false;
  el.simular.disabled = false;
  ui.mostrarResultado(el.resultado, 'info', `Nível ${d.nivel}`, `Prédios novos: h₁ = ${ui.fmt(h1, 1)} m, h₂ = ${ui.fmt(h2, 1)} m, d = ${ui.fmt(dist, 1)} m. Escolhe v₀ e θ e carrega em <strong>Simular</strong>.`);
  el.stats.innerHTML = '';
  atualizarHud();
}

function aposJogadaDesafio() {
  const d = estado.desafio;
  if (!d.ativo || d.aEspera) return;
  const a = estado.analise;
  d.aEspera = true;
  if (a.chega) {
    const base = a.perigosa ? 100 : 150;
    const mult = 1 + 0.5 * d.seguidos;
    const ganhos = Math.round(base * mult);
    d.pontos += ganhos;
    d.seguidos += 1;
    d.nivel += 1;
    if (d.pontos > ui.recordes.ler(RECORDE)) ui.recordes.gravar(RECORDE, d.pontos);
    el.resultado.querySelector('.result-text p')?.insertAdjacentHTML('beforeend', ` <strong>+${ganhos} pontos</strong>${mult > 1 ? ` (×${ui.fmt(mult, 1)} por ${d.seguidos - 1} seguidos)` : ''}.`);
    atualizarHud();
    setTimeout(() => { if (d.ativo) novoNivel(); }, 1800);
  } else {
    d.vidas -= 1;
    d.seguidos = 0;
    atualizarHud();
    if (d.vidas <= 0) {
      d.fimDeJogo = true;
      el.simular.disabled = true;
      ui.mostrarResultado(el.resultado, 'erro', 'Fim do jogo!', `Fizeste <strong>${d.pontos} pontos</strong> e chegaste ao nível ${d.nivel}. Recorde: ${ui.recordes.ler(RECORDE)} pontos. Carrega em «Recomeçar desafio» para jogar outra vez.`);
    } else {
      setTimeout(() => { d.aEspera = false; }, 300);
      el.resultado.querySelector('.result-text p')?.insertAdjacentHTML('beforeend', ' Tenta outra vez com os mesmos prédios.');
    }
  }
}

function sairDesafio() {
  const d = estado.desafio;
  d.ativo = false;
  d.aEspera = false;
  d.fimDeJogo = false;
  controlos.bloquear(['h1', 'h2', 'd'], false);
  el.desafio.textContent = 'Começar desafio';
  el.simular.disabled = false;
  atualizarHud();
}

function atualizarHud() {
  const d = estado.desafio;
  const coracoes = '♥'.repeat(Math.max(d.vidas, 0)) + '♡'.repeat(3 - Math.max(d.vidas, 0));
  el.hud.hidden = !d.ativo;
  if (d.ativo) {
    el.hud.innerHTML = `<span class="hud-title">Desafio</span>
      <span class="hud-item">Nível <b>${d.nivel}</b></span>
      <span class="hud-item">Pontos <b>${d.pontos}</b></span>
      <span class="hud-item">Seguidos <b>${d.seguidos}</b></span>
      <span class="hud-item">Vidas <b aria-label="${d.vidas} vidas" style="color: var(--erro)">${coracoes}</b></span>
      <button class="btn btn-sm btn-ghost" type="button" id="btn-sair">Sair</button>`;
    el.hud.querySelector('#btn-sair').addEventListener('click', () => { sairDesafio(); repor(); });
  }
  ui.mostrarStats(el.placar, [
    { valor: String(d.pontos), legenda: 'Pontos', estado: 'accent' },
    { valor: String(d.nivel), legenda: 'Nível' },
    { valor: String(d.seguidos), legenda: 'Acertos seguidos' },
    { valor: String(ui.recordes.ler(RECORDE)), legenda: 'Recorde (neste dispositivo)' },
  ]);
}

// ---------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------
el.simular.addEventListener('click', simular);
el.repor.addEventListener('click', repor);
el.desafio.addEventListener('click', comecarDesafio);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input[type=number]')) simular();
});

let fluxoDesenhado = false;
const separadores = ui.iniciarSeparadores(document.querySelector('.tabs-wrap'), (tab) => {
  if (tab === 'fluxo' && !fluxoDesenhado) {
    fluxoDesenhado = true;
    ui.desenharFluxograma(document.getElementById('fluxograma'), FLUXOGRAMA);
  }
});
void separadores;

const FLUXOGRAMA = {
  nos: [
    { id: 'A', tipo: 'inicio', texto: 'Início', linha: 0 },
    { id: 'B', tipo: 'io', texto: 'Ler v₀, θ, h₁, h₂, d', linha: 1 },
    { id: 'C', tipo: 'proc', texto: 'vx = v₀·cos θ\nvy₀ = v₀·sin θ', linha: 2 },
    { id: 'D', tipo: 'proc', texto: 'td = d / vx\nyd = h₁ + vy₀·td − ½·g·td²', linha: 3 },
    { id: 'E', tipo: 'dec', texto: 'yd ≥ h₂ ?', linha: 4 },
    { id: 'F', tipo: 'proc', texto: 't = (vy₀ + √(vy₀² + 2g(h₁ − h₂))) / g\nx = vx·t\nv = √(vx² + vy²)', linha: 5, col: -1 },
    { id: 'G', tipo: 'io', texto: 'Mostrar «Caiu!»\nfaltou h₂ − yd', linha: 5, col: 1, estilo: 'erro' },
    { id: 'H', tipo: 'io', texto: 'Mostrar «Chegou!»\nt, x, v', linha: 6, col: -1, estilo: 'ok' },
    { id: 'I', tipo: 'fim', texto: 'Fim', linha: 7 },
  ],
  arestas: [
    { de: 'A', para: 'B' }, { de: 'B', para: 'C' }, { de: 'C', para: 'D' }, { de: 'D', para: 'E' },
    { de: 'E', para: 'F', rotulo: 'Sim' }, { de: 'E', para: 'G', rotulo: 'Não' },
    { de: 'F', para: 'H' }, { de: 'H', para: 'I' }, { de: 'G', para: 'I' },
  ],
};

ui.realcarPseudo(document.getElementById('pseudo'));
ui.renderTexIn(document);
montarValidacao();
atualizarHud();
mostrarContas(estado.p, analisarSalto(estado.p));
ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'Carrega em <strong>Simular</strong> para ver o salto.');
desenhar();
document.fonts?.ready.then(desenhar);
