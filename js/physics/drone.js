// =====================================================================
// Tópico 2: Drone a pairar (equilíbrio de forças e 2.ª lei de Newton)
// Funções puras: não tocam no DOM e podem ser testadas com `node --test`.
//
// Modelo:
//  - 4 rotores iguais. Cada um faz uma força T = k·ω² (para cima, no eixo do drone).
//  - Peso m·g para baixo. Arrasto vertical simples −b·v.
//  - Vento: força horizontal F_v. O drone inclina-se um ângulo φ para a
//    compensar (tan φ = F_v / (m·g)); só a componente vertical da tração,
//    4T·cos φ, ajuda a segurar o peso.
//  - Integração numérica pelo método de Euler (semi-implícito):
//        a = F / m ;  v ← v + a·Δt ;  y ← y + v·Δt
// =====================================================================

export const G = 9.81; // m/s²
export const K = 4.6e-6; // N·s²: constante de tração de um rotor (aproximação para um drone pequeno)
export const B = 0.5; // N·s/m: coeficiente de arrasto vertical (pequeno)
export const OMEGA_MAX = 2000; // rad/s (≈ 19 100 rpm): rotação máxima dos motores
export const DT = 1 / 60; // s: passo de tempo (um frame a 60 fps)
export const N_ROTORES = 4;

/** |v| e |a| abaixo destes valores contam como "parado". */
export const TOL_V = 0.05; // m/s
export const TOL_A = 0.05; // m/s²

export const LIMITES = {
  m: { min: 0.3, max: 5, unidade: 'kg', nome: 'Massa' },
  potencia: { min: 0, max: 100, unidade: '%', nome: 'Rotação dos motores' },
  vento: { min: 0, max: 10, unidade: 'N', nome: 'Vento' },
};

export function validarEntradas(p) {
  const erros = [];
  for (const [k, lim] of Object.entries(LIMITES)) {
    const v = p[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) erros.push(`${lim.nome}: indica um número.`);
    else if (v < lim.min || v > lim.max) erros.push(`${lim.nome} tem de estar entre ${lim.min.toLocaleString('pt-PT')} e ${lim.max} ${lim.unidade}.`);
  }
  return erros;
}

// ---- Conversões --------------------------------------------------------
export const radParaRpm = (w) => (w * 60) / (2 * Math.PI);
export const rpmParaRad = (rpm) => (rpm * 2 * Math.PI) / 60;
export const omegaDePotencia = (pct, omegaMax = OMEGA_MAX) => (pct / 100) * omegaMax;
export const potenciaDeOmega = (w, omegaMax = OMEGA_MAX) => (w / omegaMax) * 100;

// ---- Forças -------------------------------------------------------------
/** Força de um rotor: T = k·ω² */
export const tracaoRotor = (omega, k = K) => k * omega * omega;

/** Força dos 4 rotores juntos. */
export const tracaoTotal = (omega, k = K) => N_ROTORES * tracaoRotor(omega, k);

/** Peso: P = m·g */
export const peso = (m, g = G) => m * g;

/** Ângulo de inclinação para aguentar o vento: tan φ = F_v / (m·g)  (em radianos). */
export const inclinacao = (m, vento = 0, g = G) => Math.atan2(vento, m * g);

/** Força total que os rotores têm de fazer para pairar: √((mg)² + F_v²). */
export const forcaNecessaria = (m, vento = 0, g = G) => Math.hypot(m * g, vento);

/** Tração por rotor para pairar: T = m·g / 4 (sem vento). */
export const tracaoPairar = (m, vento = 0, g = G) => forcaNecessaria(m, vento, g) / N_ROTORES;

/** Rotação para pairar: ω = √(m·g / (4k)) (sem vento). */
export const omegaPairar = (m, vento = 0, k = K, g = G) => Math.sqrt(tracaoPairar(m, vento, g) / k);

/** Percentagem de ω_max para pairar. */
export const potenciaPairar = (m, vento = 0, k = K, g = G, omegaMax = OMEGA_MAX) =>
  potenciaDeOmega(omegaPairar(m, vento, k, g), omegaMax);

/**
 * Força resultante vertical: F = 4T·cos φ − m·g − b·v
 * p = { m, omega, vento?, k?, b?, g? }
 */
export function forcaVertical(p, v) {
  const { m, omega, vento = 0, k = K, b = B, g = G } = p;
  const phi = inclinacao(m, vento, g);
  return tracaoTotal(omega, k) * Math.cos(phi) - m * g - b * v;
}

/**
 * Um passo do método de Euler.
 * estado = { t, y, v } ; p = { m, omega, vento?, k?, b?, g?, teto? }
 * Devolve o novo estado, com a, F e informação sobre o chão.
 */
