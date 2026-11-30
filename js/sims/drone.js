// =====================================================================
// Tópico 2: Drone (animação + interface)
// A física vem de js/physics/drone.js; aqui só se desenha e se liga à UI.
// =====================================================================
import {
  G, B, DT, OMEGA_MAX, passoEuler, estadoMovimento, classificarImpacto, analisarDrone,
  omegaDePotencia, potenciaPairar, tracaoTotal, inclinacao, validarEntradas, radParaRpm,
  LIMITE_ATERRAGEM, EXEMPLOS,
} from '../physics/drone.js';
import * as ui from '../common/ui.js';

const $ = (s) => document.querySelector(s);
const DEF = EXEMPLOS[0].valores;
const Y0 = 5; // altura inicial (m)
const TETO = 20; // m
const JANELA_GRAFICO = 10; // s

const el = {
  canvas: $('#canvas'), resultado: $('#resultado'), stats: $('#stats'), msg: $('#msg'),
  passos: $('#passos'), hud: $('#hud'), simular: $('#btn-simular'), repor: $('#btn-repor'),
  pairar: $('#btn-pairar'), ventoOn: $('#vento-on'), tabela: $('#tabela-validacao'),
  desafio: $('#btn-desafio'), placar: $('#placar'),
};

const estado = {
  correndo: false,
  caiu: false,
  e: { t: 0, y: Y0, v: 0, a: 0, F: 0, noChao: false, impacto: null },
  historico: [], // { t, y }
  acumulador: 0,
  anguloHelice: 0,
  estrias: [], // linhas de vento (decorativas)
  particulas: [],
  chaveMsg: '',
  msgFixaAte: 0,
  frame: 0,
  desafio: { ativo: false, tempo: 0, naZona: 0, alvo: null, rajada: null, terminado: false },
  placar: { tentativas: 0, vitorias: 0 },
};

// ---------------------------------------------------------------------
// Controlos
// ---------------------------------------------------------------------
const controlos = ui.criarControlos($('#controlos'), [
  { id: 'm', nome: 'Massa do drone', simbolo: 'm', unidade: 'kg', min: 0.3, max: 5, step: 0.1, valor: DEF.m },
  { id: 'potencia', nome: 'Rotação dos motores', simbolo: '\\omega/\\omega_{\\max}', unidade: '%', min: 0, max: 100, step: 0.01, valor: DEF.potencia, casas: 2 },
], aoMudar);
const controlosVento = ui.criarControlos($('#controlos-vento'), [
  { id: 'vento', nome: 'Força do vento', simbolo: 'F_v', unidade: 'N', min: 0, max: 10, step: 0.5, valor: 4 },
], aoMudar);
controlosVento.bloquear(['vento'], true);

function parametros() {
  const { m, potencia } = controlos.valores();
  const ventoManual = el.ventoOn.checked ? controlosVento.get('vento') : 0;
  const vento = estado.desafio.ativo && estado.desafio.rajada ? estado.desafio.rajada.forca : ventoManual;
  return { m, potencia, vento, omega: omegaDePotencia(potencia), teto: TETO };
}

function aoMudar() {
  el.msg.textContent = '';
  if (!estado.correndo) desenhar();
}

el.ventoOn.addEventListener('change', () => {
  controlosVento.bloquear(['vento'], !el.ventoOn.checked);
  aoMudar();
});
el.pairar.addEventListener('click', () => {
  const p = parametros();
  controlos.set('potencia', potenciaPairar(p.m, p.vento));
});

// ---------------------------------------------------------------------
// Canvas e desenho
// ---------------------------------------------------------------------
const tela = ui.prepararCanvas(el.canvas, () => desenhar());
const cores = {
  accent: ui.corCSS('--accent'), texto: '#e8ecf8', muted: '#a6afca', dim: '#7f89a8',
  peso: '#ff7b7b', vento: '#c4b5fd', ok: ui.corCSS('--ok'), aviso: ui.corCSS('--aviso'),
};

function layout() {
  const { w, h } = tela;
  const larga = w >= 620;
  const cena = larga ? { x: 0, y: 0, w: w * 0.6, h } : { x: 0, y: 0, w, h: h * 0.7 };
  const graf = larga
    ? { x: w * 0.6 + 8, y: 18, w: w * 0.4 - 26, h: Math.min(h * 0.58, 260) }
    : { x: 12, y: h * 0.7 + 6, w: w - 24, h: h * 0.3 - 16 };
  const chao = cena.y + cena.h - 34;
  const topo = cena.y + (larga ? 92 : 64); // margem para as setas quando o drone está no teto
  const Y = (y) => chao - (y / TETO) * (chao - topo);
  return { larga, cena, graf, chao, topo, Y, escalaDrone: Math.max(0.6, Math.min(1.15, cena.w / 520)) };
}

