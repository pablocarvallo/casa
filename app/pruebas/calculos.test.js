// Pruebas de los cálculos de Casa. Correr con: TZ=America/Santiago node --test app/pruebas/*.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculos.js';

const ciclos = () => JSON.parse(JSON.stringify(C.PLANTILLAS['ciclos.json']));
const rutinas = () => JSON.parse(JSON.stringify(C.PLANTILLAS['rutinas.json']));

// ---- Lógica de la app Cepillos, copiada sin cambios (repo pablocarvallo/cepillos), para comparar ----
const V = (() => {
  var WASH_HOURS = [7, 13, 21], OFFICE_WASH = 1, OFFICE_DAYS = [1, 2, 4];
  var BRUSHES = { casa: { cap: 180, maxDays: 70 }, oficina: { cap: 180, maxDays: 365 } };
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function utc(k) { var p = k.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function diff(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function addDays(k, n) { var d = new Date(utc(k) + n * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function dow(k) { return new Date(utc(k)).getUTCDay(); }
  function isOffice(k) { return OFFICE_DAYS.indexOf(dow(k)) >= 0; }
  function washes(k, brush, upTo) { var n = 0, ofi = isOffice(k); for (var i = 0; i < WASH_HOURS.length; i++) { if (upTo != null && WASH_HOURS[i] > upTo) continue; if ((brush === 'oficina') === (ofi && i === OFFICE_WASH)) n++; } return n; }
  function worn(brush, start, today, hour) { var n = 0, k = start; while (k < today) { n += washes(k, brush, null); k = addDays(k, 1); } if (start <= today) n += washes(today, brush, hour); return n; }
  function washDue(brush, start) { var cap = BRUSHES[brush].cap, n = 0, k = start; for (var i = 0; i < 4000; i++) { n += washes(k, brush, null); if (n >= cap) return k; k = addDays(k, 1); } return k; }
  function timeDue(brush, start) { return addDays(start, BRUSHES[brush].maxDays - 1); }
  function dueDate(brush, start) { var a = washDue(brush, start), b = timeDue(brush, start); return a < b ? a : b; }
  function stats(brush, date, today, hour) {
    var cap = BRUSHES[brush].cap, done = worn(brush, date, today, hour), due = dueDate(brush, date), md = BRUSHES[brush].maxDays;
    var days = Math.max(0, diff(date, today)) + hour / 24;
    return { done, due, left: diff(today, due), frac: Math.max(0, Math.min(1, Math.max(done / cap, days / md))) };
  }
  return { stats, addDays };
})();

test('Cepillos: mismos lavados, fecha de cambio y desgaste que la app Cepillos', () => {
  const c = ciclos();
  const cep = C.ciclo(c, 'cepillos');
  for (let i = 0; i < 60; i++) {
    const inicio = V.addDays('2026-09-01', i * 3);
    cep.registros = [{ id: 'a', cepillo: 'casa', fecha: inicio }, { id: 'b', cepillo: 'oficina', fecha: inicio }];
    for (const hoy of [inicio, V.addDays(inicio, 9), V.addDays(inicio, 40), V.addDays(inicio, 80)]) {
      for (const hora of [6, 12.5, 22]) {
        const e = C.estadoCepillos(cep, hoy, hora);
        for (const b of ['casa', 'oficina']) {
          const v = V.stats(b, inicio, hoy, hora), n = e.por[b];
          assert.deepEqual([n.hechos, n.cambio, n.quedan, n.avance.toFixed(6)], [v.done, v.due, v.left, v.frac.toFixed(6)], `${b} desde ${inicio}, hoy ${hoy} ${hora} h`);
        }
      }
    }
  }
});

test('Filtro de agua: 3 meses calendario, con fin de mes', () => {
  const c = C.ciclo(ciclos(), 'agua');
  c.registros = [{ id: 'x', fecha: '2026-08-31' }, { id: 'y', fecha: '2026-05-31' }];
  const e = C.estadoAgua(c, '2026-11-20');
  assert.equal(e.actual.id, 'x');
  assert.equal(e.cambio, '2026-11-30');
  assert.equal(e.quedan, 10);
});

test('Gas: promedio de los balones cerrados, días en uso y reserva más antigua primero', () => {
  const c = C.ciclo(ciclos(), 'gas');
  c.registros = [
    { id: 'a', compra: null, apertura: '2026-06-01', cierre: '2026-07-21', kg: 45, precio: 60000 },
    { id: 'b', compra: null, apertura: '2026-07-21', cierre: '2026-09-19', kg: 45, precio: 66000 },
    { id: 'c', compra: null, apertura: '2026-09-19', cierre: null, kg: 45, precio: null },
    { id: 'r2', compra: '2026-11-10', apertura: null, cierre: null, kg: 45, precio: null },
    { id: 'r1', compra: '2026-10-30', apertura: null, cierre: null, kg: 45, precio: null },
  ];
  const e = C.estadoGas(c, '2026-11-24');
  assert.equal(e.promedio, 55);          // 50 y 60 días
  assert.equal(e.enUso, 66);
  assert.equal(e.quedan, -11);
  assert.equal(e.reservas[0].id, 'r1');
  assert.equal(e.porBalon, 63000);
  assert.equal(Math.round(e.porDia), 1145);
  assert.deepEqual(e.historial.map((t) => t.id), ['r2', 'r1', 'c', 'b', 'a']);
});

test('Cápsula: tomar, quitar, frasco nuevo sumando las que quedan, y el último día con cápsula', () => {
  let d = ciclos();
  d = C.aplicar('ciclos.json', d, { id: '1', tipo: 'frasco', cantidad: 30, sumarQuedan: false, momento: '2026-11-01T12:00:00.000Z' });
  d = C.aplicar('ciclos.json', d, { id: '2', tipo: 'tomar', dia: '2026-11-24', momento: new Date(2026, 10, 24, 8, 0).toISOString() });
  d = C.aplicar('ciclos.json', d, { id: '3', tipo: 'tomar', dia: '2026-11-24', momento: new Date(2026, 10, 24, 9, 0).toISOString() });
  let e = C.estadoCapsula(C.ciclo(d, 'capsula'), '2026-11-24');
  assert.deepEqual([e.quedan, e.tomoHoy, e.ultimo], [29, true, '2026-12-23']);
  d = C.aplicar('ciclos.json', d, { id: '4', tipo: 'corregir', cantidad: 11 });
  e = C.estadoCapsula(C.ciclo(d, 'capsula'), '2026-11-24');
  assert.equal(e.nivel, 'aviso');
  d = C.aplicar('ciclos.json', d, { id: '5', tipo: 'quitarToma', dia: '2026-11-24' });
  e = C.estadoCapsula(C.ciclo(d, 'capsula'), '2026-11-24');
  assert.deepEqual([e.quedan, e.tomoHoy, e.ultimo], [12, false, '2026-12-05']);
  d = C.aplicar('ciclos.json', d, { id: '6', tipo: 'frasco', cantidad: 60, sumarQuedan: true, momento: '2026-11-24T15:00:00.000Z' });
  const c = C.ciclo(d, 'capsula');
  assert.deepEqual([c.frasco.total, c.frasco.quedan, c.historial[0].quedaron], [72, 72, 12]);
});

test('Un mismo cambio aplicado dos veces no se repite', () => {
  let d = ciclos();
  d = C.aplicar('ciclos.json', d, { id: 'f', tipo: 'frasco', cantidad: 30, sumarQuedan: false, momento: 'x' });
  const t = { id: 't1', tipo: 'tomar', dia: '2026-11-23', momento: new Date(2026, 10, 23, 12).toISOString() };
  d = C.aplicar('ciclos.json', d, t);
  d = C.aplicar('ciclos.json', d, t);
  assert.equal(C.ciclo(d, 'capsula').frasco.quedan, 29);
  assert.ok(d.ultimos_cambios.includes('t1'));
});

test('Sábanas: miércoles alternados desde el 7 oct 2026 y atrasados', () => {
  let r = rutinas();
  assert.equal(C.turnoDe(r.sabanas, '2026-10-07'), 'Piti');
  assert.equal(C.turnoDe(r.sabanas, '2026-11-25'), 'Emi');
  let e = C.estadoSabanas(r.sabanas, '2026-11-24');
  assert.equal(e.atrasados.length, 7);   // 7 oct a 18 nov sin marcar
  r = C.aplicar('rutinas.json', r, { id: 'h', tipo: 'sabanasHasta', hasta: '2026-11-18' });
  e = C.estadoSabanas(r.sabanas, '2026-11-24');
  assert.deepEqual([e.atrasado, e.proximo, e.turno, e.esManana, e.mananaPendiente], [false, '2026-11-25', 'Emi', true, true]);
  r = C.aplicar('rutinas.json', r, { id: 'm', tipo: 'sabanas', fecha: '2026-11-25', hecho: true });
  e = C.estadoSabanas(r.sabanas, '2026-11-25');
  assert.deepEqual([e.proximo, e.turno, e.hoyPendiente], ['2026-12-02', 'Piti', false]);
});

test('Avisos de hoy, del más urgente al menos', () => {
  const d = ciclos(), r = rutinas();
  C.ciclo(d, 'agua').registros = [{ id: 'f', fecha: '2026-08-28' }];      // cambio el 28 nov: faltan 4 días
  C.ciclo(d, 'capsula').frasco = { total: 60, base: 60, quedan: 4, inicio: 'x', pedida: null };
  r.sabanas.hechos = [];
  const a = C.avisosDeHoy(d, r, '2026-11-24', 10);
  assert.deepEqual(a.map((x) => x.texto), [
    'Quedan 4 cápsulas: manda a hacer la receta',
    'Al filtro de agua le faltan 4 días para el cambio',
    '7 cambios de sábanas sin marcar, desde el 7 oct',
    'Falta la cápsula de hoy',
    'Mañana toca cambiar sábanas: Emi',
  ]);
});

test('Respaldos de las apps antiguas', () => {
  const g = C.leerRespaldo('[{"id":"t1","bought":null,"open":"2026-10-01","close":null,"kg":45,"price":null},{"id":"t2","bought":"2026-11-02","open":null,"close":null,"kg":null,"price":25000}]');
  assert.equal(g.app, 'gas');
  assert.deepEqual(g.cambio.registros[1], { id: 't2', compra: '2026-11-02', apertura: null, cierre: null, kg: null, precio: 25000 });
  const a = C.leerRespaldo('{"app":"filtro-agua","version":1,"filtros":[{"id":"f1","date":"2026-09-02"}]}');
  assert.deepEqual(a.cambio, { tipo: 'reemplazar', ciclo: 'agua', registros: [{ id: 'f1', fecha: '2026-09-02' }] });
  const c = C.leerRespaldo('{"app":"cepillos","version":1,"registros":[{"id":"c1","b":"oficina","date":"2026-11-16"}]}');
  assert.deepEqual(c.cambio.registros, [{ id: 'c1', cepillo: 'oficina', fecha: '2026-11-16' }]);
  assert.equal(C.leerRespaldo('{"v":1,"cases":[{"id":"g1"}],"items":[]}').app, 'maletas');
  assert.ok(C.leerRespaldo('hola').error);
  assert.ok(C.leerRespaldo('{"otra":1}').error);
});

test('Pilas del calefón: 6 meses desde que se pusieron, repuestos y duración ajustable', () => {
  let d = ciclos();
  assert.deepEqual(C.estadoPilas(C.ciclo(d, 'pilas'), '2026-12-10').actual, null);
  d = C.aplicar('ciclos.json', d, { id: '1', tipo: 'guardar', ciclo: 'pilas', registros: [{ id: 'p1', compra: '2026-06-05', puesta: '2026-06-05', cantidad: 2, marca: null, precio: null }] });
  d = C.aplicar('ciclos.json', d, { id: '2', tipo: 'guardar', ciclo: 'pilas', registros: [{ id: 'p2', compra: '2026-12-01', puesta: '2026-12-01', cantidad: 2, marca: 'Duracell', precio: 5990 }] });
  let e = C.estadoPilas(C.ciclo(d, 'pilas'), '2026-12-10');
  assert.equal(e.actual.id, 'p2');
  assert.deepEqual([e.cambio, e.quedan, e.duracion, e.tipo], ['2027-06-01', 173, 6, 'D']);
  assert.deepEqual(e.historial.map((x) => [x.p.id, x.enUso, x.duraron]), [['p2', true, null], ['p1', false, 179]]);
  // Pilas de repuesto: no se cuentan hasta ponerlas
  d = C.aplicar('ciclos.json', d, { id: '3', tipo: 'guardar', ciclo: 'pilas', registros: [{ id: 'r1', compra: '2026-12-09', puesta: null, cantidad: 2, marca: null, precio: null }] });
  e = C.estadoPilas(C.ciclo(d, 'pilas'), '2026-12-10');
  assert.deepEqual([e.actual.id, e.repuestos.map((x) => x.id), e.historial[0].repuesto], ['p2', ['r1'], true]);
  // Duración de 9 meses; fin de mes como en el filtro (31 ago + 6 meses = 28 feb)
  d = C.aplicar('ciclos.json', d, { id: '4', tipo: 'duracion', ciclo: 'pilas', meses: 9 });
  assert.equal(C.estadoPilas(C.ciclo(d, 'pilas'), '2026-12-10').cambio, '2027-09-01');
  const c = C.ciclo(ciclos(), 'pilas');
  c.registros = [{ id: 'x', compra: '2026-08-31', puesta: '2026-08-31', cantidad: 2 }];
  assert.equal(C.estadoPilas(c, '2026-12-10').cambio, '2027-02-28');
});

test('Pilas del calefón: avisos a 14 y 7 días, con o sin repuesto', () => {
  const d = ciclos(), r = rutinas();
  r.sabanas.hechos = [];
  for (let k = r.sabanas.inicio; k <= '2026-12-09'; k = C.sumarDias(k, 7)) r.sabanas.hechos.push(k);
  const p = C.ciclo(d, 'pilas');
  p.registros = [{ id: 'a', compra: '2026-06-20', puesta: '2026-06-20', cantidad: 2 }];   // cambio el 20 dic: faltan 10 días
  let a = C.avisosDeHoy(d, r, '2026-12-10', 10).filter((x) => x.ir === 'pilas');
  assert.deepEqual(a.map((x) => [x.tono, x.texto]), [['aviso', 'A las pilas del calefón les faltan 10 días para el cambio (no hay de repuesto)']]);
  p.registros.push({ id: 'b', compra: '2026-12-08', puesta: null, cantidad: 2 });
  a = C.avisosDeHoy(d, r, '2026-12-15', 10).filter((x) => x.ir === 'pilas');
  assert.deepEqual(a.map((x) => [x.tono, x.texto]), [['neg', 'A las pilas del calefón les faltan 5 días para el cambio']]);
  a = C.avisosDeHoy(d, r, '2026-12-22', 10).filter((x) => x.ir === 'pilas');
  assert.deepEqual(a.map((x) => x.texto), ['Las pilas del calefón llevan 2 días vencidas']);
  assert.equal(C.avisosDeHoy(d, r, '2026-11-20', 10).filter((x) => x.ir === 'pilas').length, 0);
});

// ---- Pagos Copec ----
test('Pagos Copec: sin el ciclo en el archivo parte de la lista inicial y ordena por día', () => {
  const e = C.estadoCopec(null, '2026-12-14');
  assert.equal(e.mes, '2026-12');
  assert.deepEqual(e.pagos.map((p) => p.x.id), ['bip', 'google', 'meli', 'spotify', 'zapping', 'icloud', 'netflix', 'wideprotect']);
  assert.equal(e.total, 94790);
  assert.equal(e.npag, 0);
  assert.equal(e.pendiente, 94790);
  assert.equal(e.vencidos, 4);   // días 4, 5, 6 y 7 ya pasaron; bip! (día 1) se carga de a poco y queda «en curso»
  assert.equal(e.pagos[0].estado, 'curso');
});

test('Pagos Copec: marcar y desmarcar un pago, cada mes parte sin marcas y se guardan los últimos 12', () => {
  let d = ciclos();
  d = C.aplicar('ciclos.json', d, { id: 'bip', tipo: 'pago', mes: '2026-12', pago: 'x', fecha: '2026-12-03', pagado: true });   // «id» es el del cambio, no el del pago
  assert.equal(C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14').npag, 0);
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-03', pagado: true });
  let e = C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14');
  assert.equal(e.npag, 1);
  assert.equal(e.pagado, 35800);
  assert.equal(e.pendiente, 94790 - 35800);
  assert.equal(e.pagos[0].estado, 'pagado');
  assert.equal(e.pagos[0].fechaPago, '2026-12-03');
  e = C.estadoCopec(C.ciclo(d, 'copec'), '2027-01-02');          // otro mes: sin marcas
  assert.equal(e.npag, 0);
  assert.equal(C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-31').npag, 1);   // el mes anterior sigue guardado
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-03', pagado: false });
  assert.equal(C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14').npag, 0);
  assert.deepEqual(C.ciclo(d, 'copec').pagados, { '2026-12': { x: '2026-12-03' } });   // queda solo la marca de prueba «x»
  for (let m = 1; m <= 14; m++) d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: (m <= 12 ? '2025-' : '2026-') + String((m - 1) % 12 + 1).padStart(2, '0'), pago: 'bip', fecha: '2026-01-01', pagado: true });
  assert.equal(Object.keys(C.ciclo(d, 'copec').pagados).length, 12);
});

test('Pagos Copec: estados, y el día 29 a 31 vence el último día de un mes corto', () => {
  const c = ciclos();
  const cop = C.ciclo(c, 'copec');
  cop.registros = [{ id: 'a', dia: 31, nombre: 'a', monto: 1000 }, { id: 'b', dia: 29, nombre: 'b', monto: 2000 }, { id: 'c', dia: 15, nombre: 'c', monto: 500 }, { id: 'd', dia: 17, nombre: 'd', monto: 700 }];
  const por = (hoy) => Object.fromEntries(C.estadoCopec(cop, hoy).pagos.map((p) => [p.x.id, p.estado + ':' + p.vence]));
  assert.deepEqual(por('2027-02-15'), { c: 'hoy:2027-02-15', d: 'pronto:2027-02-17', b: 'pendiente:2027-02-28', a: 'pendiente:2027-02-28' });
  assert.equal(por('2028-02-10').b, 'pendiente:2028-02-29');       // bisiesto
  assert.equal(por('2026-12-16').c, 'vencido:2026-12-15');
  assert.equal(C.vencimientoCopec('2026-04', 31), '2026-04-30');
  assert.equal(C.nombreMes('2026-12'), 'diciembre');
});

test('Pagos Copec: agregar, editar y quitar ítems; al quitar también se borran sus marcas', () => {
  let d = ciclos();
  d = C.aplicar('ciclos.json', d, { tipo: 'guardar', ciclo: 'copec', registros: [{ id: 'nuevo', dia: 10, nombre: 'disney+', monto: 6990 }] });
  let e = C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14');
  assert.equal(e.n, 9);
  assert.equal(e.total, 94790 + 6990);
  d = C.aplicar('ciclos.json', d, { tipo: 'guardar', ciclo: 'copec', registros: [{ id: 'nuevo', dia: 12, nombre: 'disney+', monto: 7490 }] });
  e = C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14');
  assert.equal(e.n, 9);
  assert.equal(e.pagos.find((p) => p.x.id === 'nuevo').x.monto, 7490);
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'nuevo', fecha: '2026-12-12', pagado: true });
  d = C.aplicar('ciclos.json', d, { tipo: 'borrar', ciclo: 'copec', ids: ['nuevo'] });
  assert.equal(C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14').n, 8);
  assert.deepEqual(C.ciclo(d, 'copec').pagados, {});
  // Quitar todos los ítems deja la lista vacía (no vuelve la inicial)
  d = C.aplicar('ciclos.json', d, { tipo: 'borrar', ciclo: 'copec', ids: C.ciclo(d, 'copec').registros.map((r) => r.id) });
  assert.equal(C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-14').n, 0);
});

test('Pagos Copec: desmarcar todo el mes y traer un respaldo', () => {
  let d = ciclos();
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-02', pagado: true });
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-11', pago: 'bip', fecha: '2026-11-02', pagado: true });
  d = C.aplicar('ciclos.json', d, { tipo: 'limpiarMes', mes: '2026-12' });
  assert.deepEqual(Object.keys(C.ciclo(d, 'copec').pagados), ['2026-11']);
  const otro = C.aplicar('ciclos.json', ciclos(), { tipo: 'copecImportado', registros: [{ id: 'z', dia: 3, nombre: 'z', monto: 100 }], pagados: { '2026-12': { z: '2026-12-03' } } });
  const e = C.estadoCopec(C.ciclo(otro, 'copec'), '2026-12-14');
  assert.deepEqual([e.n, e.npag, e.total, e.avance], [1, 1, 100, 1]);
});

test('Pagos Copec: un cambio con el mismo id no se aplica dos veces', () => {
  let d = ciclos();
  const cambio = { id: 'k1', tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-03', pagado: true };
  assert.equal(C.aplicar('ciclos.json', C.aplicar('ciclos.json', d, cambio), cambio).ultimos_cambios.length, 1);
});

// ---- Vínculo con Finanzas: saldo de Copec y cobros de bip! ----
const cuentasFin = (extra) => ({ cuentas: [{ id: 'fan', nombre: 'FAN' }, Object.assign({ id: 'copec', nombre: 'Copec Pay', tipo: 'prepago', saldo_inicial: { monto: 100000, fecha: '2026-11-20T09:00' } }, extra)] });
const mov = (o) => Object.assign({ cuenta: 'copec', tipo: 'compra', hora: '07:00', comercio: 'Carga bip!', monto: 1790 }, o);

test('Vínculo Copec: saldo = saldo inicial + entradas − salidas desde ese momento, sin contar otras cuentas', () => {
  const movs = [
    mov({ fecha: '2026-11-19', monto: 5000 }),                                    // antes del saldo inicial: no cuenta
    mov({ fecha: '2026-11-20', hora: '08:00', monto: 3000 }),                     // antes de la hora del saldo: no cuenta
    mov({ fecha: '2026-11-25', monto: 1790 }),
    mov({ fecha: '2026-12-02', comercio: 'Mercado Libre', monto: 20000 }),
    mov({ fecha: '2026-12-03', tipo: 'abono', comercio: 'Transferencia', monto: 50000 }),
    mov({ cuenta: 'fan', fecha: '2026-12-04', monto: 99999 }),
  ];
  const v = C.vinculoCopec(cuentasFin(), movs, '2026-12-15');
  assert.equal(v.definida, true);
  assert.equal(v.saldo, 100000 - 1790 - 20000 + 50000);
});

test('Vínculo Copec: sin saldo inicial o sin la cuenta no hay saldo, pero igual cuenta los cobros de bip!', () => {
  const movs = [mov({ fecha: '2026-12-02' })];
  const sin = C.vinculoCopec(cuentasFin({ saldo_inicial: null }), movs, '2026-12-15');
  assert.deepEqual([sin.definida, sin.saldo, sin.bip.total], [false, null, 1790]);
  const nada = C.vinculoCopec(null, movs, '2026-12-15');
  assert.deepEqual([nada.definida, nada.saldo, nada.bip.n], [false, null, 1]);
  assert.equal(C.vinculoCopec({ cuentas: [] }, [], '2026-12-15').bip.total, 0);
});

test('Vínculo Copec: cobros de bip! solo del mes, tipo compra y «bip» como palabra', () => {
  const movs = [
    mov({ fecha: '2026-12-01', monto: 1790 }),
    mov({ fecha: '2026-12-02', comercio: 'Carga bip! · Pablo', monto: 1790 }),
    mov({ fecha: '2026-12-03', comercio: 'CARGA BIP', monto: 1000 }),
    mov({ fecha: '2026-12-04', comercio: 'Uber', monto: 4000 }),
    mov({ fecha: '2026-12-05', comercio: 'Bipolar', monto: 2000 }),               // no es la palabra
    mov({ fecha: '2026-12-06', tipo: 'devolucion', monto: 1790 }),                // no es compra
    mov({ fecha: '2026-11-30', monto: 1790 }),                                    // otro mes
  ];
  const b = C.vinculoCopec(cuentasFin(), movs, '2026-12-15').bip;
  assert.deepEqual([b.mes, b.total, b.n], ['2026-12', 1790 + 1790 + 1000, 3]);
  assert.deepEqual(b.cobros.map((k) => k.fecha), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('Vínculo Copec: respeta la terminación de la cuenta, como Finanzas', () => {
  const movs = [mov({ fecha: '2026-12-02', terminacion: '1111' }), mov({ fecha: '2026-12-03', terminacion: '2222' }), mov({ fecha: '2026-12-04' })];
  const v = C.vinculoCopec(cuentasFin({ terminacion: '1111' }), movs, '2026-12-15');
  assert.equal(v.bip.n, 2);
  assert.equal(v.saldo, 100000 - 2 * 1790);
});

test('Vínculo Copec: meses que hay que leer, del saldo inicial hasta el actual', () => {
  assert.deepEqual(C.mesesDeLectura(cuentasFin(), '2026-12-15'), ['2026-11', '2026-12']);
  assert.deepEqual(C.mesesDeLectura(cuentasFin({ saldo_inicial: null }), '2026-12-15'), ['2026-12']);
  assert.deepEqual(C.mesesDeLectura(null, '2027-01-02'), ['2027-01']);
  assert.deepEqual(C.mesesDeLectura(cuentasFin({ saldo_inicial: { monto: 1, fecha: '2026-10-31' } }), '2027-01-02'), ['2026-10', '2026-11', '2026-12', '2027-01']);
  assert.equal(C.mesesDeLectura(cuentasFin({ saldo_inicial: { monto: 1, fecha: '2020-01-01' } }), '2026-12-15').length, 24);
});

test('Pagos Copec: bip! baja con cada cobro y se marca solo al completar el monto', () => {
  const copec = C.ciclo(ciclos(), 'copec');
  const cobros = (lista) => C.vinculoCopec(cuentasFin(), lista.map((x) => mov(x)), '2026-12-15');
  // Sin lectura de Finanzas: bip! sigue con su monto y en curso
  let e = C.estadoCopec(copec, '2026-12-15');
  assert.deepEqual([e.pagos[0].restante, e.pagos[0].estado, e.pendiente], [35800, 'curso', 94790]);
  // Un cobro de 1.790 se resta de los 35.800
  e = C.estadoCopec(copec, '2026-12-15', cobros([{ fecha: '2026-12-02' }]));
  let b = e.pagos[0];
  assert.deepEqual([b.enlazado, b.cobrado, b.ncobros, b.restante, b.estado, b.pagado], [true, 1790, 1, 34010, 'curso', false]);
  assert.equal(e.pendiente, 94790 - 1790);
  assert.equal(e.pagado, 1790);
  assert.equal(e.vencidos, 4);
  // Otros ítems no se tocan, aunque haya cobros de otros comercios
  const otros = C.vinculoCopec(cuentasFin(), [mov({ fecha: '2026-12-02', comercio: 'Spotify', monto: 8250 })], '2026-12-15');
  e = C.estadoCopec(copec, '2026-12-15', otros);
  assert.equal(e.pagos.find((p) => p.x.id === 'spotify').pagado, false);
  assert.equal(e.pendiente, 94790);
  // Al completar (con el último cobro que pasa de 35.800) queda pagado con el día en que se completó
  const lista = []; for (let i = 0; i < 20; i++) lista.push({ fecha: '2026-12-' + String(i + 1).padStart(2, '0'), monto: 1790 });
  lista.push({ fecha: '2026-12-21', monto: 1790 });
  e = C.estadoCopec(copec, '2026-12-25', cobros(lista));
  b = e.pagos[0];
  assert.deepEqual([b.pagado, b.auto, b.manual, b.fechaPago, b.restante, b.estado], [true, true, false, '2026-12-20', 0, 'pagado']);
  assert.equal(e.pendiente, 94790 - 35800);
  assert.equal(e.npag, 1);
  // Un vínculo de otro mes no cuenta
  e = C.estadoCopec(copec, '2027-01-03', cobros(lista));
  assert.deepEqual([e.pagos[0].cobrado, e.pagos[0].restante], [null, 35800]);
});

test('Pagos Copec: bip! completo se puede desmarcar a mano y volver al automático', () => {
  let d = ciclos();
  const v = C.vinculoCopec(cuentasFin(), [mov({ fecha: '2026-12-09', monto: 35800 })], '2026-12-15');
  const est = () => C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-15', v).pagos[0];
  assert.deepEqual([est().pagado, est().auto], [true, true]);
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', pagado: false, anular: true });
  assert.deepEqual([est().pagado, est().anulado, est().restante], [false, true, 0]);
  assert.deepEqual(C.ciclo(d, 'copec').pagados, { '2026-12': { bip: 'no' } });
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-15', pagado: true });   // marcarlo a mano
  assert.deepEqual([est().pagado, est().manual, est().fechaPago], [true, true, '2026-12-15']);
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', pagado: false });                      // sin marca: sigue el automático
  assert.deepEqual([est().pagado, est().auto], [true, true]);
  d = C.aplicar('ciclos.json', d, { tipo: 'pago', mes: '2026-12', pago: 'bip', pagado: false, anular: true });
  d = C.aplicar('ciclos.json', d, { tipo: 'limpiarMes', mes: '2026-12' });                                              // «Desmarcar todos» borra también eso
  assert.equal(est().auto, true);
  // Marcarlo a mano con cobros a medias deja el pendiente en cero
  const medio = C.vinculoCopec(cuentasFin(), [mov({ fecha: '2026-12-02' })], '2026-12-15');
  d = C.aplicar('ciclos.json', ciclos(), { tipo: 'pago', mes: '2026-12', pago: 'bip', fecha: '2026-12-10', pagado: true });
  const e = C.estadoCopec(C.ciclo(d, 'copec'), '2026-12-15', medio);
  assert.deepEqual([e.pagos[0].restante, e.pendiente], [0, 94790 - 35800]);
});
