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
}

export type Status = 'auto' | 'revisar';

export interface Match {
	movementId: string;
	invoiceIds: string[]; // 1 = pago simple, >1 = pago agrupado
	score: number; // 0..100
	status: Status;
	reasons: string[]; // por qué el sistema cree que coinciden (explicable)
}

export interface Result {
	matches: Match[];
	unmatchedMovements: Movement[];
	unmatchedInvoices: Invoice[];
}

export interface Options {
	autoThreshold: number; // desde aquí se concilia sin revisión
	minThreshold: number; // bajo esto no se propone
	maxGroup: number; // máx. de facturas en un pago agrupado
}
