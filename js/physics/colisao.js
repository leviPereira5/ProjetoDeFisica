// =====================================================================
// Tópico 3: Colisão entre dois carros num videojogo
// (conservação do momento linear + coeficiente de restituição)
// Funções puras: não tocam no DOM e podem ser testadas com `node --test`.
//
// Movimento a 1 dimensão (os carros andam na mesma estrada, no eixo x).
// O carro 1 começa à esquerda e o carro 2 à direita. A distância d é o
// espaço livre entre o para-choques da frente do carro 1 e o de trás do carro 2.
// Velocidades com sinal: positivo = para a direita (→), negativo = para a esquerda (←).
// =====================================================================

export const G = 9.81; // m/s²
export const COMPRIMENTO = 4.5; // m: comprimento de cada carro
export const MU = 0.7; // atrito pneu–asfalto seco (para a travagem depois do choque)
export const DT = 1 / 60; // s: um frame do jogo
export const LIMIAR_PARADO = 0.5 / 3.6; // m/s (0,5 km/h): abaixo disto conta como "parado"

export const LIMITES = {
  m1: { min: 500, max: 3000, unidade: 'kg', nome: 'Massa do carro 1' },
  m2: { min: 500, max: 3000, unidade: 'kg', nome: 'Massa do carro 2' },
  v1: { min: -120, max: 120, unidade: 'km/h', nome: 'Velocidade do carro 1' },
  v2: { min: -120, max: 120, unidade: 'km/h', nome: 'Velocidade do carro 2' },
  d: { min: 5, max: 100, unidade: 'm', nome: 'Distância inicial' },
  e: { min: 0, max: 1, unidade: '', nome: 'Coeficiente de restituição' },
};

/** Valida as entradas da interface (velocidades em km/h). */
export function validarEntradas(p) {
  const erros = [];
  for (const [k, lim] of Object.entries(LIMITES)) {
    const v = p[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) erros.push(`${lim.nome}: indica um número.`);
    else if (v < lim.min || v > lim.max) erros.push(`${lim.nome} tem de estar entre ${lim.min} e ${lim.max}${lim.unidade ? ` ${lim.unidade}` : ''}.`);
  }
  return erros;
}

// ---- Conversões ---------------------------------------------------------
export const kmhParaMs = (v) => v / 3.6;
export const msParaKmh = (v) => v * 3.6;

// ---- Grandezas ----------------------------------------------------------
export const momento = (m, v) => m * v; // p = m·v
export const energiaCinetica = (m, v) => 0.5 * m * v * v; // K = ½·m·v²

/**
 * Velocidades depois do choque (fórmulas com restituição e):
 *   v1' = (m1·v1 + m2·v2 + m2·e·(v2 − v1)) / (m1 + m2)
 *   v2' = (m1·v1 + m2·v2 + m1·e·(v1 − v2)) / (m1 + m2)
 */
export function velocidadesAposColisao(m1, v1, m2, v2, e) {
  const M = m1 + m2;
  const p = m1 * v1 + m2 * v2;
  return {
    v1: (p + m2 * e * (v2 - v1)) / M,
    v2: (p + m1 * e * (v1 - v2)) / M,
  };
}

/** Tempo até ao choque: t = d / (v1 − v2). null se o carro de trás não alcançar o da frente. */
export function tempoAteChoque(d, v1, v2) {
  const vRel = v1 - v2; // velocidade de aproximação
  if (vRel <= 1e-12) return null; // não se aproximam: não há choque (e não se divide por zero)
  return d / vRel;
}

/** Sentido em palavras. */
export function sentido(v) {
  if (Math.abs(v) < LIMIAR_PARADO) return 'parado';
  return v > 0 ? 'direita' : 'esquerda';
}

/** Distância de travagem com atrito: v² / (2·μ·g). */
export const distanciaTravagem = (v, mu = MU, g = G) => (v * v) / (2 * mu * g);

/**
 * Análise completa (resolução analítica).
 * p = { m1, v1, m2, v2, d, e } com velocidades em m/s.
 */
export function analisarColisao(p, opcoes = {}) {
  const { m1, v1, m2, v2, d, e } = p;
  const { mu = MU, g = G } = opcoes;
  const t = tempoAteChoque(d, v1, v2);
  const pAntes = momento(m1, v1) + momento(m2, v2);
  const kAntes = energiaCinetica(m1, v1) + energiaCinetica(m2, v2);

  if (t === null) {
    return { ha: false, tChoque: null, pAntes, kAntes, vRel: v1 - v2 };
  }

  const depois = velocidadesAposColisao(m1, v1, m2, v2, e);
  const pDepois = momento(m1, depois.v1) + momento(m2, depois.v2);
  const kDepois = energiaCinetica(m1, depois.v1) + energiaCinetica(m2, depois.v2);
  const kPerdida = kAntes - kDepois;

  return {
    ha: true,
    vRel: v1 - v2,
    tChoque: t,
    xChoque: v1 * t, // quanto andou o para-choques da frente do carro 1 até ao choque
    v1f: depois.v1,
    v2f: depois.v2,
    pAntes,
    pDepois,
    kAntes,
    kDepois,
    kPerdida,
    percPerdida: kAntes > 0 ? (100 * kPerdida) / kAntes : 0,
    sentido1: sentido(depois.v1),
    sentido2: sentido(depois.v2),
    travagem1: distanciaTravagem(depois.v1, mu, g),
    travagem2: distanciaTravagem(depois.v2, mu, g),
  };
}

