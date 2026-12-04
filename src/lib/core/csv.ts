import { parseClp } from './normalize';
import type { Invoice, Movement } from './types';

/** Parser CSV mínimo (separador ; o ,) con soporte de comillas. */
export function parseCsv(text: string): string[][] {
	const first = text.split(/\r?\n/, 1)[0] ?? '';
	const sep = first.split(';').length > first.split(',').length ? ';' : ',';
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let q = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (q) {
			if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
			else if (ch === '"') q = false;
			else cell += ch;
		} else if (ch === '"') q = true;
		else if (ch === sep) (row.push(cell), (cell = ''));
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(cell);
			cell = '';
			if (row.some((c) => c.trim() !== '')) rows.push(row);
			row = [];
		} else cell += ch;
	}
	row.push(cell);
	if (row.some((c) => c.trim() !== '')) rows.push(row);
	return rows;
}

function toObjects(text: string): Record<string, string>[] {
	const [head, ...rest] = parseCsv(text);
	if (!head) return [];
	const keys = head.map((h) => h.trim().toLowerCase());
	return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/** Cartola: columnas fecha, glosa, monto (solo abonos > 0). */
export function parseMovements(text: string): Movement[] {
	return toObjects(text)
		.map((r, i) => ({ id: `m${i + 1}`, fecha: r.fecha, glosa: r.glosa, monto: parseClp(r.monto) }))
		.filter((m) => m.monto > 0 && /^\d{4}-\d{2}-\d{2}$/.test(m.fecha));
}

/** Facturas: folio, rut, razon_social, monto, emision, vencimiento. */
export function parseInvoices(text: string): Invoice[] {
	return toObjects(text)
		.map((r, i) => ({
			id: `f${i + 1}`,
			folio: r.folio,
			rut: r.rut,
			razonSocial: r.razon_social,
			monto: parseClp(r.monto),
			emision: r.emision,
			vencimiento: r.vencimiento
		}))
		.filter((f) => f.monto > 0 && f.folio);
}
