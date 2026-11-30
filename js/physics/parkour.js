// =====================================================================
// Tópico 1: Parkour entre edifícios (lançamento oblíquo, sem resistência do ar)
// Funções puras: não tocam no DOM e podem ser testadas com `node --test`.
//
// Referencial: origem na base da parede do 1.º prédio, do lado do vão.
//   x → para a direita (para o 2.º prédio), y → para cima.
//   O praticante sai da borda do 1.º prédio em (0, h1).
//   O 2.º prédio começa em x = d e tem altura h2.
// =====================================================================

export const G = 9.81; // m/s²

/** Queda vertical (desde o ponto mais alto até ao telhado) acima da qual a aterragem é perigosa. */
export const LIMITE_QUEDA_SEGURA = 3.5; // m

export const LIMITES = {
  v0: { min: 1, max: 12, unidade: 'm/s', nome: 'Velocidade de salto' },
  angulo: { min: 0, max: 60, unidade: '°', nome: 'Ângulo' },
  h1: { min: 5, max: 40, unidade: 'm', nome: 'Altura do prédio de partida' },
  h2: { min: 5, max: 40, unidade: 'm', nome: 'Altura do prédio de chegada' },
  d: { min: 1, max: 8, unidade: 'm', nome: 'Distância entre prédios' },
};

/** Devolve uma lista de mensagens de erro (vazia se estiver tudo bem). */
export function validarEntradas(p) {
  const erros = [];
  for (const [k, lim] of Object.entries(LIMITES)) {
    const v = p[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      erros.push(`${lim.nome}: indica um número.`);
    } else if (v < lim.min || v > lim.max) {
      erros.push(`${lim.nome} tem de estar entre ${lim.min} e ${lim.max} ${lim.unidade}.`);
    }
  }
  return erros;
}

export const grausParaRad = (g) => (g * Math.PI) / 180;

/** Componentes da velocidade inicial. */
export function componentesVelocidade(v0, anguloGraus) {
  const th = grausParaRad(anguloGraus);
  return { vx: v0 * Math.cos(th), vy0: v0 * Math.sin(th) };
}

/** Posição no instante t: x(t) = v0·cosθ·t ; y(t) = h1 + v0·sinθ·t − ½·g·t². */
export function posicao(p, t, g = G) {
  const { vx, vy0 } = componentesVelocidade(p.v0, p.angulo);
  return { x: vx * t, y: p.h1 + vy0 * t - 0.5 * g * t * t };
}

/** Velocidade no instante t: vx constante ; vy = v0·sinθ − g·t. */
export function velocidade(p, t, g = G) {
  const { vx, vy0 } = componentesVelocidade(p.v0, p.angulo);
  const vy = vy0 - g * t;
  return { vx, vy, v: Math.hypot(vx, vy) };
}

/**
 * Instante (positivo, o "de descida") em que a altura vale `alvo`:
 * resolve h1 + vy0·t − ½·g·t² = alvo  ⇔  t = (vy0 + √(vy0² + 2g(h1 − alvo))) / g
 * Devolve null se nunca chegar a essa altura.
 */
export function instanteNaAltura(h1, vy0, alvo, g = G) {
  const disc = vy0 * vy0 + 2 * g * (h1 - alvo);
  if (disc < 0) return null;
  const t = (vy0 + Math.sqrt(disc)) / g;
  return t >= 0 ? t : null;
}

/**
 * Algoritmo principal.
 * p = { v0, angulo (graus), h1, h2, d }
 */
