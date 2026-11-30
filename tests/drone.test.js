import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  G, K, B, DT, OMEGA_MAX, tracaoRotor, tracaoTotal, tracaoPairar, omegaPairar, potenciaPairar,
  forcaVertical, passoEuler, simular, estadoMovimento, inclinacao, forcaNecessaria,
  radParaRpm, rpmParaRad, analisarDrone, validarEntradas, velocidadeTerminal, classificarImpacto,
  omegaDePotencia, EXEMPLOS, LIMITES,
} from '../js/physics/drone.js';

const perto = (a, b, tol = 1e-9, msg) =>
  assert.ok(Math.abs(a - b) <= tol, msg ?? `esperava ${b}, obtive ${a} (tol ${tol})`);

test('sanity-check: m = 1,2 kg → T_pairar ≈ 2,943 N por rotor', () => {
  perto(tracaoPairar(1.2), (1.2 * 9.81) / 4);
  perto(tracaoPairar(1.2), 2.943, 1e-3);
});

test('ω_pairar = √(mg / 4k) e com essa rotação a tração total iguala o peso', () => {
  for (const m of [0.3, 1.2, 2.5, 5]) {
    const w = omegaPairar(m);
    perto(w, Math.sqrt((m * G) / (4 * K)), 1e-9);
    perto(tracaoTotal(w), m * G, 1e-9);
    perto(tracaoRotor(w), tracaoPairar(m), 1e-12);
  }
});

test('a rotação máxima chega para pairar com a massa máxima e o vento máximo', () => {
  assert.ok(potenciaPairar(LIMITES.m.max, LIMITES.vento.max) < 100);
});

test('T = k·ω² (dobrar ω quadruplica a força)', () => {
  perto(tracaoRotor(1000), K * 1e6);
  perto(tracaoRotor(2000) / tracaoRotor(1000), 4);
});

test('conversões rpm ↔ rad/s', () => {
  perto(radParaRpm(2 * Math.PI), 60);
  perto(rpmParaRad(60), 2 * Math.PI);
  perto(rpmParaRad(radParaRpm(1234.5)), 1234.5);
});

test('Euler: com ω = ω_pairar e v = 0 o drone fica exatamente parado', () => {
  const p = { m: 1.2, omega: omegaPairar(1.2) };
  const estados = simular(p, { t: 0, y: 5, v: 0 }, 10);
  const ultimo = estados.at(-1);
  perto(ultimo.y, 5, 1e-6);
  perto(ultimo.v, 0, 1e-6);
  assert.equal(estadoMovimento(ultimo.v, ultimo.a), 'A pairar');
});

test('Euler: um passo segue v ← v + a·Δt e y ← y + v·Δt', () => {
  const p = { m: 1.2, omega: 1200 };
  const e0 = { t: 0, y: 5, v: 1 };
  const F = tracaoTotal(1200) - 1.2 * G - B * 1;
  const a = F / 1.2;
  const e1 = passoEuler(e0, p, DT);
  perto(e1.a, a, 1e-12);
  perto(e1.v, 1 + a * DT, 1e-12);
  perto(e1.y, 5 + (1 + a * DT) * DT, 1e-12);
  perto(e1.t, DT, 1e-15);
});

test('mais rotação do que ω_pairar → sobe; menos → desce', () => {
  const m = 1.2;
  const wp = omegaPairar(m);
  assert.equal(estadoMovimento(0, forcaVertical({ m, omega: wp * 1.1 }, 0) / m), 'A subir');
  assert.equal(estadoMovimento(0, forcaVertical({ m, omega: wp * 0.9 }, 0) / m), 'A descer');
  const sobe = simular({ m, omega: wp * 1.2 }, { t: 0, y: 5, v: 0 }, 2);
  assert.ok(sobe.at(-1).y > 5);
  const desce = simular({ m, omega: wp * 0.8 }, { t: 0, y: 5, v: 0 }, 1);
  assert.ok(desce.at(-1).y < 5);
});

