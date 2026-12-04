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

## Un "auto" sobre un caso ambiguo cuenta como error
**Contexto:** en las métricas, un abono con dos facturas del mismo monto y glosa que no distingue puede "acertar" una factura por suerte.
**Decisión:** esos casos se etiquetan `mustReview`: cualquier "auto" ahí cuenta como incorrecto aunque la factura coincida, igual que un "auto" sobre ruido o terceros. La precisión de los auto mide cuántas veces el sistema decidió sin tener derecho a hacerlo.
**Descartada:** contar solo la factura elegida: premiaría la suerte y escondería decisiones no respaldadas por evidencia.

## Datos sintéticos con semilla, sin dependencias
**Contexto:** no hay cartolas reales que se puedan publicar, y no se agregan dependencias.
**Decisión:** PRNG mulberry32 escrito a mano (con prueba de valor conocido) y un generador por familias registradas, con montos únicos para que cada caso tenga una única respuesta salvo que la familia sea ambigua a propósito.
**Descartada:** usar los CSV de demostración como conjunto de prueba: son pocos y los escribí a mano mirando cómo decide el sistema.


## Tolerancia solo para una factura, con 0 por defecto en el núcleo
**Contexto:** un abono con unos pesos de diferencia suele ser redondeo o UF, pero aceptar diferencias en grupos haría explotar las combinaciones y los falsos calces.
**Decisión:** la tolerancia (en pesos) solo aplica a pagos de una factura, siempre bloquea "auto" y con 0 el comportamiento es idéntico al anterior. El núcleo usa 0; la interfaz parte en $5 para que se vea el caso de ejemplo; la evaluación corre con $10.
**Descartada:** tolerancia porcentual o en grupos: un porcentaje deja pasar diferencias grandes en facturas grandes.

## Notas de crédito y saldos
**Contexto:** una NC rebaja la factura que referencia; cobrar el bruto sería pedir de más.
**Decisión:** la NC descuenta del documento con el mismo RUT y folio de referencia, solo si es único y su monto cabe en el neto; si no, queda en "NC sin aplicar" y no descuenta nada. Los saldos incluyen lo propuesto (auto y revisar) para no ofrecer dos veces la misma plata. El abono parcial exige RUT y folio en la glosa, es siempre "revisar" y se propone a lo más uno por factura por corrida.
**Descartada:** aplicar la NC por RUT y monto aproximado: sin referencia explícita es adivinar.

## Referencia de pago con dígito verificador
**Contexto:** se pide al cliente que copie un código en la glosa; si lo teclea mal, no debe conciliarse con otra factura.
**Decisión:** `F{folio}-{dv}` con módulo 11 sobre el folio (el mismo cálculo del RUT). Una referencia válida suma 50 puntos y reemplaza al folio suelto (sus dígitos no se cuentan dos veces); una válida de otra factura resta 30 y bloquea "auto"; una con dígito inválido no suma, bloquea "auto" en todas las propuestas de ese abono y avisa de un posible error de tipeo. Con monto exacto y referencia válida se llega a "auto" sin RUT.
**Descartada:** buscar la factura "más parecida" a una referencia inválida: corregir un error de tipeo por adivinanza es justo lo que no se quiere automatizar.
