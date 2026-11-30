// =====================================================================
// Utilitários de interface partilhados pelas 3 páginas de tópico.
// (A física NÃO está aqui: está em js/physics/*.js, sem DOM.)
// =====================================================================

export const prefereMenosMovimento = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Lê uma variável CSS (ex.: '--accent'). */
export function corCSS(nome, el = document.body) {
  return getComputedStyle(el).getPropertyValue(nome).trim();
}

// ---------------------------------------------------------------------
// Números em português (vírgula decimal)
// ---------------------------------------------------------------------
export function fmt(n, casas = 2) {
  if (!Number.isFinite(n)) return '—';
  const arred = Math.round(n * 10 ** casas) / 10 ** casas;
  const valor = Object.is(arred, -0) || arred === 0 ? 0 : arred; // evita "-0,00"
  return valor.toLocaleString('pt-PT', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

/** Número formatado para dentro de uma fórmula KaTeX ({,} evita o espaço depois da vírgula). */
export function fx(n, casas = 2) {
  return fmt(n, casas).replace(/[\s  ]/g, '\\,').replace(',', '{,}');
}

/** Número com parênteses se for negativo (para substituir em fórmulas). */
export function fxp(n, casas = 2) {
  const s = fx(n, casas);
  return n < 0 && fmt(n, casas) !== fmt(0, casas) ? `(${s})` : s;
}

// ---------------------------------------------------------------------
// KaTeX
// ---------------------------------------------------------------------
export function tex(el, latex, display = false) {
  if (window.katex) {
    window.katex.render(latex, el, { throwOnError: false, displayMode: display, strict: 'ignore' });
  } else {
    el.textContent = latex; // fallback sem internet
  }
}

/** Renderiza todos os elementos com data-tex dentro de root. */
export function renderTexIn(root = document) {
  root.querySelectorAll('[data-tex]').forEach((el) => {
    tex(el, el.dataset.tex, el.hasAttribute('data-display'));
  });
}

/** Cria um elemento a partir de HTML. */
export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

export function escapar(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------------
// Controlos: slider + caixa numérica sincronizados
// ---------------------------------------------------------------------
/**
 * defs: [{ id, nome, simbolo (LaTeX), unidade, min, max, step, valor, casas }]
 * onChange(valores, idAlterado) é chamado em cada alteração.
 */
export function criarControlos(container, defs, onChange = () => {}) {
  const els = {};

  for (const d of defs) {
    const casas = d.casas ?? decimais(d.step);
    const wrap = html(`
      <div class="control" data-id="${d.id}">
        <div class="control-head">
          <label class="control-name" for="${d.id}-num">${escapar(d.nome)}${d.simbolo ? ` <span data-tex="${escapar(d.simbolo)}"></span>` : ''}</label>
        </div>
        <div class="control-row">
          <input type="range" id="${d.id}-range" min="${d.min}" max="${d.max}" step="${d.step}" value="${d.valor}" aria-label="${escapar(d.nome)} (${escapar(d.unidade)})">
          <span class="control-num">
            <input type="number" id="${d.id}-num" min="${d.min}" max="${d.max}" step="${d.step}" value="${d.valor}" inputmode="decimal">
            <span class="control-unit">${escapar(d.unidade)}</span>
          </span>
        </div>
        <p class="control-msg" aria-live="polite"></p>
      </div>`);
    container.appendChild(wrap);
    const range = wrap.querySelector('input[type=range]');
    const num = wrap.querySelector('input[type=number]');
    const msg = wrap.querySelector('.control-msg');
    els[d.id] = { def: d, wrap, range, num, msg, casas, valor: Number(d.valor) };

    const definir = (v, origem) => {
      els[d.id].valor = v;
      if (origem !== 'range') range.value = v;
      if (origem !== 'num') num.value = arredondar(v, casas);
      onChange(valores(), d.id);
    };

    range.addEventListener('input', () => {
      msg.textContent = '';
      definir(Number(range.value), 'range');
    });

    // Enquanto escreve: só aceita se for um número dentro do intervalo
    num.addEventListener('input', () => {
      const v = lerNumero(num.value);
      if (Number.isFinite(v) && v >= d.min && v <= d.max) {
        msg.textContent = '';
        definir(v, 'num');
      }
    });
    // Ao sair da caixa: corrige valores inválidos com uma mensagem amigável
    num.addEventListener('change', () => {
      const v = lerNumero(num.value);
      const un = d.unidade ? ` ${d.unidade}` : '';
      if (!Number.isFinite(v)) {
        msg.textContent = `Isso não é um número. Mantive ${fmtCurto(els[d.id].valor)}${un}.`;
        num.value = arredondar(els[d.id].valor, casas);
        return;
      }
      if (v < d.min) {
        msg.textContent = `O mínimo é ${fmtCurto(d.min)}${un}. Usei esse valor.`;
        definir(d.min);
      } else if (v > d.max) {
        msg.textContent = `O máximo é ${fmtCurto(d.max)}${un}. Usei esse valor.`;
        definir(d.max);
      } else {
        msg.textContent = '';
        definir(v);
      }
    });
  }

  renderTexIn(container);

  function valores() {
    const out = {};
    for (const [id, e] of Object.entries(els)) out[id] = e.valor;
    return out;
  }

  return {
    valores,
    get: (id) => els[id].valor,
    set(id, v, { silencioso = false } = {}) {
      const e = els[id];
      const c = Math.min(e.def.max, Math.max(e.def.min, v));
      e.valor = c;
      e.range.value = c;
      e.num.value = arredondar(c, e.casas);
      e.msg.textContent = '';
      if (!silencioso) onChange(valores(), id);
    },
    setMuitos(obj) {
      for (const [id, v] of Object.entries(obj)) if (els[id]) this.set(id, v, { silencioso: true });
      onChange(valores(), null);
    },
    bloquear(ids, bloqueado) {
      for (const id of ids) {
        const e = els[id];
        e.range.disabled = bloqueado;
        e.num.disabled = bloqueado;
        e.wrap.classList.toggle('is-locked', bloqueado);
      }
    },
    repor() {
      for (const e of Object.values(els)) {
        e.valor = Number(e.def.valor);
        e.range.value = e.valor;
        e.num.value = arredondar(e.valor, e.casas);
        e.msg.textContent = '';
      }
      onChange(valores(), null);
    },
  };
}

function lerNumero(s) {
  if (typeof s !== 'string') return Number(s);
  const t = s.trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}
function decimais(step) {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}
function arredondar(v, casas) {
  return String(Math.round(v * 10 ** casas) / 10 ** casas);
}
function fmtCurto(v) {
  return Number(v).toLocaleString('pt-PT', { maximumFractionDigits: 3 });
}

// ---------------------------------------------------------------------
// Canvas nítido em ecrãs retina (devicePixelRatio)
// ---------------------------------------------------------------------
export function prepararCanvas(canvas, aoRedimensionar = () => {}) {
  const ctx = canvas.getContext('2d');
  const info = { ctx, w: 0, h: 0, dpr: 1 };
  const ajustar = (avisar = true) => {
    const r = canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    info.w = r.width;
    info.h = r.height;
    info.dpr = dpr;
    if (avisar) aoRedimensionar(info);
  };
  ajustar(false); // tamanho certo já, sem chamar o desenho antes de quem chamou estar pronto
  new ResizeObserver(() => ajustar(true)).observe(canvas);
  return info;
}

/** Ciclo de animação a 60 fps. step(dt, tempo) devolve false para parar. */
export function animar(step) {
  let id = 0;
  let ultimo = null;
  let ativo = true;
  const frame = (t) => {
    if (!ativo) return;
    const dt = ultimo === null ? 0 : Math.min((t - ultimo) / 1000, 0.05);
    ultimo = t;
    if (step(dt, t) === false) { ativo = false; return; }
    id = requestAnimationFrame(frame);
  };
  id = requestAnimationFrame(frame);
  return () => { ativo = false; cancelAnimationFrame(id); };
}

// ---------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------
export function seta(ctx, x1, y1, x2, y2, cor, largura = 3, rotulo = null) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const comp = Math.hypot(x2 - x1, y2 - y1);
  if (comp < 2) return;
  const cab = Math.min(12, comp * 0.45);
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = largura;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(ang) * cab * 0.7, y2 - Math.sin(ang) * cab * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - cab * Math.cos(ang - 0.42), y2 - cab * Math.sin(ang - 0.42));
  ctx.lineTo(x2 - cab * Math.cos(ang + 0.42), y2 - cab * Math.sin(ang + 0.42));
  ctx.closePath();
  ctx.fill();
  if (rotulo) {
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(rotulo, x2 + 8, y2);
  }
  ctx.restore();
}

export function retanguloRedondo(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Etiqueta com fundo (para textos no canvas). */
export function etiqueta(ctx, texto, x, y, { cor = '#e8ecf8', fundo = 'rgba(11,16,32,0.85)', alinhar = 'center', tamanho = 13, borda = null } = {}) {
  ctx.save();
  ctx.font = `600 ${tamanho}px "JetBrains Mono", monospace`;
  const w = ctx.measureText(texto).width + 14;
  const h = tamanho + 10;
  let x0 = x - w / 2;
  if (alinhar === 'left') x0 = x;
  if (alinhar === 'right') x0 = x - w;
  ctx.fillStyle = fundo;
  retanguloRedondo(ctx, x0, y - h / 2, w, h, 6);
  ctx.fill();
  if (borda) { ctx.strokeStyle = borda; ctx.lineWidth = 1; ctx.stroke(); }
  ctx.fillStyle = cor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, x0 + w / 2, y + 1);
  ctx.restore();
}

/** Passo "bonito" para réguas (1, 2, 5, 10, 20…). */
export function passoRegua(metrosPorPixel, minPixeis = 40) {
  const alvo = metrosPorPixel * minPixeis;
  const pot = 10 ** Math.floor(Math.log10(alvo));
  for (const m of [1, 2, 5, 10]) if (m * pot >= alvo) return m * pot;
  return 10 * pot;
}

// ---------------------------------------------------------------------
// Separadores (tabs) acessíveis
// ---------------------------------------------------------------------
export function iniciarSeparadores(root, aoMudar = () => {}) {
  const tabs = [...root.querySelectorAll('[role=tab]')];
  const selecionar = (tab, foco = false) => {
    for (const t of tabs) {
      const ativo = t === tab;
      t.setAttribute('aria-selected', String(ativo));
      t.tabIndex = ativo ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !ativo;
    }
    if (foco) tab.focus();
    aoMudar(tab.dataset.tab);
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selecionar(t));
    t.addEventListener('keydown', (e) => {
      let j = null;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') j = 0;
      if (e.key === 'End') j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); selecionar(tabs[j], true); }
    });
  });
  selecionar(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
  return {
    abrir(nome) {
      const t = tabs.find((x) => x.dataset.tab === nome);
      if (t) selecionar(t);
    },
  };
}