test('motores desligados: começa em queda livre (a = −g)', () => {
  const e = passoEuler({ t: 0, y: 10, v: 0 }, { m: 1, omega: 0 });
  perto(e.a, -G, 1e-12);
});

test('com arrasto, a velocidade tende para a velocidade terminal', () => {
  const p = { m: 1.2, omega: omegaDePotencia(60) };
  const vt = velocidadeTerminal(p);
  const est = simular({ ...p }, { t: 0, y: 0.01, v: 0 }, 30);
  perto(est.at(-1).v, vt, 1e-3);
  perto(est.at(-1).a, 0, 1e-3);
});

test('o chão segura o drone e regista o impacto', () => {
  const est = simular({ m: 1, omega: 0 }, { t: 0, y: 2, v: 0 }, 3);
  const comImpacto = est.filter((e) => e.impacto !== null);
  assert.equal(comImpacto.length, 1, 'só um impacto');
  assert.ok(comImpacto[0].impacto < -2);
  assert.equal(classificarImpacto(comImpacto[0].impacto), 'Caiu');
  assert.equal(classificarImpacto(-1.5), 'Aterrou');
  const fim = est.at(-1);
  assert.equal(fim.y, 0);
  assert.equal(fim.v, 0);
  assert.equal(estadoMovimento(fim.v, fim.a, fim.noChao), 'No chão');
  assert.ok(est.every((e) => e.y >= 0), 'nunca atravessa o chão');
});

test('teto da simulação: não sobe acima do limite', () => {
  const est = simular({ m: 0.5, omega: OMEGA_MAX, teto: 20 }, { t: 0, y: 5, v: 0 }, 10);
  assert.ok(est.every((e) => e.y <= 20));
});

test('vento: tan φ = F_v / (mg) e força necessária = √((mg)² + F_v²)', () => {
  const m = 2;
  const Fv = 6;
  perto(Math.tan(inclinacao(m, Fv)), Fv / (m * G));
  perto(forcaNecessaria(m, Fv), Math.sqrt((m * G) ** 2 + Fv ** 2));
  // A pairar com vento, a componente vertical da tração iguala o peso
  const w = omegaPairar(m, Fv);
  perto(forcaVertical({ m, omega: w, vento: Fv }, 0), 0, 1e-9);
  // Com vento, a rotação de pairar sem vento já não chega: desce
  assert.ok(forcaVertical({ m, omega: omegaPairar(m, 0), vento: Fv }, 0) < 0);
  assert.equal(inclinacao(m, 0), 0);
});

test('validação de entradas', () => {
  assert.deepEqual(validarEntradas({ m: 1.2, potencia: 50, vento: 0 }), []);
  assert.equal(validarEntradas({ m: 0, potencia: 50, vento: 0 }).length, 1);
  assert.equal(validarEntradas({ m: -1, potencia: 50, vento: 0 }).length, 1);
  assert.equal(validarEntradas({ m: 1, potencia: 120, vento: 0 }).length, 1);
  assert.equal(validarEntradas({ m: 1, potencia: 50, vento: NaN }).length, 1);
});

test('os 3 exemplos de validação dão o resultado anunciado', () => {
  assert.equal(EXEMPLOS.length, 3);
  for (const ex of EXEMPLOS) {
    assert.deepEqual(validarEntradas(ex.valores), [], ex.nome);
    const r = analisarDrone(ex.valores);
    assert.equal(r.estado, ex.esperado.estado, ex.nome);
  }
  // Números citados nos textos
  const r1 = analisarDrone(EXEMPLOS[0].valores);
  perto(r1.T, 2.943, 1e-3);
  perto(r1.Ttot, 11.772, 1e-3);
  const r2 = analisarDrone(EXEMPLOS[1].valores);
  perto(r2.a0, 12.27, 0.01);
  perto(r2.Ttot / r2.peso, 2.25, 0.01);
  const r3 = analisarDrone(EXEMPLOS[2].valores);
  perto(r3.phiGraus, 17, 0.1);
  perto(r3.Fnecessaria, 20.5, 0.05);
});