export function analisarSalto(p, g = G) {
  const { v0, angulo, h1, h2, d } = p;
  const { vx, vy0 } = componentesVelocidade(v0, angulo);

  // Altura máxima (se o salto for para cima; senão o ponto mais alto é a partida)
  const tHMax = vy0 > 0 ? vy0 / g : 0;
  const hMax = h1 + vy0 * tHMax - 0.5 * g * tHMax * tHMax;

  // Instante em que tocaria no chão (y = 0)
  const tChao = instanteNaAltura(h1, vy0, 0, g);

  let tipo; // 'chega' | 'parede' | 'chao'
  let tBorda = null; // instante em que passa na vertical da borda do 2.º prédio
  let yBorda = null; // altura nesse instante
  let tVoo;
  let xFinal;
  let yFinal;

  if (vx <= 1e-9) {
    // Não avança na horizontal: nunca alcança o outro prédio (evita dividir por zero)
    tipo = 'chao';
    tVoo = tChao;
    xFinal = 0;
    yFinal = 0;
  } else {
    tBorda = d / vx; // 1) t_d = d / (v0·cosθ)
    yBorda = h1 + vy0 * tBorda - 0.5 * g * tBorda * tBorda; // 2) y(t_d)

    if (yBorda >= h2) {
      // 3) Chega: aterra no telhado do 2.º prédio (raiz positiva de y(t) = h2)
      tipo = 'chega';
      tVoo = instanteNaAltura(h1, vy0, h2, g);
      xFinal = vx * tVoo;
      yFinal = h2;
    } else if (yBorda > 0) {
      // 4a) Passa abaixo da borda: bate na parede do 2.º prédio
      tipo = 'parede';
      tVoo = tBorda;
      xFinal = d;
      yFinal = yBorda;
    } else {
      // 4b) Nem chega à parede: cai entre os prédios
      tipo = 'chao';
      tVoo = tChao;
      xFinal = vx * tChao;
      yFinal = 0;
    }
  }

  const vyFinal = vy0 - g * tVoo;
  const vImpacto = Math.hypot(vx, vyFinal);
  const chega = tipo === 'chega';
  const quedaVertical = hMax - yFinal;

  return {
    chega,
    tipo,
    vx,
    vy0,
    tBorda,
    yBorda,
    tHMax,
    hMax,
    tVoo,
    xFinal,
    yFinal,
    vyFinal,
    vImpacto,
    quedaVertical,
    perigosa: chega && quedaVertical > LIMITE_QUEDA_SEGURA,
    // Quanto lhe faltou (em altura) para passar a borda; null se chegou
    faltaAltura: chega ? null : yBorda === null ? h2 : h2 - Math.max(yBorda, 0),
    // Quanto lhe faltou na horizontal (só se caiu antes da parede)
    faltaDistancia: tipo === 'chao' ? d - xFinal : null,
    // Distância que percorre no telhado depois da borda
    distanciaNoTelhado: chega ? xFinal - d : null,
  };
}

/** Pontos da trajetória (para desenhar ou testar). */
export function trajetoria(p, analise = analisarSalto(p), passos = 120, g = G) {
  const pts = [];
  for (let i = 0; i <= passos; i++) {
    const t = (analise.tVoo * i) / passos;
    pts.push({ t, ...posicao(p, t, g) });
  }
  return pts;
}

// ---------------------------------------------------------------------
// Exemplos de validação (o 1.º é também o valor por defeito do simulador).
// O resultado de cada um é calculado por analisarSalto() na página e
// verificado em tests/parkour.test.js.
// ---------------------------------------------------------------------
export const EXEMPLOS = [
  {
    nome: 'Salto clássico',
    valores: { v0: 7, angulo: 30, h1: 20, h2: 18, d: 4 },
    esperado: { tipo: 'chega', perigosa: false },
    porque:
      'Passa a borda com folga e desce só 2 m. A velocidade de impacto (≈ 9,4 m/s) é maior do que v₀ porque desceu, e bate certo com a conservação da energia: v² = v₀² + 2g(h₁ − h₂).',
  },
  {
    nome: 'Prédios iguais, salto horizontal',
    valores: { v0: 6, angulo: 0, h1: 15, h2: 15, d: 3 },
    esperado: { tipo: 'parede', perigosa: false },
    porque:
      'Com θ = 0 não há velocidade vertical inicial e a gravidade puxa-o logo para baixo: em t = 0,5 s desce ½gt² ≈ 1,23 m. Num prédio da mesma altura, nunca chega à borda.',
  },
  {
    nome: 'Para um prédio 10 m mais baixo',
    valores: { v0: 5, angulo: 0, h1: 25, h2: 15, d: 5 },
    esperado: { tipo: 'chega', perigosa: true },
    porque:
      'Chega ao outro telhado, mas cai 10 m. Bate a ≈ 14,9 m/s (≈ 54 km/h), o mesmo que uma queda livre de 10 m somada aos 5 m/s horizontais, por isso o algoritmo assinala aterragem perigosa.',
  },
];
