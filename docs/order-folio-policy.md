# Política provisional de folios de orden

El registro de demostración asigna un folio consecutivo por día calendario de `America/Mexico_City`. El primer folio del día es `#0001`; el contador vuelve a `#0001` al comenzar el día siguiente. El valor guardado incluye fecha y secuencia, por ejemplo `#20261205-0001`, para distinguir órdenes de días distintos. Las pantallas de órdenes y comandas muestran el número corto junto con la fecha.

El UUID de la orden sigue siendo el identificador interno para ediciones, pagos y cancelaciones. El concepto de las transferencias nuevas usa el folio completo sin `#`, con prefijo `LE-`; por ejemplo, `LE-20261205-0001`. Así se puede leer y comunicar fácilmente sin repetir conceptos entre días. Las transferencias pagadas anteriormente conservan su concepto `LE-UUID` en el ticket. El folio no cambia al editar, cobrar o cancelar. Los registros locales creados con folios UUID o con numeración global reciben un folio diario según su fecha de creación; las operaciones guardadas se actualizan con el mismo valor para conservar los reintentos.

La asignación es única solo dentro del `localStorage` de un navegador. No coordina varias cajas ni garantiza atomicidad entre pestañas. Un backend deberá asignar folios compartidos antes de usar esta política en producción.