// ---------------------------------------------------------------------
// Game loop: é exatamente assim que um videojogo trata o choque.
// A cada frame: mover → detetar sobreposição → resolver.
// Posições = centro de cada carro.
// ---------------------------------------------------------------------
export function estadoInicial({ v1, v2, d }) {
  return {
    t: 0,
    x1: 0,
    x2: d + COMPRIMENTO, // espaço livre entre os carros = d
    v1,
    v2,
    colidiu: false,
    choque: null,
    novoChoque: false,
  };
}

/** Abranda uma velocidade por atrito durante dt, sem mudar de sentido. */
export function travar(v, dt, mu = MU, g = G) {
  const dv = mu * g * dt;
  if (Math.abs(v) <= dv) return 0;
  return v - Math.sign(v) * dv;
}

/**
 * Um frame do jogo.
 * p = { m1, m2, e, travar?: boolean, mu? } ; velocidades no estado em m/s.
 */
export function passoJogo(s, p, dt = DT) {
  let { x1, x2, v1, v2, colidiu, choque } = s;

  // Depois do choque, os carros travam (se a opção estiver ligada)
  if (colidiu && p.travar) {
    v1 = travar(v1, dt, p.mu);
    v2 = travar(v2, dt, p.mu);
  }

  // 1) Mover: x ← x + v·Δt
  x1 += v1 * dt;
  x2 += v2 * dt;

  // 2) Detetar: os carros sobrepõem-se?
  let novoChoque = false;
  const folga = x2 - x1 - COMPRIMENTO; // espaço livre entre os para-choques
  if (folga < 0 && v1 - v2 > 1e-9) {
    // Recuar para o instante exato do contacto (dentro deste frame)
    const tRecuo = -folga / (v1 - v2);
    x1 -= v1 * tRecuo;
    x2 -= v2 * tRecuo;
    // 3) Resolver: aplicar as fórmulas do momento + restituição
    const depois = velocidadesAposColisao(p.m1, v1, p.m2, v2, p.e);
    if (!choque) {
      choque = { t: s.t + dt - tRecuo, x: x1, xContacto: x1 + COMPRIMENTO / 2, v1, v2, v1f: depois.v1, v2f: depois.v2 };
    }
    v1 = depois.v1;
    v2 = depois.v2;
    // Completar o resto do frame com as novas velocidades
    x1 += v1 * tRecuo;
    x2 += v2 * tRecuo;
    colidiu = true;
    novoChoque = true;
  }
  return { t: s.t + dt, x1, x2, v1, v2, colidiu, choque, novoChoque };
}

/** Corre o game loop durante `duracao` segundos (para testes). */
export function correrJogo(p, duracao = 10, dt = DT) {
  let s = estadoInicial(p);
  const n = Math.round(duracao / dt);
  const estados = [s];
  for (let i = 0; i < n; i++) {
    s = passoJogo(s, p, dt);
    estados.push(s);
  }
  return estados;
}

// ---------------------------------------------------------------------
// Exemplos de validação (entradas como na interface: velocidades em km/h).
// O 1.º é também o valor por defeito do simulador.
// ---------------------------------------------------------------------
export const EXEMPLOS = [
  {
    nome: 'Frontal, ficam colados',
    valores: { m1: 1000, v1: 72, m2: 1500, v2: -36, d: 50, e: 0 },
    esperado: { ha: true, sentido1: 'direita', sentido2: 'direita' },
    porque:
      'Momento antes: 1000·20 + 1500·(−10) = 5000 kg·m/s. Colados, a massa é 2500 kg, por isso seguem os dois a 5000/2500 = +2 m/s. Perde-se quase toda a energia (≈ 98 %) em deformação.',
  },
  {
    nome: 'Elástico, massas iguais',
    valores: { m1: 1200, v1: 54, m2: 1200, v2: -36, d: 40, e: 1 },
    esperado: { ha: true, sentido1: 'esquerda', sentido2: 'direita' },
    porque:
      'Com massas iguais e e = 1 os carros trocam de velocidade: o 1 fica com −10 m/s e o 2 com +15 m/s. O momento e a energia cinética conservam-se (0 % de perda).',
  },
  {
    nome: 'Toque por trás',
    valores: { m1: 1000, v1: 90, m2: 2000, v2: 36, d: 30, e: 0.3 },
    esperado: { ha: true, sentido1: 'direita', sentido2: 'direita' },
    porque:
      'O carro de trás (25 m/s) alcança o da frente (10 m/s) em t = 30/15 = 2 s. Depois o da frente fica mais rápido (16,5 m/s contra 12 m/s), por isso afastam-se. O momento mantém-se e perde-se ≈ 17 % da energia.',
  },
];

/** Converte as entradas da interface (km/h) para SI (m/s). */
export function paraSI(valores) {
  return { ...valores, v1: kmhParaMs(valores.v1), v2: kmhParaMs(valores.v2) };
}