function desenhar() {
  const { ctx, w, h } = tela;
  if (!w) return;
  const L = layout();
  const p = parametros();
  const e = estado.e;
  ctx.clearRect(0, 0, w, h);

  desenharCena(ctx, L, p);

  // drone
  const s = L.escalaDrone;
  const cx = L.cena.x + L.cena.w * 0.56;
  const cy = L.Y(e.y) - 26 * s;
  const phi = estado.caiu ? 0.5 : inclinacao(p.m, p.vento);
  desenharDrone(ctx, cx, cy, s, phi, p.potencia);
  if (!estado.caiu) desenharForcas(ctx, cx, cy, p, phi, e);
  desenharParticulas(ctx);

  // texto ω
  ui.etiqueta(ctx, `ω = ${ui.fmt(radParaRpm(p.omega), 0)} rpm (${ui.fmt(p.potencia, 1)} %)`, L.cena.x + 56, 22, { alinhar: 'left', tamanho: 12, cor: cores.accent });
  if (p.vento > 0) {
    ui.etiqueta(ctx, estado.desafio.ativo ? `Rajada! ${ui.fmt(p.vento, 1)} N →` : `Vento ${ui.fmt(p.vento, 1)} N →`, L.cena.x + 56, 50, { alinhar: 'left', tamanho: 12, cor: cores.vento });
  }
  desenharGrafico(ctx, L);
}

