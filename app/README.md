# Casa

App de la casa del plan de 5 apps (plan/plan-5-apps.md): reúne Balón de gas, Filtro de agua, Cepillos, Mi cápsula
diaria, pilas del calefón, pagos Copec, Sábanas y Maletas. Publicada en **https://pablocarvallo.github.io/casa/app/**. Convive un mes con las apps
antiguas (desde el 24 nov 2026); Panel Casa sigue en `https://pablocarvallo.github.io/casa/`.

## Pestañas

- **Hoy**: lo que hay que atender, de lo más urgente a lo menos, con botones para marcar la cápsula de hoy y las
  sábanas; los seis ciclos con su anillo de avance (gas, filtro, cepillos, cápsula, pilas del calefón y pagos Copec); sábanas y
  maletas.
- **Ciclos**: detalle de gas, filtro, cepillos, cápsula, pilas del calefón, pagos Copec y sábanas, con su historial y sus acciones.
- **Maletas**: la app Maletas (`/maletas/`) dentro de Casa, con su estilo ilustrado. Sus datos quedan en el iPhone,
  como hoy; todavía no se guardan en GitHub.
- **Ajustes**: conexión con GitHub, traer los respaldos de las apps antiguas, skin (Vidrio, Tinta electrónica o Blanco y negro), tema y
  vidrio, respaldo.

El botón **+** abre los registros rápidos (cápsula, abrir o comprar balón, filtro, cepillo, pilas del calefón, sábanas,
frasco nuevo).

## Datos

Gas, filtro, cepillos, cápsula, pilas del calefón y pagos Copec van en `ciclos.json`, y sábanas en `rutinas.json`, en el repositorio privado
pablocarvallo/datos. La app los lee y guarda a través de domesticas-api (`/api/datos`) con la llave de cada iPhone.

- Cada registro es un cambio (`calculos.js` → `aplicar`). Se aplica al tiro en pantalla y queda en una cola en el
  iPhone hasta que se guarda en GitHub. Si otro dispositivo guardó antes (409), la app vuelve a leer el archivo y
  aplica de nuevo los cambios pendientes. Los últimos ids aplicados quedan en `ultimos_cambios` del archivo para no
  aplicar dos veces el mismo.
- Sin conexión, los cambios esperan en el iPhone y se guardan al volver la señal.
- Sin llave, la app funciona igual, pero solo en el iPhone; al conectarla, la cola se guarda sobre lo que haya en GitHub.

## Conectar un iPhone

1. En pablocarvallo/datos: **Actions → Llaves → Run workflow**, acción `crear`, tipo `dispositivo` y un nombre.
2. El código de 8 caracteres aparece en el resumen de la ejecución y vale 15 minutos.
3. En Casa → Ajustes → Conexión, escribir el código y tocar «Conectar este iPhone».

## Traer los datos de las apps antiguas

En Balón de gas, Filtro de agua, Cepillos o Maletas: **Respaldo de datos → Copiar respaldo**, y pegarlo en
Casa → Ajustes → Traer datos. Reemplaza lo de esa app en Casa. Mi cápsula diaria no tiene respaldo: en Ciclos →
Cápsula se registra el frasco con las cápsulas que quedan. En Sábanas, los miércoles pasados sin marcar se marcan
todos de una vez.

## Reglas

Las de las apps antiguas, para que los números coincidan (`pruebas/calculos.test.js` compara Cepillos contra el código
original):

- Gas: días desde la apertura contra el promedio de los balones cerrados; aviso con 3 días o menos.
- Filtro: 3 meses calendario; avisos a 14 y 7 días.
- Cepillos: 3 lavados al día (7, 13 y 21 h); lunes, martes y jueves el del mediodía es de la oficina; cambio a los
  180 lavados o a 70 días (casa) o 365 (oficina), lo primero.
