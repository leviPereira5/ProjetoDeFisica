import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  velocidadesAposColisao, analisarColisao, tempoAteChoque, kmhParaMs, msParaKmh, momento,
  energiaCinetica, sentido, distanciaTravagem, passoJogo, estadoInicial, correrJogo, travar,
  validarEntradas, paraSI, EXEMPLOS, COMPRIMENTO, DT, G, MU,
} from '../js/physics/colisao.js';

const perto = (a, b, tol = 1e-9, msg) =>
  assert.ok(Math.abs(a - b) <= tol, msg ?? `esperava ${b}, obtive ${a} (tol ${tol})`);

test('sanity-check: 1000 kg a +20 m/s contra 1500 kg a −10 m/s, e = 0 → ambos a +2 m/s', () => {
  const r = velocidadesAposColisao(1000, 20, 1500, -10, 0);
  perto(r.v1, 2);
  perto(r.v2, 2);
});

test('sanity-check: massas iguais e e = 1 → trocam de velocidades', () => {
  for (const [v1, v2] of [[15, -10], [30, 0], [20, 5], [-3, -12]]) {
    const r = velocidadesAposColisao(1200, v1, 1200, v2, 1);
    perto(r.v1, v2, 1e-12);
    perto(r.v2, v1, 1e-12);
  }
});

test('conservação do momento em vários casos (qualquer e)', () => {
  const casos = [
    [1000, 20, 1500, -10], [800, 30, 2500, 5], [3000, 10, 500, -25], [1200, 33.3, 1200, 33.2], [600, 5, 2900, -30],
  ];
  for (const [m1, v1, m2, v2] of casos) {
    for (const e of [0, 0.25, 0.5, 0.8, 1]) {
      const r = velocidadesAposColisao(m1, v1, m2, v2, e);
      perto(m1 * v1 + m2 * v2, m1 * r.v1 + m2 * r.v2, 1e-6, `momento m1=${m1} e=${e}`);
    }
  }
});

test('a energia cinética NUNCA aumenta numa colisão com e ≤ 1', () => {
  // varrimento sistemático
  for (const m1 of [500, 1000, 2000, 3000]) {
    for (const m2 of [500, 1500, 3000]) {
      for (const v1 of [-30, -5, 0, 10, 33]) {
        for (const v2 of [-33, -10, 0, 8, 30]) {
          if (v1 <= v2) continue; // só há choque se se aproximarem
          for (const e of [0, 0.3, 0.7, 1]) {
            const r = analisarColisao({ m1, v1, m2, v2, d: 10, e });
            assert.ok(r.kDepois <= r.kAntes + 1e-6, `energia aumentou: ${JSON.stringify({ m1, v1, m2, v2, e })}`);
            assert.ok(r.percPerdida >= -1e-9);
          }
        }
      }
    }
  }
});

test('elástico (e = 1) conserva a energia; perfeitamente inelástico (e = 0) ficam colados', () => {
  const el = analisarColisao({ m1: 900, v1: 25, m2: 1700, v2: -5, d: 20, e: 1 });
  perto(el.kDepois, el.kAntes, 1e-6);
  perto(el.percPerdida, 0, 1e-9);
  const ine = analisarColisao({ m1: 900, v1: 25, m2: 1700, v2: -5, d: 20, e: 0 });
  perto(ine.v1f, ine.v2f, 1e-12);
});

test('a velocidade relativa inverte-se e escala com e: v2\' − v1\' = e·(v1 − v2)', () => {
  for (const e of [0, 0.4, 1]) {
    const r = velocidadesAposColisao(1100, 18, 1900, -7, e);
    perto(r.v2 - r.v1, e * (18 - -7), 1e-9);
  }
});

test('tempo até ao choque: t = d / (v1 − v2), e sem choque quando não se aproximam', () => {
  perto(tempoAteChoque(50, 20, -10), 50 / 30);
  perto(tempoAteChoque(30, 25, 10), 2);
  assert.equal(tempoAteChoque(30, 10, 25), null, 'o da frente é mais rápido');
  assert.equal(tempoAteChoque(30, 10, 10), null, 'mesma velocidade: não divide por zero');
  assert.equal(tempoAteChoque(30, 0, 0), null, 'ambos parados');
  assert.equal(tempoAteChoque(30, -20, 5), null, 'afastam-se');
  const r = analisarColisao({ m1: 1000, v1: 0, m2: 1000, v2: 0, d: 20, e: 0.5 });
  assert.equal(r.ha, false);
});

test('caso-limite: um carro parado é atingido', () => {
  const r = analisarColisao({ m1: 1000, v1: 20, m2: 1000, v2: 0, d: 10, e: 1 });
  assert.equal(r.ha, true);
  perto(r.v1f, 0, 1e-12);
  perto(r.v2f, 20, 1e-12);
  assert.equal(r.sentido1, 'parado');
});

test('conversões km/h ↔ m/s', () => {
  perto(kmhParaMs(72), 20);
  perto(kmhParaMs(-36), -10);
  perto(msParaKmh(2), 7.2);
  perto(msParaKmh(kmhParaMs(123.4)), 123.4, 1e-12);
});