export function passoEuler(estado, p, dt = DT) {
  const F = forcaVertical(p, estado.v);
  const a = F / p.m; // 2.ª lei de Newton
  let v = estado.v + a * dt;
  let y = estado.y + v * dt;
  let noChao = false;
  let impacto = null; // velocidade com que bateu no chão (m/s, negativa)

  if (y <= 0) {
    if (v < 0 && estado.y > 0) impacto = v;
    y = 0;
    v = Math.max(v, 0); // o chão não deixa descer mais
    noChao = true;
  }
  if (p.teto !== undefined && y >= p.teto) {
    y = p.teto;
    v = Math.min(v, 0);
  }
  return { t: estado.t + dt, y, v, a, F, noChao, impacto };
}

/** Corre a simulação durante `duracao` segundos e devolve todos os estados. */
export function simular(p, estado0 = { t: 0, y: 5, v: 0 }, duracao = 5, dt = DT) {
  const estados = [{ ...estado0, a: 0, F: 0, noChao: estado0.y <= 0, impacto: null }];
  let e = estado0;
  const n = Math.round(duracao / dt);
  for (let i = 0; i < n; i++) {
    e = passoEuler(e, p, dt);
    estados.push(e);
  }
  return estados;
}

/** Estado do movimento em palavras. */
export function estadoMovimento(v, a, noChao = false) {
  if (noChao && v <= TOL_V && a <= TOL_A) return 'No chão';
  if (Math.abs(v) < TOL_V && Math.abs(a) < TOL_A) return 'A pairar';
  if (Math.abs(v) >= TOL_V) return v > 0 ? 'A subir' : 'A descer';
  return a > 0 ? 'A subir' : 'A descer';
}

/** Classifica um impacto no chão. */
export const LIMITE_ATERRAGEM = 2; // m/s
export const classificarImpacto = (vImpacto) =>
  Math.abs(vImpacto) <= LIMITE_ATERRAGEM ? 'Aterrou' : 'Caiu';

/** Velocidade terminal (quando F = 0 com arrasto). */
export function velocidadeTerminal(p) {
  const { m, omega, vento = 0, k = K, b = B, g = G } = p;
  return (tracaoTotal(omega, k) * Math.cos(inclinacao(m, vento, g)) - m * g) / b;
}

/** Resumo para mostrar e validar (sem simular no tempo). */
export function analisarDrone(p) {
  const { m, potencia, vento = 0 } = p;
  const omega = omegaDePotencia(potencia);
  const T = tracaoRotor(omega);
  const Ttot = tracaoTotal(omega);
  const phi = inclinacao(m, vento);
  const F0 = forcaVertical({ m, omega, vento }, 0);
  const a0 = F0 / m;
  return {
    omega,
    rpm: radParaRpm(omega),
    T,
    Ttot,
    peso: peso(m),
    phi,
    phiGraus: (phi * 180) / Math.PI,
    Fnecessaria: forcaNecessaria(m, vento),
    tracaoPairar: tracaoPairar(m, vento),
    omegaPairar: omegaPairar(m, vento),
    rpmPairar: radParaRpm(omegaPairar(m, vento)),
    potenciaPairar: potenciaPairar(m, vento),
    consegue: potenciaPairar(m, vento) <= 100,
    F0,
    a0,
    estado: estadoMovimento(0, a0),
    vTerminal: velocidadeTerminal({ m, omega, vento }),
  };
}

// ---------------------------------------------------------------------
// Exemplos de validação (o 1.º é o valor por defeito do simulador)
// ---------------------------------------------------------------------
export const EXEMPLOS = [
  {
    nome: 'Drone de 1,2 kg a pairar',
    valores: { m: 1.2, potencia: potenciaPairar(1.2, 0), vento: 0 },
    esperado: { estado: 'A pairar' },
    porque:
      'Com ω = ω_pairar, cada rotor faz T = mg/4 = 1,2 × 9,81 / 4 ≈ 2,943 N. Os 4 rotores somam 11,77 N, exatamente o peso, por isso F = 0, a = 0 e o drone fica parado.',
  },
  {
    nome: 'Motores a 60 %',
    valores: { m: 1.2, potencia: 60, vento: 0 },
    esperado: { estado: 'A subir' },
    porque:
      'A tração cresce com ω². Com 1,5× a rotação de pairar, a força fica 2,25× maior (26,5 N contra 11,8 N de peso) e sobra uma força para cima: a ≈ 12,3 m/s². Ele sobe e acelera até o arrasto equilibrar.',
  },
  {
    nome: 'Com vento lateral de 6 N',
    valores: { m: 2, potencia: potenciaPairar(2, 6), vento: 6 },
    esperado: { estado: 'A pairar' },
    porque:
      'O drone inclina-se φ = atan(6 / 19,62) ≈ 17° para compensar o vento. Os rotores têm de fazer √(19,62² + 6²) ≈ 20,5 N no total, mais do que o peso, porque parte da força vai para a horizontal.',
  },
];
