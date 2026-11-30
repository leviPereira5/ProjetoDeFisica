// =====================================================================
// Tópico 3: Colisão (animação + interface)
// A física (incluindo o game loop) vem de js/physics/colisao.js.
// =====================================================================
import {
  analisarColisao, estadoInicial, passoJogo, validarEntradas, paraSI, msParaKmh,
  COMPRIMENTO, DT, MU, G, EXEMPLOS, LIMIAR_PARADO,
} from '../physics/colisao.js';
import * as ui from '../common/ui.js';

const $ = (s) => document.querySelector(s);
const DEF = EXEMPLOS[0].valores;
const LARGURA_CARRO = 1.9; // m

const el = {
  canvas: $('#canvas'), resultado: $('#resultado'), stats: $('#stats'), msg: $('#msg'),
  passos: $('#passos'), hud: $('#hud'), simular: $('#btn-simular'), repor: $('#btn-repor'),
  travar: $('#travar'), tabela: $('#tabela-validacao'), desafio: $('#btn-desafio'),
  placar: $('#placar'), form: $('#form-previsao'), estimativa: $('#estimativa'),
  msgDesafio: $('#msg-desafio'), chips: [...document.querySelectorAll('.chip[data-e]')],
};

const estado = {
  p: null, // parâmetros em SI
  analise: null,
  s: null, // estado do game loop
  correndo: false,
  acumulador: 0,
  rapidez: 1, // aceleração do tempo quando o choque demora muito
  tFim: 0,
  cam: { cx: 0, escala: 10 },
  particulas: [],
  shake: 0,
  flash: null,
  desafio: { ativo: false, pontos: 0, rondas: 0, acertos: 0, previsao: null, aEspera: false },
};

// ---------------------------------------------------------------------
// Controlos
// ---------------------------------------------------------------------
const controlos = ui.criarControlos($('#controlos'), [
  { id: 'm1', nome: 'Carro 1 (azul): massa', simbolo: 'm_1', unidade: 'kg', min: 500, max: 3000, step: 50, valor: DEF.m1 },
  { id: 'v1', nome: 'Carro 1 (azul): velocidade', simbolo: 'v_1', unidade: 'km/h', min: -120, max: 120, step: 1, valor: DEF.v1 },
  { id: 'm2', nome: 'Carro 2 (rosa): massa', simbolo: 'm_2', unidade: 'kg', min: 500, max: 3000, step: 50, valor: DEF.m2 },
  { id: 'v2', nome: 'Carro 2 (rosa): velocidade', simbolo: 'v_2', unidade: 'km/h', min: -120, max: 120, step: 1, valor: DEF.v2 },
  { id: 'd', nome: 'Distância entre os carros', simbolo: 'd', unidade: 'm', min: 5, max: 100, step: 1, valor: DEF.d },
  { id: 'e', nome: 'Coeficiente de restituição', simbolo: 'e', unidade: '', min: 0, max: 1, step: 0.05, valor: DEF.e },
], aoMudar);

function aoMudar() {
  if (estado.correndo) return;
  el.msg.textContent = '';
  prepararPreVisualizacao();
  if (el.resultado.textContent && !estado.desafio.ativo) {
    ui.mostrarResultado(el.resultado, 'info', 'Valores alterados', 'Carrega em <strong>Simular</strong> para ver o novo choque.');
    el.stats.innerHTML = '';
  }
  desenhar();
}

el.chips.forEach((c) => c.addEventListener('click', () => controlos.set('e', Number(c.dataset.e))));

function parametrosSI() {
  return { ...paraSI(controlos.valores()), travar: el.travar.checked, mu: MU };
}

// ---------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------
const tela = ui.prepararCanvas(el.canvas, () => { if (!estado.correndo) prepararPreVisualizacao(); desenhar(); });
const cores = {
  c1: ui.corCSS('--c-carro-1'), c2: ui.corCSS('--accent'), texto: '#e8ecf8', muted: '#a6afca',
  dim: '#7f89a8', ok: ui.corCSS('--ok'), aviso: ui.corCSS('--aviso'),
};

function prepararPreVisualizacao() {
  const p = parametrosSI();
  estado.s = estadoInicial(p);
  estado.cam = alvoCamera(estado.s);
}

function alvoCamera(s) {
  const { w } = tela;
  const esq = s.x1 - COMPRIMENTO / 2 - 7;
  const dir = s.x2 + COMPRIMENTO / 2 + 7;
  const escala = Math.min(w / 30, Math.max(w / 140, w / (dir - esq)));
  return { cx: (esq + dir) / 2, escala };
}

