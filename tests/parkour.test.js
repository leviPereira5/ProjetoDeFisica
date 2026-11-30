import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  G, analisarSalto, posicao, velocidade, componentesVelocidade, instanteNaAltura,
  validarEntradas, trajetoria, EXEMPLOS, LIMITE_QUEDA_SEGURA,
} from '../js/physics/parkour.js';

const perto = (a, b, tol = 1e-6, msg) =>
  assert.ok(Math.abs(a - b) <= tol, msg ?? `esperava ${b}, obtive ${a} (tol ${tol})`);

test('componentes da velocidade', () => {
  const { vx, vy0 } = componentesVelocidade(10, 30);
  perto(vx, 10 * Math.cos(Math.PI / 6));
  perto(vy0, 5);
  const h = componentesVelocidade(8, 0);
  perto(h.vx, 8);
  perto(h.vy0, 0);
});

test('sanity-check: θ = 0 e h1 = h2 NUNCA chega (cai sempre um pouco)', () => {
  for (const v0 of [1, 3, 6, 9, 12]) {
    for (const d of [1, 2.5, 4, 8]) {
      for (const h of [5, 15, 40]) {
        const r = analisarSalto({ v0, angulo: 0, h1: h, h2: h, d });
        assert.equal(r.chega, false, `v0=${v0}, d=${d}, h=${h} não devia chegar`);
        assert.ok(r.yBorda < h, 'passa abaixo da borda');
        if (r.tipo === 'parede') perto(r.faltaAltura, 0.5 * G * (d / v0) ** 2, 1e-9);
        else assert.equal(r.tipo, 'chao'); // tão lento que cai antes de chegar à parede
      }
    }
  }
});

test('exemplo 1 (salto clássico): valores numéricos', () => {
  const r = analisarSalto({ v0: 7, angulo: 30, h1: 20, h2: 18, d: 4 });
  assert.equal(r.tipo, 'chega');
  perto(r.vx, 6.0622, 1e-4);
  perto(r.vy0, 3.5, 1e-9);
  perto(r.tBorda, 0.6598, 1e-4);
  perto(r.yBorda, 20.1741, 1e-3);
  perto(r.hMax, 20 + 3.5 ** 2 / (2 * G), 1e-9);
  perto(r.tVoo, 1.0880, 1e-3);
  perto(r.xFinal, 6.596, 1e-2);
  perto(r.vImpacto, 9.394, 1e-2);
  assert.equal(r.perigosa, false);
});

test('conservação da energia: v_impacto² = v0² + 2g(h1 − y_final)', () => {
  const casos = [
    { v0: 7, angulo: 30, h1: 20, h2: 18, d: 4 },
    { v0: 12, angulo: 45, h1: 10, h2: 12, d: 8 },
    { v0: 3, angulo: 10, h1: 30, h2: 30, d: 5 },
    { v0: 1, angulo: 60, h1: 5, h2: 40, d: 1 },
    { v0: 9, angulo: 20, h1: 40, h2: 5, d: 2 },
  ];
  for (const p of casos) {
    const r = analisarSalto(p);
    perto(r.vImpacto ** 2, p.v0 ** 2 + 2 * G * (p.h1 - r.yFinal), 1e-6, `energia em ${JSON.stringify(p)}`);
  }
});

test('a posição final calculada pertence mesmo à trajetória', () => {
  const p = { v0: 8, angulo: 25, h1: 12, h2: 10, d: 5 };
  const r = analisarSalto(p);
  const pos = posicao(p, r.tVoo);
  perto(pos.x, r.xFinal, 1e-9);
  perto(pos.y, r.yFinal, 1e-9);
  const v = velocidade(p, r.tVoo);
  perto(v.v, r.vImpacto, 1e-9);
});

test('ângulo 0: altura máxima é a do prédio de partida', () => {
  const r = analisarSalto({ v0: 5, angulo: 0, h1: 25, h2: 15, d: 5 });
  perto(r.hMax, 25);
  perto(r.tHMax, 0);
});

test('prédio de chegada muito alto: bate na parede e mostra quanto faltou', () => {
  const r = analisarSalto({ v0: 6, angulo: 30, h1: 10, h2: 15, d: 4 });
  assert.equal(r.tipo, 'parede');
  assert.ok(r.faltaAltura > 0);
  perto(r.xFinal, 4);
});

test('velocidade muito baixa: cai entre os prédios (antes da parede)', () => {
  const r = analisarSalto({ v0: 1, angulo: 0, h1: 5, h2: 5, d: 8 });
  assert.equal(r.tipo, 'chao');
  assert.ok(r.xFinal < 8);
  perto(r.faltaDistancia, 8 - r.xFinal);
  perto(r.yFinal, 0);
});

test('caso-limite v0 = 0: não divide por zero e cai', () => {
  const r = analisarSalto({ v0: 0, angulo: 30, h1: 10, h2: 10, d: 3 });
  assert.equal(r.chega, false);
  assert.equal(r.tipo, 'chao');
  assert.ok(Number.isFinite(r.tVoo));
  perto(r.tVoo, Math.sqrt((2 * 10) / G));
});

test('aterragem perigosa quando a queda vertical passa o limite', () => {
  const r = analisarSalto({ v0: 5, angulo: 0, h1: 25, h2: 15, d: 5 });
  assert.equal(r.chega, true);
  assert.ok(r.quedaVertical > LIMITE_QUEDA_SEGURA);
  assert.equal(r.perigosa, true);
});

test('instanteNaAltura devolve null se a altura for inalcançável', () => {
  assert.equal(instanteNaAltura(10, 2, 50), null);
});

test('trajetória começa na borda e termina no ponto final', () => {
  const p = EXEMPLOS[0].valores;
  const r = analisarSalto(p);
  const pts = trajetoria(p, r, 50);
  perto(pts[0].x, 0);
  perto(pts[0].y, p.h1);
  perto(pts.at(-1).x, r.xFinal, 1e-9);
  perto(pts.at(-1).y, r.yFinal, 1e-9);
});

test('validação de entradas', () => {
  assert.deepEqual(validarEntradas(EXEMPLOS[0].valores), []);
  assert.equal(validarEntradas({ v0: -2, angulo: 30, h1: 20, h2: 18, d: 4 }).length, 1);
  assert.equal(validarEntradas({ v0: 7, angulo: 30, h1: 20, h2: 18, d: 0 }).length, 1);
  assert.equal(validarEntradas({ v0: NaN, angulo: 30, h1: 20, h2: 18, d: 4 }).length, 1);
  assert.equal(validarEntradas({}).length, 5);
});

test('os 3 exemplos de validação dão o resultado anunciado na tabela', () => {
  assert.equal(EXEMPLOS.length, 3);
  for (const ex of EXEMPLOS) {
    assert.deepEqual(validarEntradas(ex.valores), [], `${ex.nome}: entradas válidas`);
    const r = analisarSalto(ex.valores);
    assert.equal(r.tipo, ex.esperado.tipo, ex.nome);
    assert.equal(r.perigosa, ex.esperado.perigosa, ex.nome);
  }
  // Os números citados no texto "porquê" também batem certo
  perto(analisarSalto(EXEMPLOS[0].valores).vImpacto, 9.4, 0.05);
  perto(analisarSalto(EXEMPLOS[1].valores).faltaAltura, 1.23, 0.01);
  perto(analisarSalto(EXEMPLOS[2].valores).vImpacto, 14.9, 0.05);
});
