# Decisiones de diseño

Cada entrada: contexto, decisión y alternativa descartada.

## Ambigüedad por ventana de 5 puntos, no por igualdad
**Contexto:** con igualdad exacta de puntaje, 80 contra 78 pasaba como "automático" aunque el sistema no pudiera distinguir las dos facturas.
**Decisión:** un candidato es ambiguo si otro candidato distinto del mismo abono está a menos de 5 puntos y sus facturas no están ya tomadas por un pago *automático*. La razón nombra el folio alternativo.
**Descartada:** contar como libres también las facturas tomadas por un pago "revisar": si dos abonos idénticos compiten por dos facturas idénticas, el segundo quedaría "automático" por descarte, y un humano que corrija el primero lo dejaría mal. Ante la duda, revisar.

## Pagos agrupados: solo para clientes que la glosa nombra
**Contexto:** se probaban combinaciones de todos los clientes con ≤14 facturas; los demás se saltaban en silencio y la búsqueda era lenta.
**Decisión:** se buscan grupos solo para los RUT presentes en la glosa o dueños de un folio que aparece en ella, con poda por suma (orden descendente y corte al pasarse), sin límite de 14 facturas, con un presupuesto de 50.000 nodos y 200 propuestas por (abono, cliente) para casos patológicos (p. ej. 40 facturas idénticas).
**Descartada:** agrupar también por nombre o sin referencia alguna: la cantidad de combinaciones coincidentes por azar crece mucho y todas serían ambiguas.

## Candidatos y asignación en dos pasos
**Contexto:** el deslizador del umbral recalculaba la combinatoria completa.
**Decisión:** `candidates()` (caro, no depende del umbral automático) y `assign()` (barato, aplica asignación voraz y estados). La interfaz los separa en dos `$derived`.