function desenhar() {
  const { ctx, w, h } = tela;
  if (!w || !estado.s) return;
  const s = estado.s;
  const cam = estado.cam;
  const pequeno = w < 560;
  const estradaY = h * (pequeno ? 0.6 : 0.58);
  const X = (x) => w / 2 + (x - cam.cx) * cam.escala;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  if (estado.shake > 0 && !ui.prefereMenosMovimento()) {
    const a = estado.shake * 18;
    ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
  }

  // Estrada (3 faixas; os carros vão na do meio)
  const faixa = Math.min(3.5 * cam.escala, h * 0.13);
  const topoEstrada = estradaY - faixa * 1.5;
  const fundoEstrada = estradaY + faixa * 1.5;
  ctx.fillStyle = '#0d1328';
  ctx.fillRect(-20, topoEstrada - 18, w + 40, fundoEstrada - topoEstrada + 36);
  const g = ctx.createLinearGradient(0, topoEstrada, 0, fundoEstrada);
  g.addColorStop(0, '#1a2140');
  g.addColorStop(0.5, '#1e2647');
  g.addColorStop(1, '#1a2140');
  ctx.fillStyle = g;
  ctx.fillRect(-20, topoEstrada, w + 40, fundoEstrada - topoEstrada);
  ctx.strokeStyle = 'rgba(232,236,248,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-20, topoEstrada); ctx.lineTo(w + 20, topoEstrada);
  ctx.moveTo(-20, fundoEstrada); ctx.lineTo(w + 20, fundoEstrada);
  ctx.stroke();
  // tracejado (preso ao mundo: dá a sensação de movimento quando a câmara se mexe)
  ctx.strokeStyle = 'rgba(232,236,248,0.28)';
  ctx.lineWidth = 2;
  const xIni = cam.cx - w / 2 / cam.escala - 6;
  const xFim = cam.cx + w / 2 / cam.escala + 6;
  for (const yy of [estradaY - faixa / 2, estradaY + faixa / 2]) {
    for (let x = Math.floor(xIni / 6) * 6; x < xFim; x += 6) {
      ctx.beginPath();
      ctx.moveTo(X(x), yy);
      ctx.lineTo(X(x + 3), yy);
      ctx.stroke();
    }
  }

  // Régua (metros a partir da frente do carro 1 no início)
  const passo = ui.passoRegua(1 / cam.escala, pequeno ? 60 : 80);
  const origem = COMPRIMENTO / 2;
  ctx.fillStyle = cores.dim;
  ctx.strokeStyle = 'rgba(166,175,202,0.35)';
  ctx.font = '500 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let m = Math.floor((xIni - origem) / passo) * passo; m + origem < xFim; m += passo) {
    const Xm = X(m + origem);
    ctx.beginPath();
    ctx.moveTo(Xm, fundoEstrada + 18);
    ctx.lineTo(Xm, fundoEstrada + 26);
    ctx.stroke();
    ctx.fillText(`${ui.fmt(m, 0)} m`, Xm, fundoEstrada + 30);
  }

  // Marca do ponto de choque
  if (s.choque) {
    const Xc = X(s.choque.xContacto);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,77,109,0.5)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(Xc, topoEstrada - 14);
    ctx.lineTo(Xc, fundoEstrada + 14);
    ctx.stroke();
    ctx.restore();
  }

  // Carros
  const comp = COMPRIMENTO * cam.escala;
  const larg = Math.min(LARGURA_CARRO * cam.escala, faixa * 0.72);
  const v1Ini = estado.p ? estado.p.v1 : 1;
  const v2Ini = estado.p ? estado.p.v2 : -1;
  carro(ctx, X(s.x1), estradaY, comp, larg, cores.c1, v1Ini >= 0 || Math.abs(v1Ini) < 1e-9, '1');
  carro(ctx, X(s.x2), estradaY, comp, larg, cores.c2, !(v2Ini <= 0), '2');

  // Setas de velocidade
  const kv = Math.max(2, Math.min(5, cam.escala * 0.45));
  const setaVel = (x, v, cor) => {
    const Y = estradaY - faixa * 1.5 - 34;
    if (Math.abs(v) < LIMIAR_PARADO) {
      ui.etiqueta(ctx, 'parado', X(x), Y, { cor, tamanho: 11 });
      return;
    }
    ui.seta(ctx, X(x), Y, X(x) + v * kv, Y, cor, 3);
    ui.etiqueta(ctx, `${v > 0 ? '+' : '−'}${ui.fmt(Math.abs(v), 1)} m/s`, X(x) + v * kv / 2, Y - 18, { cor, tamanho: 11 });
  };
  setaVel(s.x1, s.v1, cores.c1);
  setaVel(s.x2, s.v2, cores.c2);

  // Efeitos do choque
  desenharParticulas(ctx, X, estradaY);
  if (estado.flash) {
    const f = estado.flash;
    ctx.save();
    ctx.globalAlpha = Math.max(0, f.vida);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(X(f.x), estradaY, (1 - f.vida) * 90 + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // HUD: velocímetros e tempo
  const r = pequeno ? 30 : 44;
  velocimetro(ctx, r + 18, r + 26, r, msParaKmh(s.v1), cores.c1, 'Carro 1');
  velocimetro(ctx, w - r - 18, r + 26, r, msParaKmh(s.v2), cores.c2, 'Carro 2');
  ui.etiqueta(ctx, `t = ${ui.fmt(s.t, 2)} s`, w / 2, 22, { tamanho: 13 });
  if (estado.correndo && estado.rapidez > 1) {
    ui.etiqueta(ctx, `tempo acelerado ×${ui.fmt(estado.rapidez, 1)}`, w / 2, 50, { tamanho: 11, cor: cores.dim });
  }
  if (s.choque) {
    ui.etiqueta(ctx, `Choque em t = ${ui.fmt(s.choque.t, 2)} s`, X(s.choque.xContacto), fundoEstrada + 56, { tamanho: 12, cor: cores.c2, borda: cores.c2 });
  }
}

function carro(ctx, X, Y, comp, larg, cor, paraDireita, rotulo) {
  ctx.save();
  ctx.translate(X, Y);
  if (!paraDireita) ctx.scale(-1, 1); // a frente aponta para onde ele começa a andar
  const c = comp / 2;
  const l = larg / 2;
  // sombra
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ui.retanguloRedondo(ctx, -c + 2, -l + 4, comp, larg, larg * 0.28);
  ctx.fill();
  // rodas
  ctx.fillStyle = '#05070f';
  for (const sx of [-c * 0.58, c * 0.55]) {
    for (const sy of [-l - larg * 0.04, l - larg * 0.14]) ctx.fillRect(sx - comp * 0.08, sy, comp * 0.16, larg * 0.18);
  }
  // carroçaria (cor + brilho branco por cima)
  ctx.fillStyle = cor;
  ui.retanguloRedondo(ctx, -c, -l, comp, larg, larg * 0.3);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -l, 0, l);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fill();
  // vidros (tejadilho)
  ctx.fillStyle = 'rgba(11,16,32,0.75)';
  ui.retanguloRedondo(ctx, -c * 0.38, -l * 0.72, comp * 0.5, larg * 0.72, larg * 0.16);
  ctx.fill();
  ctx.fillStyle = cor;
  ui.retanguloRedondo(ctx, -c * 0.22, -l * 0.5, comp * 0.3, larg * 0.5, larg * 0.1);
  ctx.fill();
  // faróis e farolins
  ctx.fillStyle = '#fff7d6';
  ctx.fillRect(c - comp * 0.035, -l * 0.8, comp * 0.03, larg * 0.22);
  ctx.fillRect(c - comp * 0.035, l * 0.8 - larg * 0.22, comp * 0.03, larg * 0.22);
  ctx.fillStyle = '#ff4d4d';
  ctx.fillRect(-c + 1, -l * 0.8, comp * 0.025, larg * 0.2);
  ctx.fillRect(-c + 1, l * 0.8 - larg * 0.2, comp * 0.025, larg * 0.2);
  ctx.restore();
  // número (sem espelhar)
  ctx.save();
  ctx.fillStyle = '#0b1020';
  ctx.font = `700 ${Math.max(10, Math.min(18, larg * 0.42))}px "Space Grotesk", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rotulo, X, Y + 1);
  ctx.restore();
}

function velocimetro(ctx, cx, cy, r, vKmh, cor, titulo) {
  const ini = Math.PI * 0.75;
  const fim = Math.PI * 2.25;
  const frac = Math.min(Math.abs(vKmh) / 120, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(11,16,32,0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(4, r * 0.12);
  ctx.strokeStyle = 'rgba(166,175,202,0.2)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, ini, fim);
  ctx.stroke();
  ctx.strokeStyle = cor;
  ctx.beginPath();
  ctx.arc(cx, cy, r, ini, ini + (fim - ini) * frac);
  ctx.stroke();
  // ponteiro
  const ang = ini + (fim - ini) * frac;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.78, cy + Math.sin(ang) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  // leitura
  const parado = Math.abs(vKmh) < 0.5;
  ctx.fillStyle = cor;
  ctx.font = `700 ${Math.round(r * 0.36)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${parado ? '' : vKmh > 0 ? '→' : '←'}${ui.fmt(Math.abs(vKmh), 0)}`, cx, cy + r * 0.52);
  ctx.fillStyle = cores.dim;
  ctx.font = `500 ${Math.max(9, Math.round(r * 0.22))}px Inter, sans-serif`;
  ctx.fillText('km/h', cx, cy + r * 0.86);
  ctx.fillStyle = cores.muted;
  ctx.font = `600 ${Math.max(10, Math.round(r * 0.26))}px Inter, sans-serif`;
  ctx.fillText(titulo, cx, cy - r - 16 > 4 ? cy - r - 16 : cy - r * 0.35);
  ctx.restore();
}

function desenharParticulas(ctx, X, Y0) {
  ctx.save();
  for (const q of estado.particulas) {
    ctx.globalAlpha = Math.max(0, q.vida);
    ctx.fillStyle = q.cor;
    ctx.beginPath();
    ctx.arc(X(q.x) + q.dx, Y0 + q.dy, q.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function faiscas(xMundo, forca) {
  const n = Math.round(24 + Math.min(forca, 40) * 1.2);
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const v = 60 + Math.random() * (120 + forca * 6);
    estado.particulas.push({
      x: xMundo, dx: 0, dy: 0, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v,
      r: 1.2 + Math.random() * 2.2, vida: 0.6 + Math.random() * 0.5,
      cor: ['#fff3c4', '#fbbf24', '#ff8a3d', '#ffffff'][i % 4],
    });
  }
}

// ---------------------------------------------------------------------
// Ciclo de animação (o game loop do "jogo")
// ---------------------------------------------------------------------
ui.animar((dt) => {
  // efeitos
  estado.shake = Math.max(0, estado.shake - dt);
  if (estado.flash) { estado.flash.vida -= dt * 2.5; if (estado.flash.vida <= 0) estado.flash = null; }
  for (const q of estado.particulas) {
    q.dx += q.vx * dt; q.dy += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94; q.vida -= dt * 1.3;
  }
  estado.particulas = estado.particulas.filter((q) => q.vida > 0);

  if (estado.correndo) {
    estado.acumulador += dt * estado.rapidez;
    while (estado.acumulador >= DT && estado.correndo) {
      estado.acumulador -= DT;
      const novo = passoJogo(estado.s, estado.p, DT);
      estado.s = novo;
      if (novo.novoChoque && !estado.jaMostrouChoque) aoChocar(novo);
      if (novo.t >= estado.tFim) terminar();
    }
    // câmara suave
    const alvo = alvoCamera(estado.s);
    const k = ui.prefereMenosMovimento() ? 1 : 1 - Math.exp(-dt * 3);
    estado.cam.cx += (alvo.cx - estado.cam.cx) * k;
    estado.cam.escala += (alvo.escala - estado.cam.escala) * k;
  }
  if (estado.correndo || estado.particulas.length || estado.shake > 0 || estado.flash) desenhar();
});

function simular() {
  const v = controlos.valores();
  const erros = validarEntradas(v);
  if (erros.length) { el.msg.textContent = erros.join(' '); return; }
  el.msg.textContent = '';
  const p = parametrosSI();
  estado.p = p;
  estado.analise = analisarColisao(p, { mu: MU });
  estado.s = estadoInicial(p);
  estado.cam = alvoCamera(estado.s);
  estado.acumulador = 0;
  estado.particulas = [];
  estado.jaMostrouChoque = false;
  const a = estado.analise;
  if (a.ha) {
    const tPar = p.travar ? Math.max(Math.abs(a.v1f), Math.abs(a.v2f)) / (MU * G) : 2.5;
    estado.tFim = a.tChoque + Math.min(Math.max(tPar, 1.5), 6) + 0.6;
    estado.rapidez = Math.max(1, a.tChoque / 4);
    ui.mostrarResultado(el.resultado, 'info', 'Os carros aproximam-se…',
      `Velocidade relativa v₁ − v₂ = ${ui.fmt(a.vRel, 1)} m/s. O choque está previsto para t = ${ui.fmt(a.tChoque, 2)} s.`);
  } else {
    estado.tFim = 5;
    estado.rapidez = 1;
    ui.mostrarResultado(el.resultado, 'aviso', 'Não há choque!',
      `v₁ − v₂ = ${ui.fmt(a.vRel, 1)} m/s ≤ 0: o carro 1 nunca alcança o carro 2, por isso a distância entre eles nunca diminui. Não se pode calcular t = d / (v₁ − v₂).`);
    mostrarStatsSemChoque(p, a);
  }
  if (a.ha) el.stats.innerHTML = '';
  mostrarContas(controlos.valores(), p, a);
  estado.correndo = true;
  el.simular.textContent = '⟲ Recomeçar';
  // O game loop animado é o conteúdo: corre sempre. Com "reduzir movimento"
  // só se tiram faíscas, clarão e tremor (ver aoChocar).
  mostrarPalco();
}

function mostrarPalco() {
  const r = el.canvas.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) {
    el.canvas.scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'center' });
  }
}

function aoChocar(s) {
  estado.jaMostrouChoque = true;
  const a = estado.analise;
  const forca = Math.abs(a.vRel);
  if (!ui.prefereMenosMovimento()) { // efeitos decorativos
    faiscas(s.choque.xContacto, forca);
    estado.shake = Math.min(0.45, 0.15 + forca / 80);
    estado.flash = { x: s.choque.xContacto, vida: 1 };
  }
  if (estado.rapidez > 1) estado.rapidez = 1; // depois do choque, tempo real
  const kmh = (v) => `${ui.fmt(msParaKmh(v), 1)} km/h`;
  const dir = (v) => (Math.abs(v) < LIMIAR_PARADO ? 'fica parado' : v > 0 ? 'vai para a direita' : 'vai para a esquerda');
  ui.mostrarResultado(el.resultado, a.percPerdida < 0.5 ? 'ok' : 'aviso', `Choque em t = ${ui.fmt(a.tChoque, 2)} s!`,
    `O carro 1 ${dir(a.v1f)} (${kmh(a.v1f)}) e o carro 2 ${dir(a.v2f)} (${kmh(a.v2f)}). O momento conservou-se e perdeu-se ${ui.fmt(a.percPerdida, 1)} % da energia cinética.`);
  mostrarStatsChoque(a);
  if (estado.desafio.ativo && estado.desafio.aEspera) avaliarPrevisao();
}

function terminar() {
  estado.correndo = false;
  el.simular.textContent = '▶ Simular';
  if (estado.desafio.ativo) el.simular.disabled = true;
}

const seta = (v) => (Math.abs(v) < LIMIAR_PARADO ? '● parado' : v > 0 ? '→ direita' : '← esquerda');

function mostrarStatsChoque(a) {
  const kJ = (j) => ui.fmt(j / 1000, 1);
  ui.mostrarStats(el.stats, [
    { valor: ui.fmt(a.v1f, 2), unidade: 'm/s', legenda: "Carro 1 depois, v₁'", extra: `${ui.fmt(msParaKmh(a.v1f), 1)} km/h · ${seta(a.v1f)}` },
    { valor: ui.fmt(a.v2f, 2), unidade: 'm/s', legenda: "Carro 2 depois, v₂'", extra: `${ui.fmt(msParaKmh(a.v2f), 1)} km/h · ${seta(a.v2f)}` },
    { valor: ui.fmt(a.pAntes, 0), unidade: 'kg·m/s', legenda: 'Momento antes' },
    { valor: ui.fmt(a.pDepois, 0), unidade: 'kg·m/s', legenda: 'Momento depois', extra: 'conserva-se ✓', estado: 'ok' },
    { valor: kJ(a.kAntes), unidade: 'kJ', legenda: 'Energia cinética antes' },
    { valor: kJ(a.kDepois), unidade: 'kJ', legenda: 'Energia cinética depois' },
    { valor: ui.fmt(a.percPerdida, 1), unidade: '%', legenda: 'Energia perdida', extra: `${kJ(a.kPerdida)} kJ em deformação, calor e som`, estado: a.percPerdida < 0.5 ? 'ok' : 'aviso' },
    { valor: ui.fmt(a.tChoque, 2), unidade: 's', legenda: 'Instante do choque', extra: `a ${ui.fmt(a.xChoque, 1)} m do ponto de partida do carro 1` },
  ]);
}

function mostrarStatsSemChoque(p, a) {
  ui.mostrarStats(el.stats, [
    { valor: ui.fmt(a.vRel, 2), unidade: 'm/s', legenda: 'v₁ − v₂ (aproximação)', estado: 'erro', extra: '≤ 0: nunca se encontram' },
    { valor: ui.fmt(a.pAntes, 0), unidade: 'kg·m/s', legenda: 'Momento total (constante)' },
    { valor: ui.fmt(a.kAntes / 1000, 1), unidade: 'kJ', legenda: 'Energia cinética (constante)' },
  ]);
}

function repor() {
  if (estado.desafio.ativo) sairDesafio();
  estado.correndo = false;
  controlos.repor();
  el.travar.checked = true;
  estado.p = null;
  estado.particulas = [];
  prepararPreVisualizacao();
  el.simular.textContent = '▶ Simular';
  ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'Carrega em <strong>Simular</strong> para pôr os carros a andar.');
  el.stats.innerHTML = '';
  mostrarContas(controlos.valores(), parametrosSI(), analisarColisao(parametrosSI()));
  desenhar();
}

// ---------------------------------------------------------------------
// Contas passo a passo
// ---------------------------------------------------------------------
function mostrarContas(v, p, a) {
  const { fx, fxp } = ui;
  const passos = [];
  passos.push({
    titulo: 'Ler os dados e converter km/h → m/s (dividir por 3,6)',
    eqs: [
      `m_1 = ${fx(p.m1, 0)}\\ \\text{kg},\\quad m_2 = ${fx(p.m2, 0)}\\ \\text{kg},\\quad d = ${fx(p.d, 0)}\\ \\text{m},\\quad e = ${fx(p.e, 2)}`,
      `v_1 = \\dfrac{${fxp(v.v1, 0)}}{3{,}6} = ${fx(p.v1, 3)}\\ \\text{m/s} \\qquad v_2 = \\dfrac{${fxp(v.v2, 0)}}{3{,}6} = ${fx(p.v2, 3)}\\ \\text{m/s}`,
    ],
  });
  if (!a.ha) {
    passos.push({
      titulo: 'Há choque?',
      estado: 'erro',
      eqs: [`v_1 - v_2 = ${fx(p.v1, 3)} - ${fxp(p.v2, 3)} = ${fx(a.vRel, 3)}\\ \\text{m/s} \\;\\le\\; 0 \\;\\Rightarrow\\; \\textbf{não há choque}`],
      texto: 'O carro de trás não é mais rápido do que o da frente (no sentido de se aproximar), por isso a distância entre eles nunca diminui. Neste caso não se calcula t = d/(v₁ − v₂), porque daria um tempo negativo ou uma divisão por zero.',
    });
    passos.push({
      titulo: 'Momento e energia (não mudam)',
      eqs: [
        `p = m_1 v_1 + m_2 v_2 = ${fx(p.m1, 0)}\\cdot ${fxp(p.v1, 3)} + ${fx(p.m2, 0)}\\cdot ${fxp(p.v2, 3)} = ${fx(a.pAntes, 1)}\\ \\text{kg}\\cdot\\text{m/s}`,
      ],
    });
    ui.mostrarPassos(el.passos, passos);
    return;
  }
  passos.push({
    titulo: 'Há choque? Quando e onde?',
    estado: 'ok',
    eqs: [
      `v_1 - v_2 = ${fx(p.v1, 3)} - ${fxp(p.v2, 3)} = ${fx(a.vRel, 3)}\\ \\text{m/s} > 0 \\;\\Rightarrow\\; \\text{aproximam-se}`,
      `t = \\dfrac{d}{v_1 - v_2} = \\dfrac{${fx(p.d, 0)}}{${fx(a.vRel, 3)}} = ${fx(a.tChoque, 3)}\\ \\text{s} \\qquad x = v_1\\,t = ${fx(p.v1, 3)}\\cdot ${fx(a.tChoque, 3)} = ${fx(a.xChoque, 2)}\\ \\text{m}`,
    ],
    texto: `No jogo, isto corresponde a cerca de ${Math.round(a.tChoque / DT)} frames (a 60 fps) até os carros se sobreporem.`,
  });
  passos.push({
    titulo: 'Momento linear antes',
    eqs: [`p = m_1 v_1 + m_2 v_2 = ${fx(p.m1, 0)}\\cdot ${fxp(p.v1, 3)} + ${fx(p.m2, 0)}\\cdot ${fxp(p.v2, 3)} = ${fx(a.pAntes, 1)}\\ \\text{kg}\\cdot\\text{m/s}`],
  });
  passos.push({
    titulo: 'Velocidades depois do choque',
    eqs: [
      "v_1' = \\dfrac{m_1 v_1 + m_2 v_2 + m_2\\,e\\,(v_2 - v_1)}{m_1 + m_2}",
      `v_1' = \\dfrac{${fx(a.pAntes, 1)} + ${fx(p.m2, 0)}\\cdot ${fx(p.e, 2)}\\cdot (${fx(p.v2, 3)} - ${fxp(p.v1, 3)})}{${fx(p.m1 + p.m2, 0)}} = ${fx(a.v1f, 3)}\\ \\text{m/s} = ${fx(msParaKmh(a.v1f), 1)}\\ \\text{km/h}`,
      `v_2' = \\dfrac{${fx(a.pAntes, 1)} + ${fx(p.m1, 0)}\\cdot ${fx(p.e, 2)}\\cdot (${fx(p.v1, 3)} - ${fxp(p.v2, 3)})}{${fx(p.m1 + p.m2, 0)}} = ${fx(a.v2f, 3)}\\ \\text{m/s} = ${fx(msParaKmh(a.v2f), 1)}\\ \\text{km/h}`,
    ],
    texto: p.e === 0 ? 'Com e = 0 a parte do e desaparece e ficam os dois com a mesma velocidade: seguem colados.'
      : p.e === 1 && p.m1 === p.m2 ? 'Massas iguais e e = 1: os carros trocam de velocidade.' : '',
  });
  passos.push({
    titulo: 'Verificação: o momento conserva-se',
    estado: 'ok',
    eqs: [`p' = m_1 v_1' + m_2 v_2' = ${fx(p.m1, 0)}\\cdot ${fxp(a.v1f, 3)} + ${fx(p.m2, 0)}\\cdot ${fxp(a.v2f, 3)} = ${fx(a.pDepois, 1)}\\ \\text{kg}\\cdot\\text{m/s} = p\\ \\checkmark`],
  });
  passos.push({
    titulo: 'Energia cinética antes e depois',
    estado: a.percPerdida < 0.5 ? 'ok' : 'aviso',
    eqs: [
      `K = \\tfrac{1}{2}m_1 v_1^2 + \\tfrac{1}{2}m_2 v_2^2 = \\tfrac{1}{2}\\cdot ${fx(p.m1, 0)}\\cdot ${fxp(p.v1, 2)}^2 + \\tfrac{1}{2}\\cdot ${fx(p.m2, 0)}\\cdot ${fxp(p.v2, 2)}^2 = ${fx(a.kAntes / 1000, 2)}\\ \\text{kJ}`,
      `K' = \\tfrac{1}{2}\\cdot ${fx(p.m1, 0)}\\cdot ${fxp(a.v1f, 2)}^2 + \\tfrac{1}{2}\\cdot ${fx(p.m2, 0)}\\cdot ${fxp(a.v2f, 2)}^2 = ${fx(a.kDepois / 1000, 2)}\\ \\text{kJ}`,
      `\\Delta K = K - K' = ${fx(a.kPerdida / 1000, 2)}\\ \\text{kJ} \\;\\;(${fx(a.percPerdida, 1)}\\,\\%\\ \\text{perdida})`,
    ],
    texto: 'Com e ≤ 1 a energia nunca pode aumentar: ΔK ≥ 0 é outra prova de que as contas estão certas.',
  });
  if (p.travar) {
    passos.push({
      titulo: 'Extra: distância de travagem depois do choque (μ = 0,7)',
      eqs: [
        `d_1 = \\dfrac{v_1'^2}{2\\mu g} = \\dfrac{${fxp(a.v1f, 2)}^2}{2\\cdot ${fx(MU, 1)}\\cdot ${fx(G, 2)}} = ${fx(a.travagem1, 2)}\\ \\text{m} \\qquad d_2 = \\dfrac{${fxp(a.v2f, 2)}^2}{2\\cdot ${fx(MU, 1)}\\cdot ${fx(G, 2)}} = ${fx(a.travagem2, 2)}\\ \\text{m}`,
      ],
    });
  }
  ui.mostrarPassos(el.passos, passos);
}