// ---------------------------------------------------------------------
// Resultado, estatísticas e contas
// ---------------------------------------------------------------------
const ICONES = { ok: '✓', erro: '✕', aviso: '!', info: 'i' };

export function mostrarResultado(el, tipo, titulo, texto = '') {
  if (!tipo) { el.innerHTML = ''; el.className = 'result'; return; }
  el.className = `result is-${tipo}`;
  el.innerHTML = `<span class="result-icon" aria-hidden="true">${ICONES[tipo] || ''}</span>
    <div class="result-text"><strong>${escapar(titulo)}</strong>${texto ? `<p>${texto}</p>` : ''}</div>`;
}

/** itens: [{ valor, unidade, legenda, extra, estado }] */
export function mostrarStats(el, itens) {
  el.innerHTML = itens
    .map((i) => `<div class="stat${i.estado ? ` is-${i.estado}` : ''}">
      <div class="stat-value">${i.valor}${i.unidade ? `<small>${escapar(i.unidade)}</small>` : ''}</div>
      <div class="stat-label">${escapar(i.legenda)}</div>
      ${i.extra ? `<div class="stat-extra">${escapar(i.extra)}</div>` : ''}
    </div>`)
    .join('');
}

/** Atualiza os valores das estatísticas sem recriar os cartões (para tempo real). */
export function atualizarStats(el, itens) {
  if (el.children.length !== itens.length) return mostrarStats(el, itens);
  itens.forEach((i, k) => {
    const c = el.children[k];
    c.className = `stat${i.estado ? ` is-${i.estado}` : ''}`;
    c.querySelector('.stat-value').innerHTML = `${i.valor}${i.unidade ? `<small>${escapar(i.unidade)}</small>` : ''}`;
    const ex = c.querySelector('.stat-extra');
    if (ex) ex.textContent = i.extra || '';
  });
  return undefined;
}

