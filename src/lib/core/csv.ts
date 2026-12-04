import { duplicateWarnings, invoiceId, movementIds } from './ids';
import { isValidRut, parseClp, parseDate } from './normalize';
import type { Invoice, Movement } from './types';

/** Una fila rechazada: línea del archivo (el encabezado es la 1) y motivo legible. */
export interface RowError {
	line: number;
	reason: string;
}

export interface Parsed<T> {
	rows: T[];
	errors: RowError[];
	/** Filas válidas que no son abonos (cargos): se ignoran a propósito, no son errores. */
	skipped: number;
	/** Avisos que no descartan filas (p. ej. abonos idénticos). */
	warnings: string[];
}

interface CsvRow {
	cells: string[];
	line: number;
}

/** Parser CSV mínimo (separador ; o ,) con soporte de comillas; conserva el n.º de línea de cada fila. */
export function parseCsvLines(text: string): CsvRow[] {
	if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
	const first = text.split(/\r?\n/, 1)[0] ?? '';
	const sep = first.split(';').length > first.split(',').length ? ';' : ',';
	const rows: CsvRow[] = [];
	let row: string[] = [];
	let cell = '';
	let q = false;
	let line = 1;
	let rowLine = 1;
	const endRow = () => {
		row.push(cell);
		cell = '';
		if (row.some((c) => c.trim() !== '')) rows.push({ cells: row, line: rowLine });
		row = [];
	};
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (q) {
			if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
			else if (ch === '"') q = false;
			else {
				if (ch === '\n') line++;
				cell += ch;
			}
		} else if (ch === '"') q = true;
		else if (ch === sep) (row.push(cell), (cell = ''));
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			endRow();
			line++;
			rowLine = line;
		} else cell += ch;
	}
	endRow();
	return rows;
}

export function parseCsv(text: string): string[][] {
	return parseCsvLines(text).map((r) => r.cells);
}

const normHeader = (h: string): string =>
	h
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.trim()
		.replace(/[\s-]+/g, '_');

type Table = { rows: CsvRow[]; col: (names: string[]) => number };

function table(text: string): Table | null {
	const [head, ...rows] = parseCsvLines(text);
	if (!head) return null;
	const keys = head.cells.map(normHeader);
	return { rows, col: (names) => names.map((n) => keys.indexOf(n)).find((i) => i >= 0) ?? -1 };
}

const cell = (r: CsvRow, i: number): string => (i < 0 ? '' : (r.cells[i] ?? '').trim());

const missing = (what: string, aliases: string[]): RowError => ({
	line: 1,
	reason: `falta la columna obligatoria "${what}" (también se acepta: ${aliases.join(', ')})`
});

/**
 * Cartola: fecha, glosa, monto (alias: abono). Si hay columnas separadas de cargo y abono se usa abono.
 * Una fila mala nunca lanza: queda en `errors` con su línea y motivo. Los cargos (monto ≤ 0) se cuentan en `skipped`.
 */
export function parseMovements(text: string): Parsed<Movement> {
	const out: Parsed<Movement> = { rows: [], errors: [], skipped: 0, warnings: [] };
	const t = table(text);
	if (!t) return { ...out, errors: [{ line: 1, reason: 'el archivo está vacío' }] };
	const cFecha = t.col(['fecha']);
	const cGlosa = t.col(['glosa', 'descripcion', 'detalle']);
	const cMonto = t.col(['abono', 'monto']);
	const cCargo = t.col(['cargo']);
	const head: RowError[] = [];
	if (cFecha < 0) head.push(missing('fecha', ['fecha']));
	if (cGlosa < 0) head.push(missing('glosa', ['descripcion', 'detalle']));
	if (cMonto < 0) head.push(missing('monto', ['abono']));
	if (head.length) return { ...out, errors: head };

	t.rows.forEach((r, i) => {
		const errs: string[] = [];
		const fecha = parseDate(cell(r, cFecha));
		if (!fecha) errs.push(cell(r, cFecha) === '' ? 'fecha vacía' : `fecha inválida "${cell(r, cFecha)}"`);
		const raw = cell(r, cMonto);
		let monto = NaN;
		if (raw === '' && cCargo >= 0 && cell(r, cCargo) !== '') {
			out.skipped++; // columna de cargo con valor y abono vacío: no es un abono
			return;
		}
		if (raw === '') errs.push('monto vacío');
		else {
			monto = parseClp(raw);
			if (Number.isNaN(monto)) errs.push(`monto inválido "${raw}"`);
		}
		if (errs.length) return void out.errors.push({ line: r.line, reason: errs.join('; ') });
		if (monto <= 0) return void out.skipped++;
		out.rows.push({ id: '', fecha: fecha as string, glosa: cell(r, cGlosa), monto });
	});
	const ids = movementIds(out.rows);
	out.rows.forEach((r, i) => (r.id = ids[i]));
	out.warnings.push(...duplicateWarnings(out.rows));
	return out;
}