function desenharCena(ctx, L, p) {
  const { cena } = L;
  // linhas de altura (régua)
  ctx.save();
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let y = 0; y <= TETO; y += 2) {
    const Y = L.Y(y);
    ctx.strokeStyle = y % 10 === 0 ? 'rgba(166,175,202,0.16)' : 'rgba(166,175,202,0.06)';
    ctx.beginPath();
    ctx.moveTo(cena.x + 44, Y);
    ctx.lineTo(cena.x + cena.w - 8, Y);
    ctx.stroke();
  }
  ctx.restore();

  // zona alvo (desafio)
  const d = estado.desafio;
  if (d.ativo && d.alvo) {
    const y1 = L.Y(d.alvo.max);
    const y2 = L.Y(d.alvo.min);
    const dentro = estado.e.y >= d.alvo.min && estado.e.y <= d.alvo.max;
    ctx.save();
    ctx.fillStyle = dentro ? 'rgba(74,222,128,0.14)' : 'rgba(61,214,255,0.10)';
    ctx.fillRect(cena.x + 44, y1, cena.w - 52, y2 - y1);
    ctx.strokeStyle = dentro ? cores.ok : cores.accent;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(cena.x + 44, y1); ctx.lineTo(cena.x + cena.w - 8, y1);
    ctx.moveTo(cena.x + 44, y2); ctx.lineTo(cena.x + cena.w - 8, y2);
    ctx.stroke();
    ctx.restore();
    ui.etiqueta(ctx, 'ZONA ALVO', cena.x + cena.w - 14, (y1 + y2) / 2, { alinhar: 'right', tamanho: 11, cor: dentro ? cores.ok : cores.accent });
  }

  // teto
  ctx.save();
  ctx.strokeStyle = 'rgba(255,123,123,0.35)';
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.moveTo(cena.x + 44, L.Y(TETO));
  ctx.lineTo(cena.x + cena.w - 8, L.Y(TETO));
  ctx.stroke();
  ctx.restore();

  // vento (estrias decorativas)
  if (p.vento > 0 && !ui.prefereMenosMovimento()) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    const n = Math.round(6 + p.vento * 1.6);
    for (const q of estado.estrias.slice(0, n)) {
      const x = cena.x + 44 + q.x * (cena.w - 52);
      const y = L.topo + q.y * (L.chao - L.topo);
      const comp = 26 + p.vento * 5;
      const gr = ctx.createLinearGradient(x, 0, x + comp, 0);
      gr.addColorStop(0, 'rgba(196,181,253,0)');
      gr.addColorStop(1, `rgba(196,181,253,${0.12 + 0.25 * q.a})`);
      ctx.strokeStyle = gr;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + comp, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // chão e heliporto
  const { chao } = L;
  const g = ctx.createLinearGradient(0, chao, 0, cena.y + cena.h);
  g.addColorStop(0, '#16203c');
  g.addColorStop(1, '#0c1226');
  ctx.fillStyle = g;
  ctx.fillRect(cena.x, chao, cena.w, cena.y + cena.h - chao);
  ctx.strokeStyle = 'rgba(166,175,202,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cena.x, chao);
  ctx.lineTo(cena.x + cena.w, chao);
  ctx.stroke();
  const hx = cena.x + cena.w * 0.56;
  ctx.save();
  ctx.fillStyle = 'rgba(61,214,255,0.12)';
  ctx.beginPath();
  ctx.ellipse(hx, chao + 6, 64 * L.escalaDrone, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = cores.dim;
  ctx.font = '700 12px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('H', hx, chao + 22);
  ctx.restore();
  // números da régua (por cima do chão)
  ctx.save();
  ctx.font = '500 11px Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = cores.muted;
  for (let y = 0; y <= TETO; y += 4) ctx.fillText(`${y} m`, cena.x + 38, Math.min(L.Y(y), chao - 7));
  ctx.restore();
}

function desenharDrone(ctx, cx, cy, s, phi, potencia) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-phi); // inclina-se contra o vento
  ctx.scale(s, s);
  // pernas
  ctx.strokeStyle = '#7f89a8';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, 6); ctx.lineTo(-28, 26); ctx.moveTo(-36, 26); ctx.lineTo(-20, 26);
  ctx.moveTo(18, 6); ctx.lineTo(28, 26); ctx.moveTo(36, 26); ctx.lineTo(20, 26);
  ctx.stroke();
  // braços
  ctx.strokeStyle = '#cfd6ec';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-64, -4); ctx.lineTo(64, -4);
  ctx.stroke();
  // motores e hélices
  for (const mx of [-64, 64]) {
    ctx.fillStyle = '#2b3558';
    ui.retanguloRedondo(ctx, mx - 7, -14, 14, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#cfd6ec';
    ctx.fillRect(mx - 1.5, -19, 3, 6);
    const larg = 34;
    const rodar = potencia > 0.5;
    if (rodar) { // disco de movimento
      ctx.fillStyle = `rgba(61,214,255,${0.08 + 0.22 * (potencia / 100)})`;
      ctx.beginPath();
      ctx.ellipse(mx, -19, larg, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const c = Math.cos(estado.anguloHelice + (mx > 0 ? 1.3 : 0));
    ctx.strokeStyle = '#e8ecf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mx - larg * c, -19);
    ctx.lineTo(mx + larg * c, -19);
    ctx.stroke();
  }
  // corpo
  const g = ctx.createLinearGradient(0, -16, 0, 10);
  g.addColorStop(0, '#3a4670');
  g.addColorStop(1, '#1d2547');
  ctx.fillStyle = g;
  ui.retanguloRedondo(ctx, -30, -14, 60, 22, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(61,214,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // câmara + LED
  ctx.fillStyle = '#0b1020';
  ctx.beginPath();
  ctx.arc(22, 6, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = cores.accent;
  ctx.shadowBlur = 12;
  ctx.fillStyle = estado.caiu ? cores.peso : cores.accent;
  ctx.beginPath();
  ctx.arc(-14, -3, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function desenharForcas(ctx, cx, cy, p, phi, e) {
  const P = p.m * G;
  const Ttot = tracaoTotal(p.omega);
  // escala única para todas as setas (à escala entre si), limitada ao espaço disponível
  const s = layout().escalaDrone;
  const kF = s * Math.min(95 / P, 175 / Math.max(Ttot, P, p.vento, 1e-6));
  const fx = (n) => `${ui.fmt(n, 1)} N`;
  // peso (para baixo)
  ui.seta(ctx, cx, cy + 4, cx, cy + 4 + P * kF, cores.peso, 4, `P = ${fx(P)}`);
  // tração total (ao longo do eixo do drone)
  if (Ttot * kF > 3) {
    const ux = -Math.sin(phi);
    const uy = -Math.cos(phi);
    ui.seta(ctx, cx, cy - 8, cx + ux * Ttot * kF, cy - 8 + uy * Ttot * kF, cores.accent, 4, `4T = ${fx(Ttot)}`);
  }
  // vento
  if (p.vento > 0) {
    ui.seta(ctx, cx - 70 - p.vento * kF, cy - 2, cx - 70, cy - 2, cores.vento, 3);
    ui.etiqueta(ctx, `F_v = ${fx(p.vento)}`, cx - 76 - (p.vento * kF) / 2, cy - 22, { cor: cores.vento, tamanho: 11 });
  }
  // arrasto
  const arrasto = B * e.v;
  if (Math.abs(arrasto) * kF > 6 && !e.noChao) {
    ui.seta(ctx, cx + 82, cy, cx + 82, cy + arrasto * kF, 'rgba(232,236,248,0.55)', 2, 'arrasto'); // oposto a v
  }
}

function desenharGrafico(ctx, L) {
  const r = L.graf;
  ctx.save();
  ctx.fillStyle = 'rgba(11,16,32,0.72)';
  ui.retanguloRedondo(ctx, r.x, r.y, r.w, r.h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,163,209,0.18)';
  ctx.stroke();
  const pad = { l: 34, r: 10, t: 26, b: 22 };
  const gx = r.x + pad.l;
  const gy = r.y + pad.t;
  const gw = r.w - pad.l - pad.r;
  const gh = r.h - pad.t - pad.b;
  ctx.fillStyle = cores.muted;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('altura y (m) ao longo do tempo', r.x + 12, r.y + 14);
  const tFim = Math.max(JANELA_GRAFICO, estado.e.t);
  const tIni = tFim - JANELA_GRAFICO;
  const X = (t) => gx + ((t - tIni) / JANELA_GRAFICO) * gw;
  const Y = (y) => gy + gh - (y / TETO) * gh;
  ctx.textAlign = 'right';
  ctx.font = '500 11px Inter, sans-serif';
  for (const y of [0, 5, 10, 15, 20]) {
    ctx.strokeStyle = 'rgba(166,175,202,0.1)';
    ctx.beginPath();
    ctx.moveTo(gx, Y(y)); ctx.lineTo(gx + gw, Y(y));
    ctx.stroke();
    ctx.fillStyle = cores.dim;
    ctx.fillText(String(y), gx - 6, Y(y));
  }
  ctx.textAlign = 'center';
  for (let t = Math.ceil(tIni / 2) * 2; t <= tFim; t += 2) ctx.fillText(`${t}s`, X(t), gy + gh + 12);
  const d = estado.desafio;
  if (d.ativo && d.alvo) {
    ctx.fillStyle = 'rgba(61,214,255,0.12)';
    ctx.fillRect(gx, Y(d.alvo.max), gw, Y(d.alvo.min) - Y(d.alvo.max));
  }
  ctx.beginPath();
  ctx.rect(gx, gy - 2, gw, gh + 4);
  ctx.clip();
  const hst = estado.historico;
  if (hst.length > 1) {
    ctx.strokeStyle = cores.accent;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    hst.forEach((q, i) => (i ? ctx.lineTo(X(q.t), Y(q.y)) : ctx.moveTo(X(q.t), Y(q.y))));
    ctx.stroke();
    const u = hst.at(-1);
    ctx.fillStyle = cores.accent;
    ctx.beginPath();
    ctx.arc(X(u.t), Y(u.y), 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function desenharParticulas(ctx) {
  ctx.save();
  for (const q of estado.particulas) {
    ctx.globalAlpha = Math.max(0, q.vida);
    ctx.fillStyle = q.cor;
    ctx.beginPath();
    ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------
// Ciclo principal (60 fps). A física avança em passos fixos de Δt = 1/60 s.
// ---------------------------------------------------------------------
function iniciarEstrias() {
  estado.estrias = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random() * 0.92, a: Math.random() }));
}
iniciarEstrias();

ui.animar((dt) => {
  const p = parametros();
  const calmo = ui.prefereMenosMovimento();
  // as hélices rodam sempre (a rapidez mostra ω); só as estrias de vento são decorativas
  if (!estado.caiu) estado.anguloHelice += (p.omega * 0.025) * dt;
  if (!calmo && p.vento > 0) {
    for (const q of estado.estrias) {
      q.x += dt * (0.25 + p.vento * 0.08);
      if (q.x > 1) { q.x = -0.1; q.y = Math.random() * 0.92; }
    }
  }
  for (const q of estado.particulas) {
    q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 400 * dt; q.vida -= dt * 1.4;
  }
  estado.particulas = estado.particulas.filter((q) => q.vida > 0);

  if (estado.correndo) {
    estado.acumulador += dt;
    while (estado.acumulador >= DT && estado.correndo) {
      estado.acumulador -= DT;
      passoFisica();
    }
  }
  if (estado.correndo || p.potencia > 0.5 || estado.particulas.length || p.vento > 0) desenhar();
  estado.frame++;
});

function passoFisica() {
  const d = estado.desafio;
  if (d.ativo) atualizarRajadas();
  const p = parametros();
  const novo = passoEuler(estado.e, p, DT);
  estado.e = novo;
  estado.historico.push({ t: novo.t, y: novo.y });
  while (estado.historico.length && estado.historico[0].t < novo.t - JANELA_GRAFICO - 0.5) estado.historico.shift();

  if (novo.impacto !== null) {
    const tipo = classificarImpacto(novo.impacto);
    if (tipo === 'Caiu') {
      estado.caiu = true;
      estado.correndo = false;
      explosao();
      mensagem('caiu', 'erro', 'Caiu!', `Bateu no chão a ${ui.fmt(Math.abs(novo.impacto), 1)} m/s (acima de ${LIMITE_ATERRAGEM} m/s parte-se). Os rotores faziam menos força do que o peso durante demasiado tempo.`, true);
      if (d.ativo) terminarDesafio(false, 'O drone caiu.');
    } else {
      mensagem('aterrou', 'ok', 'Aterrou suavemente', `Tocou no chão a ${ui.fmt(Math.abs(novo.impacto), 2)} m/s.`, true);
    }
  } else {
    atualizarMensagemEstado(p, novo);
  }

  if (d.ativo && !d.terminado) {
    d.tempo += DT;
    const dentro = novo.y >= d.alvo.min && novo.y <= d.alvo.max;
    d.naZona = dentro ? d.naZona + DT : 0;
    if (d.naZona >= 5) terminarDesafio(true);
    else if (d.tempo >= 45) terminarDesafio(false, 'Acabou o tempo.');
  }

  if (estado.frame % 3 === 0 || !estado.correndo) mostrarStatsAoVivo(p, novo);
}

function atualizarMensagemEstado(p, e) {
  if (performance.now() < estado.msgFixaAte) return;
  const est = estadoMovimento(e.v, e.a, e.noChao);
  const Ttot = tracaoTotal(p.omega) * Math.cos(inclinacao(p.m, p.vento));
  const P = p.m * G;
  if (e.y >= TETO - 1e-9) {
    mensagem('teto', 'info', 'Chegou ao teto da simulação (20 m)', 'Baixa a rotação para descer.');
  } else if (est === 'A pairar') {
    mensagem('pairar', 'ok', 'Está a pairar!', 'Força vertical dos rotores = peso. A resultante é zero, por isso a = 0 e v = 0.');
  } else if (est === 'A subir') {
    mensagem('subir', 'info', 'A subir', `A força vertical dos rotores (${ui.fmt(Ttot, 1)} N) é maior do que o peso (${ui.fmt(P, 1)} N).`);
  } else if (est === 'A descer') {
    mensagem('descer', 'aviso', 'A descer', `A força vertical dos rotores (${ui.fmt(Ttot, 1)} N) é menor do que o peso (${ui.fmt(P, 1)} N).`);
  } else {
    mensagem('chao', 'info', 'No chão', `Para levantar voo é preciso mais de ${ui.fmt(potenciaPairar(p.m, p.vento), 1)} % de rotação.`);
  }
}

function mensagem(chave, tipo, titulo, texto, fixa = false) {
  if (fixa) estado.msgFixaAte = performance.now() + 1800;
  if (estado.chaveMsg === chave) return;
  estado.chaveMsg = chave;
  ui.mostrarResultado(el.resultado, tipo, titulo, texto);
}

function mostrarStatsAoVivo(p, e) {
  const a = analisarDrone(p);
  const est = estado.caiu ? 'Caiu' : estadoMovimento(e.v, e.a, e.noChao);
  ui.atualizarStats(el.stats, [
    { valor: ui.fmt(e.y, 2), unidade: 'm', legenda: 'Altura' },
    { valor: ui.fmt(e.v, 2), unidade: 'm/s', legenda: 'Velocidade' },
    // no chão ou no teto, o apoio anula a aceleração
    { valor: ui.fmt((e.noChao && e.a < 0) || (e.y >= TETO - 1e-9 && e.a > 0) ? 0 : e.a, 2), unidade: 'm/s²', legenda: 'Aceleração' },
    { valor: ui.fmt(a.Ttot, 2), unidade: 'N', legenda: 'Força dos 4 rotores', extra: `peso = ${ui.fmt(a.peso, 2)} N` },
    { valor: ui.fmt(a.potenciaPairar, 1), unidade: '%', legenda: 'Rotação para pairar', extra: `${ui.fmt(a.rpmPairar, 0)} rpm · T = ${ui.fmt(a.tracaoPairar, 3)} N/rotor`, estado: 'accent' },
    { valor: est, legenda: 'Estado', estado: est === 'A pairar' || est === 'Aterrou' ? 'ok' : est === 'Caiu' ? 'erro' : est === 'A descer' ? 'aviso' : null },
  ]);
}

function explosao() {
  if (ui.prefereMenosMovimento()) return; // efeito decorativo
  const L = layout();
  const cx = L.cena.x + L.cena.w * 0.56;
  for (let i = 0; i < 40; i++) {
    const ang = Math.random() * Math.PI;
    const v = 80 + Math.random() * 220;
    estado.particulas.push({ x: cx, y: L.chao - 4, vx: Math.cos(ang) * v, vy: -Math.sin(ang) * v, r: 1.5 + Math.random() * 2.5, vida: 1, cor: Math.random() < 0.5 ? '#ff7b7b' : '#fbbf24' });
  }
}

// ---------------------------------------------------------------------
// Botões
// ---------------------------------------------------------------------
function reiniciarEstado(y0 = Y0) {
  estado.e = { t: 0, y: y0, v: 0, a: 0, F: 0, noChao: y0 <= 0, impacto: null };
  estado.historico = [{ t: 0, y: y0 }];
  estado.acumulador = 0;
  estado.caiu = false;
  estado.chaveMsg = '';
  estado.msgFixaAte = 0;
  estado.particulas = [];
}

function simular() {
  if (estado.desafio.ativo) sairDesafio();
  const p = parametros();
  const erros = validarEntradas({ m: p.m, potencia: p.potencia, vento: p.vento });
  if (erros.length) { el.msg.textContent = erros.join(' '); return; }
  el.msg.textContent = '';
  reiniciarEstado();
  estado.correndo = true;
  el.simular.textContent = '⟲ Recomeçar';
  mostrarContas(p);
  mostrarStatsAoVivo(p, estado.e);
}

function repor() {
  if (estado.desafio.ativo) sairDesafio();
  estado.correndo = false;
  controlos.repor();
  controlosVento.repor();
  el.ventoOn.checked = false;
  controlosVento.bloquear(['vento'], true);
  reiniciarEstado();
  el.simular.textContent = '▶ Simular';
  ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'O drone está a 5 m. Carrega em <strong>Simular</strong> e mexe na rotação dos motores.');
  el.stats.innerHTML = '';
  mostrarContas(parametros());
  desenhar();
}

// ---------------------------------------------------------------------
// Contas passo a passo
// ---------------------------------------------------------------------
function mostrarContas(p) {
  const { fx, fxp } = ui;
  const a = analisarDrone(p);
  const g = fx(G, 2);
  const kTex = '4{,}6\\times10^{-6}';
  const passos = [];
  passos.push({
    titulo: 'Ler os dados e converter a rotação',
    eqs: [
      `m = ${fx(p.m)}\\ \\text{kg},\\quad k = ${kTex}\\ \\text{N}\\cdot\\text{s}^2,\\quad g = ${g}\\ \\text{m/s}^2,\\quad F_v = ${fx(p.vento, 1)}\\ \\text{N}`,
      `\\omega = ${fx(p.potencia, 2)}\\,\\% \\times \\omega_{\\max} = ${fx(p.potencia / 100, 4)} \\times ${fx(OMEGA_MAX, 0)} = ${fx(a.omega, 1)}\\ \\text{rad/s} \\;(= ${fx(a.rpm, 0)}\\ \\text{rpm})`,
    ],
  });
  passos.push({
    titulo: 'Peso',
    eqs: [`P = m\\,g = ${fx(p.m)} \\cdot ${g} = ${fx(a.peso, 3)}\\ \\text{N}`],
  });
  passos.push({
    titulo: 'Força de cada rotor e dos quatro juntos',
    eqs: [
      `T = k\\,\\omega^2 = ${kTex} \\cdot ${fx(a.omega, 1)}^2 = ${fx(a.T, 3)}\\ \\text{N}`,
      `4T = 4 \\cdot ${fx(a.T, 3)} = ${fx(a.Ttot, 3)}\\ \\text{N}`,
    ],
  });
  if (p.vento > 0) {
    passos.push({
      titulo: 'Vento: o drone inclina-se',
      texto: 'Para não ser arrastado, inclina-se o ângulo φ. Só a componente vertical da força dos rotores segura o peso.',
      eqs: [
        `\\varphi = \\arctan\\dfrac{F_v}{m\\,g} = \\arctan\\dfrac{${fx(p.vento, 1)}}{${fx(a.peso, 3)}} = ${fx(a.phiGraus, 1)}^\\circ`,
        `4T\\cos\\varphi = ${fx(a.Ttot, 3)} \\cdot \\cos ${fx(a.phiGraus, 1)}^\\circ = ${fx(a.Ttot * Math.cos(a.phi), 3)}\\ \\text{N}`,
      ],
    });
  }
  const estadoTxt = a.estado === 'A pairar' ? '\\text{fica parado (paira)}' : a.a0 > 0 ? '\\text{sobe}' : '\\text{desce}';
  passos.push({
    titulo: 'Força resultante e aceleração (2.ª lei de Newton), com v = 0',
    estado: a.estado === 'A pairar' ? 'ok' : a.a0 > 0 ? null : 'aviso',
    eqs: [
      `F = 4T${p.vento > 0 ? '\\cos\\varphi' : ''} - m\\,g - b\\,v = ${fx(a.Ttot * Math.cos(a.phi), 3)} - ${fx(a.peso, 3)} - 0 = ${fx(a.F0, 3)}\\ \\text{N}`,
      `a = \\dfrac{F}{m} = \\dfrac{${fx(a.F0, 3)}}{${fx(p.m)}} = ${fx(a.a0, 3)}\\ \\text{m/s}^2 \\;\\Rightarrow\\; ${estadoTxt}`,
    ],
  });
  passos.push({
    titulo: 'Condição para pairar: soma das forças = 0',
    eqs: p.vento > 0
      ? [
        `4T = \\sqrt{(m g)^2 + F_v^2} = \\sqrt{${fx(a.peso, 3)}^2 + ${fx(p.vento, 1)}^2} = ${fx(a.Fnecessaria, 3)}\\ \\text{N} \\;\\Rightarrow\\; T = ${fx(a.tracaoPairar, 3)}\\ \\text{N}`,
        `\\omega_{\\text{pairar}} = \\sqrt{\\dfrac{T}{k}} = \\sqrt{\\dfrac{${fx(a.tracaoPairar, 3)}}{${kTex}}} = ${fx(a.omegaPairar, 1)}\\ \\text{rad/s} = ${fx(a.rpmPairar, 0)}\\ \\text{rpm}\\ (${fx(a.potenciaPairar, 1)}\\,\\%)`,
      ]
      : [
        `4T = m\\,g \\;\\Rightarrow\\; T_{\\text{pairar}} = \\dfrac{m\\,g}{4} = \\dfrac{${fx(a.peso, 3)}}{4} = ${fx(a.tracaoPairar, 3)}\\ \\text{N}`,
        `\\omega_{\\text{pairar}} = \\sqrt{\\dfrac{m\\,g}{4k}} = \\sqrt{\\dfrac{${fx(a.peso, 3)}}{4\\cdot ${kTex}}} = ${fx(a.omegaPairar, 1)}\\ \\text{rad/s} = ${fx(a.rpmPairar, 0)}\\ \\text{rpm}\\ (${fx(a.potenciaPairar, 1)}\\,\\%)`,
      ],
  });
  // Primeiros passos do método de Euler
  let e = { t: 0, y: Y0, v: 0 };
  const eqs = [];
  const dtTex = '\\tfrac{1}{60}';
  for (let i = 0; i < 3; i++) {
    const n = passoEuler(e, p, DT);
    eqs.push(`\\textbf{${i + 1}.}\\;\\; a = ${fx(n.a, 3)}\\quad v = ${fx(e.v, 4)} + ${fxp(n.a, 3)}\\cdot ${dtTex} = ${fx(n.v, 4)}\\quad y = ${fx(e.y, 4)} + ${fxp(n.v, 4)}\\cdot ${dtTex} = ${fx(n.y, 4)}`);
    e = n;
  }
  passos.push({
    titulo: 'Método de Euler: os 3 primeiros passos (Δt = 1/60 s)',
    texto: 'O simulador repete isto 60 vezes por segundo. A força de arrasto −b·v entra a partir do 2.º passo, porque v já não é zero.',
    eqs,
  });
  if (Math.abs(a.F0) > 1e-9) {
    passos.push({
      titulo: 'Para onde tende: velocidade terminal',
      texto: 'Quando o arrasto b·v equilibra a diferença entre a força dos rotores e o peso, a aceleração anula-se.',
      eqs: [`v_t = \\dfrac{4T${p.vento > 0 ? '\\cos\\varphi' : ''} - m g}{b} = \\dfrac{${fx(a.F0, 3)}}{${fx(B, 1)}} = ${fx(a.vTerminal, 2)}\\ \\text{m/s}`],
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
    const p = ex.valores;
    const a = analisarDrone(p);
    const tag = a.estado === 'A pairar' ? 'ok' : a.estado === 'A subir' ? 'info' : 'aviso';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="case-name">${i + 1}. ${ui.escapar(ex.nome)}</span>${i === 0 ? '<span class="tag is-info">valores por defeito</span>' : ''}</td>
      <td class="mono" data-label="Entradas">m = ${ui.fmt(p.m, 1)} kg<br>rotação = ${ui.fmt(p.potencia, 2)} %<br>ω = ${ui.fmt(a.rpm, 0)} rpm<br>F_v = ${ui.fmt(p.vento, 1)} N</td>
      <td class="mono" data-label="Resultado"><span class="tag is-${tag}">${a.estado}</span><br>T = ${ui.fmt(a.T, 3)} N/rotor<br>4T = ${ui.fmt(a.Ttot, 2)} N<br>P = ${ui.fmt(a.peso, 2)} N<br>a = ${ui.fmt(a.a0, 2)} m/s²${p.vento ? `<br>φ = ${ui.fmt(a.phiGraus, 1)}°` : ''}</td>
      <td data-label="Porque é coerente">${ui.escapar(ex.porque)}</td>
      <td><button class="btn btn-sm" type="button">Carregar</button></td>`;
    tr.querySelector('button').addEventListener('click', () => carregarExemplo(p));
    el.tabela.appendChild(tr);
  });
}

function carregarExemplo(p) {
  if (estado.desafio.ativo) sairDesafio();
  controlos.set('m', p.m, { silencioso: true });
  controlos.set('potencia', p.potencia, { silencioso: true });
  el.ventoOn.checked = p.vento > 0;
  controlosVento.bloquear(['vento'], !el.ventoOn.checked);
  if (p.vento > 0) controlosVento.set('vento', p.vento, { silencioso: true });
  document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
  simular();
}

// ---------------------------------------------------------------------
// Modo desafio
// ---------------------------------------------------------------------
const RECORDE = 'fm-drone-melhor-tempo';
const aleat = (a, b) => a + Math.random() * (b - a);

function comecarDesafio() {
  const d = estado.desafio;
  const centro = Math.round(aleat(6, 14) * 2) / 2;
  Object.assign(d, { ativo: true, tempo: 0, naZona: 0, terminado: false, alvo: { min: centro - 1, max: centro + 1 }, rajada: { forca: 0, alvoForca: 0, ate: 0, proxima: aleat(2, 4) } });
  estado.placar.tentativas += 1;
  controlos.set('m', Math.round(aleat(0.8, 2.5) * 10) / 10, { silencioso: true });
  controlos.set('potencia', 0, { silencioso: true });
  controlos.bloquear(['m'], true);
  controlosVento.bloquear(['vento'], true);
  el.ventoOn.disabled = true;
  el.pairar.disabled = true;
  reiniciarEstado(0);
  estado.correndo = true;
  el.simular.textContent = '▶ Simular';
  el.desafio.textContent = 'Recomeçar desafio';
  ui.mostrarResultado(el.resultado, 'info', 'Desafio a decorrer', `Leva o drone para a zona entre ${ui.fmt(d.alvo.min, 1)} m e ${ui.fmt(d.alvo.max, 1)} m e segura-o lá 5 s. Usa <kbd>↑</kbd> <kbd>↓</kbd> ou o slider.`);
  estado.msgFixaAte = performance.now() + 2500;
  estado.chaveMsg = 'desafio';
  criarHud();
  mostrarContas(parametros());
  document.querySelector('.sim').scrollIntoView({ behavior: ui.prefereMenosMovimento() ? 'auto' : 'smooth', block: 'start' });
}

function atualizarRajadas() {
  const d = estado.desafio;
  const r = d.rajada;
  if (d.tempo >= r.proxima) {
    r.alvoForca = Math.round(aleat(2, 7) * 10) / 10;
    r.ate = d.tempo + aleat(1, 2.5);
    r.proxima = r.ate + aleat(1.5, 3.5);
  }
  if (d.tempo > r.ate) r.alvoForca = 0;
  r.forca += (r.alvoForca - r.forca) * Math.min(1, DT * 4);
  if (r.forca < 0.05 && r.alvoForca === 0) r.forca = 0;
}

function terminarDesafio(ganhou, motivo = '') {
  const d = estado.desafio;
  if (d.terminado) return;
  d.terminado = true;
  estado.correndo = ganhou ? false : estado.correndo;
  if (ganhou) {
    estado.placar.vitorias += 1;
    const melhor = ui.recordes.ler(RECORDE, Infinity);
    const novo = d.tempo < melhor;
    if (novo) ui.recordes.gravar(RECORDE, d.tempo.toFixed(2));
    estado.chaveMsg = '';
    mensagem('venceu', 'ok', 'Conseguiste!', `Seguraste o drone na zona durante 5 s. Tempo total: <strong>${ui.fmt(d.tempo, 1)} s</strong>${novo ? ' (novo recorde!)' : ''}.`, true);
    estado.msgFixaAte = Infinity;
  } else {
    estado.correndo = false;
    estado.chaveMsg = '';
    mensagem('perdeu', 'erro', 'Desafio falhado', `${motivo} Carrega em «Recomeçar desafio» para tentar outra vez.`, true);
    estado.msgFixaAte = Infinity;
  }
  atualizarPlacar();
  atualizarHud();
}

function sairDesafio() {
  const d = estado.desafio;
  d.ativo = false;
  d.rajada = null;
  d.alvo = null;
  controlos.bloquear(['m'], false);
  el.ventoOn.disabled = false;
  el.pairar.disabled = false;
  controlosVento.bloquear(['vento'], !el.ventoOn.checked);
  el.desafio.textContent = 'Começar desafio';
  el.hud.hidden = true;
  estado.msgFixaAte = 0;
}

function criarHud() {
  el.hud.hidden = false;
  el.hud.innerHTML = `<span class="hud-title">Desafio</span>
    <span class="hud-item">Na zona <b data-h="zona">0,0</b> / 5 s</span>
    <span class="hud-item">Tempo <b data-h="tempo">0,0</b> / 45 s</span>
    <span class="hud-item">Rajada <b data-h="rajada">0,0</b> N</span>
    <button class="btn btn-sm btn-ghost" type="button" id="btn-sair">Sair</button>`;
  el.hud.querySelector('#btn-sair').addEventListener('click', () => { sairDesafio(); repor(); });
}

function atualizarHud() {
  const d = estado.desafio;
  if (!d.ativo || el.hud.hidden) return;
  const q = (k) => el.hud.querySelector(`[data-h="${k}"]`);
  q('zona').textContent = ui.fmt(Math.min(d.naZona, 5), 1);
  q('zona').style.color = d.naZona > 0 ? 'var(--ok)' : '';
  q('tempo').textContent = ui.fmt(d.tempo, 1);
  q('rajada').textContent = ui.fmt(d.rajada?.forca ?? 0, 1);
}
setInterval(atualizarHud, 100);

function atualizarPlacar() {
  const melhor = ui.recordes.ler(RECORDE, Infinity);
  ui.mostrarStats(el.placar, [
    { valor: Number.isFinite(melhor) ? ui.fmt(melhor, 1) : '—', unidade: Number.isFinite(melhor) ? 's' : '', legenda: 'Melhor tempo (neste dispositivo)', estado: 'accent' },
    { valor: String(estado.placar.vitorias), legenda: 'Vitórias nesta sessão' },
    { valor: String(estado.placar.tentativas), legenda: 'Tentativas' },
    { valor: '5 s', legenda: 'Tempo seguido na zona' },
  ]);
}

document.addEventListener('keydown', (ev) => {
  if (ev.target.matches('input, textarea')) {
    if (ev.key === 'Enter' && ev.target.matches('input[type=number]')) simular();
    return;
  }
  const sobe = ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W';
  const desce = ev.key === 'ArrowDown' || ev.key === 's' || ev.key === 'S';
  if (!sobe && !desce) return;
  if (!estado.correndo && !estado.desafio.ativo) return; // só durante a simulação
  ev.preventDefault();
  controlos.set('potencia', controlos.get('potencia') + (sobe ? 0.4 : -0.4));
});

// ---------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------
el.simular.addEventListener('click', simular);
el.repor.addEventListener('click', repor);
el.desafio.addEventListener('click', comecarDesafio);

const FLUXOGRAMA = {
  nos: [
    { id: 'A', tipo: 'inicio', texto: 'Início', linha: 0 },
    { id: 'B', tipo: 'io', texto: 'Ler m, potência, Fv', linha: 1 },
    { id: 'C', tipo: 'proc', texto: 't = 0 ; y = 5 ; v = 0\nΔt = 1/60 s', linha: 2 },
    { id: 'D', tipo: 'proc', texto: 'ω = potência · ωmax\nT = k·ω²  ;  φ = atan(Fv / m·g)', linha: 3 },
    { id: 'E', tipo: 'proc', texto: 'F = 4T·cos φ − m·g − b·v\na = F / m', linha: 4 },
    { id: 'F', tipo: 'proc', texto: 'v = v + a·Δt\ny = y + v·Δt  ;  t = t + Δt', linha: 5 },
    { id: 'G', tipo: 'dec', texto: 'y ≤ 0 ?', linha: 6 },
    { id: 'H', tipo: 'io', texto: 'Mostrar\n«Aterrou» ou «Caiu»', linha: 7, col: -1, estilo: 'erro' },
    { id: 'J', tipo: 'io', texto: 'Mostrar «A pairar» (v ≈ 0 e a ≈ 0)\nou «A subir» / «A descer»', linha: 7, estilo: 'ok' },
    { id: 'K', tipo: 'dec', texto: 't < t_fim ?', linha: 8 },
    { id: 'L', tipo: 'fim', texto: 'Fim', linha: 9 },
  ],
  arestas: [
    { de: 'A', para: 'B' }, { de: 'B', para: 'C' }, { de: 'C', para: 'D' }, { de: 'D', para: 'E' },
    { de: 'E', para: 'F' }, { de: 'F', para: 'G' },
    { de: 'G', para: 'H', rotulo: 'Sim' }, { de: 'G', para: 'J', rotulo: 'Não' },
    { de: 'J', para: 'K' }, { de: 'K', para: 'D', rotulo: 'Sim', volta: 'direita' },
    { de: 'K', para: 'L', rotulo: 'Não' }, { de: 'H', para: 'L' },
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
atualizarPlacar();
reiniciarEstado();
mostrarContas(parametros());
ui.mostrarResultado(el.resultado, 'info', 'Pronto', 'O drone está a 5 m. Carrega em <strong>Simular</strong> e mexe na rotação dos motores.');
desenhar();
document.fonts?.ready.then(desenhar);