/**
 * passos: [{ titulo, texto?, eqs: [latex...], estado? }]
 */
export function mostrarPassos(el, passos) {
  el.innerHTML = '';
  for (const p of passos) {
    const li = html(`<li class="step${p.estado ? ` is-${p.estado}` : ''}"><div>
      <h3>${escapar(p.titulo)}</h3>${p.texto ? `<p>${p.texto}</p>` : ''}</div></li>`);
    const corpo = li.firstElementChild;
    for (const eq of p.eqs || []) {
      const d = document.createElement('div');
      d.className = 'eq';
      tex(d, eq, true);
      corpo.appendChild(d);
    }
    el.appendChild(li);
  }
}

// ---------------------------------------------------------------------
// // Fluxograma em SVG feito à mão (sem bibliotecas)
// ---------------------------------------------------------------------
// def = {
//   nos:     [{ id, tipo: 'inicio'|'fim'|'io'|'proc'|'dec', texto ('\n' = nova linha), linha, col (-1|0|1), estilo?: 'ok'|'erro' }],
//   arestas: [{ de, para, rotulo?, volta?: 'esquerda'|'direita' }]   // volta = ciclo que sobe pela lateral
// }
// Layout em grelha: a coluna 0 é o caminho principal; os ramos "Sim"/"Não"
// ficam nas colunas −1 e 1, lado a lado. Setas sempre em ângulo reto.
const FX = { fonte: 15, alturaLinha: 21, padX: 18, padY: 12, gapY: 38, gapX: 48, margem: 18, faixa: 30 };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function desenharFluxograma(el, def) {
  if (document.fonts?.ready) await document.fonts.ready;
  const medidor = document.createElement('canvas').getContext('2d');
  medidor.font = `500 ${FX.fonte}px Inter, system-ui, sans-serif`;

  // 1) Tamanho de cada nó a partir do texto
  const nos = def.nos.map((n) => {
    const linhas = n.texto.split('\n');
    const tw = Math.max(...linhas.map((l) => medidor.measureText(l).width));
    const th = linhas.length * FX.alturaLinha;
    let w = tw + FX.padX * 2;
    let h = th + FX.padY * 2;
    if (n.tipo === 'dec') { w = tw * 1.25 + 64; h = th + 44; }
    if (n.tipo === 'io') w += 26;
    if (n.tipo === 'inicio' || n.tipo === 'fim') { w = Math.max(w + 12, 112); h = Math.max(h, 42); }
    return { ...n, col: n.col ?? 0, linhas, w, h };
  });
  const porId = Object.fromEntries(nos.map((n) => [n.id, n]));

  // 2) Linhas (y): cada linha tem a altura do seu nó mais alto
  const nLinhas = Math.max(...nos.map((n) => n.linha)) + 1;
  let y = FX.margem;
  for (let r = 0; r < nLinhas; r++) {
    const daLinha = nos.filter((n) => n.linha === r);
    const hMax = Math.max(0, ...daLinha.map((n) => n.h));
    for (const n of daLinha) n.cy = y + hMax / 2;
    y += hMax + FX.gapY;
  }
  const alturaTotal = y - FX.gapY + FX.margem;

  // 3) Colunas (x): afastadas o suficiente para os nós não se tocarem
  const meia = (c) => Math.max(0, ...nos.filter((n) => n.col === c).map((n) => n.w / 2));
  const colX = { 0: 0, 1: meia(0) + meia(1) + FX.gapX, '-1': -(meia(0) + meia(-1) + FX.gapX) };
  for (const n of nos) n.cx = colX[n.col];

  // 4) Faixas laterais para os ciclos
  const minX = Math.min(...nos.map((n) => n.cx - n.w / 2));
  const maxX = Math.max(...nos.map((n) => n.cx + n.w / 2));
  const temEsq = def.arestas.some((a) => a.volta === 'esquerda');
  const temDir = def.arestas.some((a) => a.volta === 'direita');
  const faixaEsq = minX - FX.faixa;
  const faixaDir = maxX + FX.faixa;
  const x0 = (temEsq ? faixaEsq - 34 : minX) - FX.margem;
  const x1 = (temDir ? faixaDir + 34 : maxX) + FX.margem;
  const largura = x1 - x0;

  // 5) Setas
  const idSeta = `seta-${Math.random().toString(36).slice(2, 8)}`;
  const caminhos = [];
  const rotulos = [];
  for (const a of def.arestas) {
    const p = porId[a.de];
    const q = porId[a.para];
    const pBaixo = p.cy + p.h / 2;
    const qTopo = q.cy - q.h / 2;
    let d;
    let lx;
    let ly;
    let ancora = 'start';
    if (a.volta) {
      const lado = a.volta === 'esquerda' ? -1 : 1;
      const sx = p.cx + (lado * p.w) / 2;
      const faixa = lado < 0 ? faixaEsq : faixaDir;
      const ex = q.cx + (lado * q.w) / 2;
      d = `M${sx},${p.cy} H${faixa} V${q.cy} H${ex}`;
      lx = sx + lado * 8;
      ly = p.cy - 9;
      ancora = lado < 0 ? 'end' : 'start';
    } else if (q.col !== p.col && p.tipo === 'dec') {
      // ramo a sair pelo vértice lateral do losango
      const lado = Math.sign(q.col - p.col);
      const sx = p.cx + (lado * p.w) / 2;
      d = `M${sx},${p.cy} H${q.cx} V${qTopo}`;
      lx = sx + lado * 8;
      ly = p.cy - 9;
      ancora = lado < 0 ? 'end' : 'start';
    } else if (q.col !== p.col) {
      // ramo a juntar-se de novo ao caminho principal
      const yJ = qTopo - FX.gapY / 2;
      d = `M${p.cx},${pBaixo} V${yJ} H${q.cx} V${qTopo}`;
    } else {
      d = `M${p.cx},${pBaixo} V${qTopo}`;
      lx = p.cx + 10;
      ly = pBaixo + 15;
    }
    caminhos.push(`<path d="${d}" class="fx-seta" marker-end="url(#${idSeta})"/>`);
    if (a.rotulo) rotulos.push(`<text x="${lx}" y="${ly}" text-anchor="${ancora}" class="fx-rotulo fx-${a.rotulo === 'Sim' ? 'sim' : 'nao'}">${esc(a.rotulo)}</text>`);
  }

  // 6) Formas
  const formas = nos.map((n) => {
    const x = n.cx - n.w / 2;
    const yy = n.cy - n.h / 2;
    let forma;
    if (n.tipo === 'dec') {
      forma = `<polygon points="${n.cx},${yy} ${x + n.w},${n.cy} ${n.cx},${yy + n.h} ${x},${n.cy}"/>`;
    } else if (n.tipo === 'io') {
      const k = 13;
      forma = `<polygon points="${x + k},${yy} ${x + n.w},${yy} ${x + n.w - k},${yy + n.h} ${x},${yy + n.h}"/>`;
    } else {
      const r = n.tipo === 'inicio' || n.tipo === 'fim' ? n.h / 2 : 10;
      forma = `<rect x="${x}" y="${yy}" width="${n.w}" height="${n.h}" rx="${r}"/>`;
    }
    const y0 = n.cy - ((n.linhas.length - 1) * FX.alturaLinha) / 2;
    const texto = n.linhas.map((l, i) => `<tspan x="${n.cx}" y="${y0 + i * FX.alturaLinha}">${esc(l)}</tspan>`).join('');
    return `<g class="fx-no fx-${n.tipo}${n.estilo ? ` fx-${n.estilo}` : ''}">${forma}<text dominant-baseline="central" text-anchor="middle">${texto}</text></g>`;
  });

  el.innerHTML = `<svg class="fx" viewBox="${x0} 0 ${largura} ${alturaTotal}" width="${Math.round(largura)}" style="--fx-w:${Math.round(largura)}px" role="img" aria-label="Fluxograma do algoritmo">
    <defs><marker id="${idSeta}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="fx-ponta"/></marker></defs>
    ${caminhos.join('')}${formas.join('')}${rotulos.join('')}
  </svg>`;
}

/** Realça palavras-chave do pseudo-código. */
export function realcarPseudo(pre) {
  const kws = ['INÍCIO', 'FIM SE', 'FIM ENQUANTO', 'FIM', 'LER', 'ESCREVER', 'SE', 'ENTÃO', 'SENÃO', 'ENQUANTO', 'FAZER', 'REPETIR', 'E', 'OU'];
  const linhas = pre.textContent.split('\n').map((l) => {
    const [codigo, ...coment] = l.split('//');
    let c = escapar(codigo);
    c = c.replace(new RegExp(`(^|[^\\wÀ-ú])(${kws.join('|')})(?=$|[^\\wÀ-ú])`, 'g'), '$1<span class="kw">$2</span>');
    return coment.length ? `${c}<span class="cm">//${escapar(coment.join('//'))}</span>` : c;
  });
  pre.innerHTML = linhas.join('\n');
}

/** Guarda/lê recordes no localStorage sem rebentar em modo privado. */
export const recordes = {
  ler(chave, def = 0) {
    try { return Number(localStorage.getItem(chave)) || def; } catch { return def; }
  },
  gravar(chave, v) {
    try { localStorage.setItem(chave, String(v)); } catch { /* ignorar */ }
  },
};