/**
 * Facturas: folio, rut, razon_social (alias: razón social, cliente), monto, emision, vencimiento.
 * Opcionales: tipo_dte (33 por defecto), saldo (por defecto el monto) y folio_referencia.
 */
export function parseInvoices(text: string): Parsed<Invoice> {
	const out: Parsed<Invoice> = { rows: [], errors: [], skipped: 0, warnings: [] };
	const t = table(text);
	if (!t) return { ...out, errors: [{ line: 1, reason: 'el archivo está vacío' }] };
	const c = {
		folio: t.col(['folio']),
		rut: t.col(['rut']),
		razon: t.col(['razon_social', 'cliente']),
		monto: t.col(['monto']),
		emision: t.col(['emision']),
		venc: t.col(['vencimiento']),
		tipo: t.col(['tipo_dte']),
		saldo: t.col(['saldo']),
		ref: t.col(['folio_referencia'])
	};
	const head: RowError[] = [];
	if (c.folio < 0) head.push(missing('folio', ['folio']));
	if (c.rut < 0) head.push(missing('rut', ['rut']));
	if (c.razon < 0) head.push(missing('razon_social', ['razón social', 'cliente']));
	if (c.monto < 0) head.push(missing('monto', ['monto']));
	if (c.emision < 0) head.push(missing('emision', ['emisión']));
	if (c.venc < 0) head.push(missing('vencimiento', ['vencimiento']));
	if (head.length) return { ...out, errors: head };

	const seen = new Map<string, number>();
	t.rows.forEach((r, i) => {
		const errs: string[] = [];
		const folio = cell(r, c.folio);
		if (!folio) errs.push('folio vacío');
		const rut = cell(r, c.rut);
		if (!isValidRut(rut)) errs.push(`RUT inválido "${rut}"`);
		const monto = parseClp(cell(r, c.monto));
		if (!(monto > 0)) errs.push(`monto inválido "${cell(r, c.monto)}"`);
		const emision = parseDate(cell(r, c.emision));
		if (!emision) errs.push(`fecha de emisión inválida "${cell(r, c.emision)}"`);
		const vencimiento = parseDate(cell(r, c.venc));
		if (!vencimiento) errs.push(`fecha de vencimiento inválida "${cell(r, c.venc)}"`);
		const rawTipo = cell(r, c.tipo);
		const tipo = rawTipo === '' ? 33 : Number(rawTipo);
		if (tipo !== 33 && tipo !== 34 && tipo !== 61) errs.push(`tipo_dte inválido "${rawTipo}" (use 33, 34 o 61)`);
		let saldo = monto;
		const rawSaldo = cell(r, c.saldo);
		if (rawSaldo !== '') {
			saldo = parseClp(rawSaldo);
			if (!(saldo >= 0) || saldo > monto) errs.push(`saldo inválido "${rawSaldo}" (debe estar entre 0 y el monto)`);
		}
		const key = `${rut.replace(/[^0-9kK]/g, '').toUpperCase()}|${tipo}|${folio.replace(/^0+(?=\d)/, '')}`;
		if (errs.length === 0 && seen.has(key)) errs.push(`documento duplicado (RUT, tipo y folio ya aparecen en la línea ${seen.get(key)})`);
		if (errs.length) return void out.errors.push({ line: r.line, reason: errs.join('; ') });
		seen.set(key, r.line);
		const ref = cell(r, c.ref);
		out.rows.push({
			id: invoiceId({ rut, tipoDte: tipo as 33 | 34 | 61, folio }),
			folio,
			rut,
			razonSocial: cell(r, c.razon),
			monto,
			emision: emision as string,
			vencimiento: vencimiento as string,
			tipoDte: tipo as 33 | 34 | 61,
			saldo,
			...(ref ? { folioReferencia: ref } : {})
		});
	});
	return out;
}