test('grandezas básicas e sentido', () => {
  perto(momento(1000, 20), 20000);
  perto(energiaCinetica(1000, 20), 200000);
  assert.equal(sentido(3), 'direita');
  assert.equal(sentido(-3), 'esquerda');
  assert.equal(sentido(0.05), 'parado');
  perto(distanciaTravagem(14), 196 / (2 * MU * G));
});

test('game loop: o choque é detetado no instante e posição certos', () => {
  for (const ex of EXEMPLOS) {
    const p = paraSI(ex.valores);
    const a = analisarColisao(p);
    const estados = correrJogo(p, a.tChoque + 1);
    const s = estados.find((q) => q.choque);
    assert.ok(s, `${ex.nome}: o jogo detetou o choque`);
    perto(s.choque.t, a.tChoque, 1e-9, `${ex.nome}: instante`);
    perto(s.choque.x, a.xChoque, 1e-9, `${ex.nome}: posição`);
    perto(s.choque.v1f, a.v1f, 1e-9);
    perto(s.choque.v2f, a.v2f, 1e-9);
  }
});

test('game loop: os carros nunca ficam sobrepostos', () => {
  for (const e of [0, 0.5, 1]) {
    const estados = correrJogo({ m1: 1000, v1: 30, m2: 1800, v2: -20, d: 15, e, travar: true }, 8);
    for (const s of estados) assert.ok(s.x2 - s.x1 >= COMPRIMENTO - 1e-9, `sobreposição com e=${e} em t=${s.t}`);
  }
});

test('game loop: sem choque quando o da frente é mais rápido', () => {
  const estados = correrJogo({ m1: 1000, v1: 10, m2: 1000, v2: 20, d: 10, e: 0.5 }, 10);
  assert.ok(estados.every((s) => !s.colidiu));
  const ult = estados.at(-1);
  perto(ult.x1, 10 * 10, 1e-6);
});

test('game loop: o momento conserva-se no instante do choque (sem travagem)', () => {
  const p = { m1: 1300, v1: 25, m2: 900, v2: -15, d: 12, e: 0.6 };
  const estados = correrJogo(p, 3);
  const depois = estados.find((s) => s.colidiu);
  perto(p.m1 * depois.v1 + p.m2 * depois.v2, p.m1 * p.v1 + p.m2 * p.v2, 1e-6);
});

test('travagem: abranda até parar e não inverte o sentido', () => {
  let v = 10;
  let x = 0;
  for (let i = 0; i < 600; i++) { v = travar(v, DT); x += v * DT; }
  assert.equal(v, 0);
  perto(x, distanciaTravagem(10), 0.1);
  assert.equal(travar(-0.01, DT), 0);
});

test('estado inicial respeita a distância d entre para-choques', () => {
  const s = estadoInicial({ v1: 1, v2: 0, d: 42 });
  perto(s.x2 - s.x1 - COMPRIMENTO, 42);
  const s1 = passoJogo(s, { m1: 1, m2: 1, e: 0 }, 0.5);
  perto(s1.x1, 0.5);
});

test('validação de entradas', () => {
  assert.deepEqual(validarEntradas(EXEMPLOS[0].valores), []);
  assert.equal(validarEntradas({ ...EXEMPLOS[0].valores, m1: -5 }).length, 1);
  assert.equal(validarEntradas({ ...EXEMPLOS[0].valores, e: 1.5 }).length, 1);
  assert.equal(validarEntradas({ ...EXEMPLOS[0].valores, d: 0 }).length, 1);
  assert.equal(validarEntradas({ ...EXEMPLOS[0].valores, v2: NaN }).length, 1);
});

test('os 3 exemplos de validação dão o resultado anunciado', () => {
  assert.equal(EXEMPLOS.length, 3);
  for (const ex of EXEMPLOS) {
    assert.deepEqual(validarEntradas(ex.valores), [], ex.nome);
    const r = analisarColisao(paraSI(ex.valores));
    assert.equal(r.ha, ex.esperado.ha, ex.nome);
    assert.equal(r.sentido1, ex.esperado.sentido1, ex.nome);
    assert.equal(r.sentido2, ex.esperado.sentido2, ex.nome);
    perto(r.pAntes, r.pDepois, 1e-6);
  }
  const r1 = analisarColisao(paraSI(EXEMPLOS[0].valores));
  perto(r1.v1f, 2, 1e-9);
  perto(r1.pAntes, 5000, 1e-6);
  perto(r1.percPerdida, 98.2, 0.05);
  const r2 = analisarColisao(paraSI(EXEMPLOS[1].valores));
  perto(r2.v1f, -10, 1e-9);
  perto(r2.v2f, 15, 1e-9);
  perto(r2.percPerdida, 0, 1e-9);
  const r3 = analisarColisao(paraSI(EXEMPLOS[2].valores));
  perto(r3.tChoque, 2, 1e-9);
  perto(r3.v1f, 12, 1e-9);
  perto(r3.v2f, 16.5, 1e-9);
  perto(r3.percPerdida, 16.5, 0.1);
});