- Cápsula: una al día; avisos a 12 y 10 sin receta pedida, crítico a 5.
- Sábanas: cada miércoles, Piti y Emi alternados desde el 7 oct 2026.
- Pagos Copec (desde la 1.4.0, 15 dic 2026): los cargos mensuales de la cuenta Copec Pay, que antes llevaba la app
  suelta «COPEC — Pagos mensuales». Ciclo `copec` de `ciclos.json`: `registros` con `{ id, dia (1 a 31), nombre, monto }` y
  `pagados` con `{ 'AAAA-MM': { id: 'AAAA-MM-DD' } }` (el día en que se marcó). Cada mes parte sin marcas y quedan los
  últimos 12; si el mes es más corto que el día indicado, el pago vence su último día. Se agregan, editan y quitan pagos
  desde Ciclos → Copec (botón «Agregar pago» y tocando cada fila). Sin el ciclo en el archivo parte de la lista inicial
  de `PLANTILLAS` (bip!, google 200gb, meli+, spotify, zapping, iCloud, netflix y wideprotect); si se quitan todos, queda
  vacía. En Hoy, su tarjeta muestra cuántos faltan y se pone ámbar si hay pagos vencidos sin marcar. No publica avisos
  ni toca los de Finanzas. El cambio `pago` lleva el id del pago en `pago` (su `id` es el del cambio).
- Vínculo con Finanzas (desde la 1.5.0, 15 dic 2026): con el iPhone conectado, Casa lee de `datos`, solo en lectura y con
  el permiso «leer» de su llave, `cuentas.json` (cuenta `copec`) y `movimientos/AAAA-MM.json` desde el mes de su saldo
  inicial hasta el actual, y no escribe nada allá. El cuadro principal de Ciclos → Copec muestra el **saldo de la cuenta
  Copec Pay** (el mismo cálculo de Finanzas: saldo inicial + lo que entró − lo que salió desde su fecha y hora), lo
  **pendiente de pago** y cuánto **sobra o falta** (saldo − pendiente). Las compras de otros comercios de esa cuenta no
  entran en la lista: solo cambian el saldo. El único ítem enlazado es **bip!** (id `bip`): cada movimiento de la cuenta
  Copec de tipo `compra` del mes calendario cuyo comercio tenga «bip» como palabra (como el lector de avisos: «Carga bip!»)
  baja lo que falta de su monto ($ 35.800 menos $ 1.790 por cada cobro de $ 1.790). Al sumar el monto se marca pagado
  solo, con el día del cobro que lo completó; mientras falte está «en curso» y no cuenta como vencido ni pone ámbar la
  tarjeta de Hoy. Si se desmarca estando completo, la marca queda como `no` en `pagados` y se respeta; «Desmarcar todos»
  borra también esas marcas. Marcarlo a mano lo deja en cero. Lo leído queda en el iPhone (`casa27.finanzas`) para verlo
  sin conexión; se actualiza al abrir Casa (si pasó más de 1 minuto), cada 5 minutos con la app abierta y con «Actualizar
  saldo». No se ven los movimientos que Finanzas aún no guardó en GitHub. Sin llave o sin saldo inicial en Finanzas el
  cuadro es el de antes (falta pagar) y una nota dice qué falta. Las funciones están en `calculos.js` (`vinculoCopec`,
  `mesesDeLectura`, `estadoCopec(c, hoy, vinculo)`) y copian de Finanzas `cuentaVista` y las listas de tipos que suman o
  restan.
- Pilas del calefón (desde la 1.3.0, 10 dic 2026): 2 pilas D (LR20); se cambian a los 6 meses calendario desde que se
  pusieron (ajustable a 9 o 12 en Ciclos → Pilas, campo `duracion` del ciclo `pilas`); avisos a 14 y 7 días, que dicen
  si no hay pilas de repuesto. Cada registro es `{ id, compra, puesta, cantidad, marca, precio }`; sin `puesta` son
  pilas de repuesto, compradas y sin poner. «Cambié las pilas» usa la de repuesto más antigua si hay. Las alcalinas
  duran de 6 a 12 meses en un calefón (guía de Sodimac sobre pilas para calefont).

## Mantener

- Diseño: Domésticas 27, en `diseno27/` del repositorio. Se copia dentro de `index.html` con
  `python3 herramientas/aplicar-diseno27.py`; lo propio de la app va entre `/*APP:START*/` y `/*APP:END*/`.
- Pruebas: `TZ=America/Santiago node --test app/pruebas/*.test.js`.
- Al publicar un cambio, subir `VERSION` en `calculos.js` (y `CACHE` en `sw.js`). Al abrir o volver a Casa, la app
  compara su versión con la publicada y se recarga sola una vez: no hay que reinstalarla. Borrar el icono del iPhone
  borra la llave y las maletas guardadas en él; los demás datos siguen en GitHub.
