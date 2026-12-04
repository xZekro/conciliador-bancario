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

## Ids estables y abonos idénticos
**Contexto:** las decisiones y la bitácora deben sobrevivir a recargar la cartola aunque cambie el orden de las filas.
**Decisión:** el abono tiene id `m_` + hash FNV-1a (escrito a mano, sin dependencias) de fecha|monto|glosa|n.º de ocurrencia; la factura, `rut|tipoDte|folio`. Dos abonos idénticos se mantienen como dos (pueden ser dos pagos reales) y se avisa del posible duplicado; cuál es "el primero" depende del orden relativo entre idénticos, que no importa porque son intercambiables.
**Descartada:** eliminar duplicados automáticamente: podría borrar un pago real.

## Alias de pagador: suma poco y nunca basta
**Contexto:** una persona paga por la empresa; tras confirmarlo una vez, el nombre debería ayudar la próxima.
**Decisión:** el alias guarda el nombre del pagador (sin RUT, referencias, números ni palabras bancarias) y el RUT del cliente. Suma 25 puntos y bloquea "auto" salvo que la glosa también traiga RUT, referencia o folio. Se crea desde "Aprobar y recordar pagador", solo si la glosa no trae el RUT del cliente.
**Descartada:** que el alias concilie solo: un homónimo o un nombre repetido daría un "auto" sin respaldo.

## Bitácora solo de agregado y decisiones atadas a la propuesta
**Contexto:** hay que poder auditar y deshacer sin perder historia.
**Decisión:** la bitácora solo agrega; deshacer agrega una entrada inversa. Sobre la misma propuesta vale la última decisión vigente. Una decisión se ata al par exacto abono + facturas: si los datos cambian y esa propuesta ya no existe, se ignora en vez de aplicarse a otra. Rechazar restituye saldos y libera abono y facturas, pero no vuelve a proponer lo mismo ese mismo cálculo.
**Descartada:** guardar decisiones por abono solo: aprobaría una propuesta distinta tras un cambio de datos.

## Exportación CSV contra inyección de fórmulas
**Contexto:** la glosa viene de terceros; en Excel un texto que empieza con `=` se ejecuta.
**Decisión:** separador `;`; todo texto que empieza con `= + - @` tab o CR lleva un apóstrofe delante; los números no se tocan.
**Descartada:** entrecomillar: Excel igual evalúa la fórmula.

## Auto de la evaluación baja al sumar la familia alias
**Contexto:** la familia `alias` (5 % de los abonos) nunca llega a "auto" por diseño.
**Decisión:** esa porción sale de los casos que antes eran "exacto_rut_folio", así que el número de "auto" baja (semilla 1: 117 → 102) sin que baje la precisión (100 %, 0 incorrectos). No es una regresión.
**Descartada:** ajustar el generador para conservar los 117.

## Cobranza: ante la duda de un pago, no se cobra
**Contexto:** reclamarle una factura a quien ya pagó daña la relación con el cliente; no cobrar un día de más cuesta poco.
**Decisión:** una factura con una propuesta "revisar" (también un parcial sin aprobar) queda fuera de la cobranza y se lista con el motivo y el abono. Auto y aprobado descuentan su saldo. `buildCollections` recibe además los abonos (para citar fecha y monto) y respeta las decisiones aunque el resultado venga sin aplicar. El día del vencimiento aún es "por vencer".
**Descartada:** cobrar el saldo restante igual y advertir: el aviso llega tarde, el mensaje ya salió.

## Prioridad de cobranza
**Contexto:** hay que decidir a quién llamar primero y poder explicar por qué.
**Decisión:** puntaje = suma de (saldo vencido × peso del tramo: 1–30 → 1, 31–60 → 2, 61–90 → 3, >90 → 4) + cantidad de facturas vencidas; por vencer no suma. Empate: RUT menor primero. La cuenta se muestra en la pantalla.
**Descartada:** una nota de riesgo opaca: nadie puede defender un número que no sabe reconstruir.