// ---------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------
function montarValidacao() {
  el.tabela.innerHTML = '';
  EXEMPLOS.forEach((ex, i) => {
    const v = ex.valores;
    const a = analisarColisao(paraSI(v));
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="case-name">${i + 1}. ${ui.escapar(ex.nome)}</span>${i === 0 ? '<span class="tag is-info">valores por defeito</span>' : ''}</td>
      <td class="mono" data-label="Entradas">m₁ = ${v.m1} kg, v₁ = ${v.v1 > 0 ? '+' : ''}${v.v1} km/h<br>m₂ = ${v.m2} kg, v₂ = ${v.v2 > 0 ? '+' : ''}${v.v2} km/h<br>d = ${v.d} m, e = ${ui.fmt(v.e, 1)}</td>
      <td class="mono" data-label="Resultado"><span class="tag is-${a.percPerdida < 0.5 ? 'ok' : 'aviso'}">choque em ${ui.fmt(a.tChoque, 2)} s</span><br>v₁' = ${ui.fmt(a.v1f, 2)} m/s<br>v₂' = ${ui.fmt(a.v2f, 2)} m/s<br>p = ${ui.fmt(a.pAntes, 0)} → ${ui.fmt(a.pDepois, 0)}<br>energia perdida ${ui.fmt(a.percPerdida, 1)} %</td>
      <td data-label="Porque é coerente">${ui.escapar(ex.porque)}</td>
      <td><button class="btn btn-sm" type="button">Carregar</button></td>`;
    tr.querySelector('button').addEventListener('click', () => {
      if (estado.desafio.ativo) sairDesafio();
      estado.correndo = false;
      controlos.setMuitos(v);
      document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
      setTimeout(simular, ui.prefereMenosMovimento() ? 0 : 350);
    });
    el.tabela.appendChild(tr);
  });
}

// ---------------------------------------------------------------------
// Modo desafio: prever o choque
// ---------------------------------------------------------------------
const aleatInt = (a, b, passo = 1) => a + Math.floor(Math.random() * ((b - a) / passo + 1)) * passo;
const TODOS = ['m1', 'v1', 'm2', 'v2', 'd', 'e'];

function gerarCenario() {
  if (Math.random() < 0.2) { // "berlinde de Newton": o azul pára
    const m = aleatInt(800, 2000, 100);
    return { m1: m, v1: aleatInt(30, 90, 5), m2: m, v2: 0, d: aleatInt(20, 50, 5), e: 1 };
  }
  const v1 = aleatInt(20, 110, 5);
  return {
    m1: aleatInt(600, 2500, 100), v1,
    m2: aleatInt(600, 2500, 100), v2: aleatInt(-110, v1 - 15, 5),
    d: aleatInt(20, 60, 5), e: [0, 0.2, 0.5, 0.8, 1][aleatInt(0, 4)],
  };
}

function novoDesafio() {
  const d = estado.desafio;
  d.ativo = true;
  d.aEspera = false;
  estado.correndo = false;
  controlos.setMuitos(gerarCenario());
  controlos.bloquear(TODOS, true);
  el.chips.forEach((c) => { c.disabled = true; });
  el.simular.disabled = true;
  el.form.hidden = false;
  el.form.reset();
  el.form.querySelector('button[type=submit]').disabled = false;
  el.msgDesafio.textContent = '';
  el.desafio.textContent = 'Outro desafio';
  estado.p = null;
  estado.particulas = [];
  prepararPreVisualizacao();
  desenhar();
  el.stats.innerHTML = '';
  ui.mostrarResultado(el.resultado, 'info', 'Desafio: faz a tua previsão', 'Vê os valores nos comandos e responde no separador <strong>Desafio</strong>, aqui em baixo.');
  atualizarHud();
}

el.form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const dir = el.form.querySelector('input[name=dir]:checked')?.value;
  const est = Number(String(el.estimativa.value).replace(',', '.'));
  if (!dir) { el.msgDesafio.textContent = 'Escolhe para onde vai o carro azul.'; return; }
  if (el.estimativa.value === '' || !Number.isFinite(est) || est < 0) { el.msgDesafio.textContent = 'Escreve uma estimativa da rapidez (um número ≥ 0, em km/h).'; return; }
  el.msgDesafio.textContent = '';
  estado.desafio.previsao = { dir, est };
  estado.desafio.aEspera = true;
  el.form.querySelector('button[type=submit]').disabled = true;
  document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
  setTimeout(simular, ui.prefereMenosMovimento() ? 0 : 300);
});

function avaliarPrevisao() {
  const d = estado.desafio;
  d.aEspera = false;
  const a = estado.analise;
  const real = a.sentido1;
  const rapidez = Math.abs(msParaKmh(a.v1f));
  const certoDir = d.previsao.dir === real;
  const erro = Math.abs(d.previsao.est - rapidez);
  const ptsDir = certoDir ? 50 : 0;
  const ptsVel = real === 'parado' && certoDir ? 50 : Math.max(0, Math.round(50 - 2.5 * erro));
  const total = ptsDir + ptsVel;
  d.pontos += total;
  d.rondas += 1;
  if (certoDir) d.acertos += 1;
  const nomeDir = { esquerda: 'foi para a esquerda', direita: 'foi para a direita', parado: 'ficou parado' };
  const previsto = { esquerda: 'esquerda', direita: 'direita', parado: 'parado' };
  const titulo = certoDir ? (ptsVel >= 40 ? 'Em cheio!' : 'Sentido certo!') : 'Falhaste o sentido';
  const tipo = certoDir ? (ptsVel >= 40 ? 'ok' : 'aviso') : 'erro';
  ui.mostrarResultado(el.resultado, tipo, `${titulo} +${total} pontos`,
    `O carro azul ${nomeDir[real]} a ${ui.fmt(rapidez, 1)} km/h (a tua previsão: ${previsto[d.previsao.dir]}, ${ui.fmt(d.previsao.est, 0)} km/h). Vê as contas no separador <strong>Contas passo a passo</strong>.`);
  atualizarHud();
}

function sairDesafio() {
  const d = estado.desafio;
  d.ativo = false;
  d.aEspera = false;
  controlos.bloquear(TODOS, false);
  el.chips.forEach((c) => { c.disabled = false; });
  el.simular.disabled = false;
  el.form.hidden = true;
  el.desafio.textContent = 'Novo desafio';
  atualizarHud();
}

function atualizarHud() {
  const d = estado.desafio;
  el.hud.hidden = !d.ativo;
  if (d.ativo) {
    el.hud.innerHTML = `<span class="hud-title">Desafio</span>
      <span class="hud-item">Rondas <b>${d.rondas}</b></span>
      <span class="hud-item">Pontos <b>${d.pontos}</b></span>
      <span class="hud-item">Sentidos certos <b>${d.acertos}/${d.rondas}</b></span>
      <button class="btn btn-sm btn-ghost" type="button" id="btn-sair">Sair</button>`;
    el.hud.querySelector('#btn-sair').addEventListener('click', () => { sairDesafio(); repor(); });
  }
  const recorde = Math.max(ui.recordes.ler('fm-colisao-recorde'), d.pontos);
  ui.recordes.gravar('fm-colisao-recorde', recorde);
  ui.mostrarStats(el.placar, [
    { valor: String(d.pontos), legenda: 'Pontos', estado: 'accent' },
    { valor: String(d.rondas), legenda: 'Rondas jogadas' },
    { valor: `${d.acertos}/${d.rondas}`, legenda: 'Sentidos certos' },
    { valor: String(recorde), legenda: 'Recorde (neste dispositivo)' },
  ]);
}

// ---------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------
el.simular.addEventListener('click', simular);
el.repor.addEventListener('click', repor);
el.desafio.addEventListener('click', novoDesafio);
el.travar.addEventListener('change', aoMudar);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('#controlos input[type=number]')) simular();
});

const FLUXOGRAMA = {
  nos: [
    { id: 'A', tipo: 'inicio', texto: 'Início', linha: 0 },
    { id: 'B', tipo: 'io', texto: 'Ler m₁, v₁, m₂, v₂, d, e', linha: 1 },
    { id: 'C', tipo: 'proc', texto: 'v₁ = v₁ / 3,6  ;  v₂ = v₂ / 3,6\nx₁ = 0 ; x₂ = d + L ; Δt = 1/60 s', linha: 2 },
    { id: 'D', tipo: 'proc', texto: 'x₁ = x₁ + v₁·Δt\nx₂ = x₂ + v₂·Δt  ;  t = t + Δt', linha: 3 },
    { id: 'E', tipo: 'dec', texto: 'x₂ − x₁ < L ?\n(sobrepõem-se)', linha: 4 },
    { id: 'F', tipo: 'proc', texto: "p = m₁v₁ + m₂v₂\nv₁' = (p + m₂·e·(v₂ − v₁)) / (m₁ + m₂)\nv₂' = (p + m₁·e·(v₁ − v₂)) / (m₁ + m₂)", linha: 5, col: 1 },
    { id: 'G', tipo: 'io', texto: "Mostrar v₁', v₂',\nmomento e energia", linha: 6, col: 1, estilo: 'ok' },
    { id: 'H', tipo: 'dec', texto: 't < t_fim ?', linha: 7 },
    { id: 'I', tipo: 'fim', texto: 'Fim', linha: 8 },
  ],
  arestas: [
    { de: 'A', para: 'B' }, { de: 'B', para: 'C' }, { de: 'C', para: 'D' }, { de: 'D', para: 'E' },
    { de: 'E', para: 'F', rotulo: 'Sim' }, { de: 'E', para: 'H', rotulo: 'Não' },
    { de: 'F', para: 'G' }, { de: 'G', para: 'H' },
    { de: 'H', para: 'D', rotulo: 'Sim', volta: 'esquerda' }, { de: 'H', para: 'I', rotulo: 'Não' },
  ],
};

let fluxoDesenhado = false;
ui.iniciarSeparadores(document.querySelector('.tabs-wrap'), (tab) => {
  if (tab === 'fluxo' && !fluxoDesenhado) {
    fluxoDesenhado = true;
    ui.desenharFluxograma(document.getElementById('fluxograma'), FLUXOGRAMA);
  }
});

ui.realcarPseudo(document.getElementById('pseudo'));
ui.renderTexIn(document);
montarValidacao();
atualizarHud();
prepararPreVisualizacao();
mostrarContas(controlos.valores(), parametrosSI(), analisarColisao(parametrosSI()));
ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'Carrega em <strong>Simular</strong> para pôr os carros a andar.');
desenhar();
document.fonts?.ready.then(desenhar);
