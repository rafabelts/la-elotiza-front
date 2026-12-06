# Integración con la API local

Rama: `feat/api-integration`, desde `main`. Sin commit, push ni merge automático.

## Contratos y alcance

Fuente: repositorio hermano `../la-elotiza-api`, `schemas.py`, routers y README. No se modificaron backend ni endpoints.

- `src/lib/api/`: transporte, configuración y peticiones autenticadas del servidor.
- `src/app/api/backend/[...path]/route.ts`: proxy del mismo origen, rutas restringidas y protección de origen en mutaciones.
- Sesión y equipo: login con PIN, usuario actual, logout y administración mediante API; token en cookie HttpOnly.
- Catálogo: menú, presentaciones, grupos condicionales, opciones incluidas más baratas, importes convertidos de pesos a centavos. Cache separado por modo.
- Órdenes: persistencia de borrador al confirmar, comanda, cancelación, cobro, preparación y entrega. Precios y detalles históricos conservados desde las copias de la API.
- Transferencias: concepto y enlace WhatsApp del backend; los tickets aceptan el concepto persistido del pago.
- Turnos: apertura, ventas, corte y cierre. Los totales del servidor son autoritativos.

API real por defecto. `.env.example` documenta `LA_ELOTIZA_API_URL` y `NEXT_PUBLIC_DATA_SOURCE`; `mock` permite la demostración desconectada. Las pruebas existentes usan mocks explícitos. No hay fallback automático de peticiones fallidas a servicios mock. El menú permite consultar su cache guardado con indicación de antigüedad.

## Validación

QA independiente final: `npm run check` aprobado: lint, typecheck, 197 pruebas en 44 archivos y build. Veredicto: PASS WITH WARNINGS, sin defectos bloqueantes confirmados. Incluye recuperación de órdenes parciales y cancelación de borradores vacíos. Se añadieron pruebas de transporte, proxy, sesión, catálogo, órdenes, transferencias y corte.

Smoke HTTP con API real en puerto 8011 y build del front en 3011: menú → apertura de turno → orden → producto → confirmación → concepto de transferencia → cobro en efectivo → preparación → entrega → corte con diferencia cero. Solo base SQLite temporal en `/tmp`, sin modificar la base del repositorio backend. Este smoke verifica el proxy y endpoints, no sustituye una prueba de interacciones del navegador.

## Límites

- La API no ofrece guardado atómico de un borrador completo ni claves de idempotencia. Un fallo de red entre peticiones puede dejar una orden parcial; no se promete recuperación idempotente ante resultados desconocidos.
- La versión de comanda y la firma de ventas permiten verificaciones previas, pero no equivalen a control de concurrencia atómico entre cajas.
- No existe endpoint para listar turnos cerrados. El historial muestra cortes cuyos identificadores fueron observados en este navegador y consulta sus datos en la API; no es un historial global.
- Impresión usa las vistas existentes; no se validó hardware térmico.
- No se realizó validación manual de teclado, responsive ni tecnología asistiva. No se afirma conformidad WCAG completa.
- GitHub CI, PR y merge pendientes de autorización y ejecución remota.
