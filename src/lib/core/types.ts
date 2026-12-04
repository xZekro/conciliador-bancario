/** Un abono en la cartola bancaria (monto en pesos chilenos, entero). */
export interface Movement {
	id: string;
	fecha: string; // ISO yyyy-mm-dd
	glosa: string;
	monto: number;
}

/** Un documento por cobrar (factura) pendiente de pago. */
export interface Invoice {
	id: string;
	folio: string;
	rut: string;
	razonSocial: string;
	monto: number;
	emision: string; // ISO
	vencimiento: string; // ISO
	/** 33 factura afecta, 34 factura exenta, 61 nota de crédito (la fase de saldos las usa). */
	tipoDte: 33 | 34 | 61;
	/** Lo que aún se debe (≤ monto). Por defecto, el monto completo. */
	saldo: number;
	/** Solo notas de crédito: folio del documento que corrigen. */
	folioReferencia?: string;
}

/** auto: concilia sin revisión; revisar: lo decide una persona; aprobado: una persona lo aprobó. */
export type Status = 'auto' | 'revisar' | 'aprobado';

/** Un pagador (texto de la glosa) que una persona confirmó que corresponde a un cliente. */
export interface Alias {
	/** Nombre normalizado del pagador (ver `pagadorKey`). */
	pagadorKey: string;
	rut: string;
	/** Fecha ISO en que se confirmó. */
	confirmadoEl: string;
}

/** exacto: monto calza; agrupado: suma de varias facturas; parcial: abono menor que el neto; tolerancia: diferencia pequeña. */
export type MatchKind = 'exacto' | 'agrupado' | 'parcial' | 'tolerancia';

export interface Match {
	movementId: string;
	invoiceIds: string[]; // 1 = pago simple, >1 = pago agrupado
	kind: MatchKind;
	/** Cuánto del abono se aplica a cada factura (nunca más que su neto). */
	aplicado: Record<string, number>;
	score: number; // 0..100
	status: Status;
	reasons: string[]; // por qué el sistema cree que coinciden (explicable)
}

export interface Result {
	matches: Match[];
	unmatchedMovements: Movement[];
	unmatchedInvoices: Invoice[];
	/** Lo que le queda por pagar a cada documento cobrable (neto de NC, descontando lo propuesto en `matches`). */
	saldos: Record<string, number>;
	/** Notas de crédito sin documento de referencia válido (o que no caben en el saldo): no descuentan nada. */
	ncSinAplicar: Invoice[];
}

export interface Options {
	autoThreshold: number; // desde aquí se concilia sin revisión
	minThreshold: number; // bajo esto no se propone
	maxGroup: number; // máx. de facturas en un pago agrupado
	/** Diferencia en pesos que se acepta como redondeo (solo pagos de una factura). 0 = exigir monto exacto. */
	tolerancia: number;
	/** Pagadores confirmados por una persona: suman puntos pero nunca bastan para "auto". */
	aliases?: Alias[];
}
