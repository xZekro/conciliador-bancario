import type { Invoice, Match, Movement } from './types';
import { formatDate } from './normalize';

const FORMULA = /^[=+\-@\t\r]/;

/**
 * Celda CSV. Texto que empieza con = + - @ tab o CR se prefija con un apóstrofe para que una planilla no lo ejecute como fórmula
 * (inyección CSV); los números no se tocan. Si trae ; comillas o saltos de línea se entrecomilla duplicando las comillas.
 */
export function csvCell(value: string | number): string {
	let s = typeof value === 'number' ? String(value) : value;
	if (typeof value === 'string' && FORMULA.test(s)) s = `'${s}`;
	return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV con ';' (el que usa Excel en configuración chilena) y salto de línea final. */
export function toCsv(rows: (string | number)[][]): string {
	return rows.map((r) => r.map(csvCell).join(';')).join('\n') + '\n';
}

const ESTADO = { auto: 'automático', revisar: 'revisar', aprobado: 'aprobado' } as const;

/** Conciliaciones propuestas como tabla exportable. */
export function matchesRows(matches: Match[], movements: Movement[], invoices: Invoice[]): (string | number)[][] {
	const mov = new Map(movements.map((m) => [m.id, m]));
	const inv = new Map(invoices.map((i) => [i.id, i]));
	return [
		['fecha', 'glosa', 'monto', 'folios', 'tipo', 'puntaje', 'estado', 'motivos'],
		...matches.map((m) => {
			const mv = mov.get(m.movementId);
			return [
				mv ? formatDate(mv.fecha) : '',
				mv?.glosa ?? '',
				mv?.monto ?? 0,
				m.invoiceIds.map((id) => inv.get(id)?.folio ?? '').join(' '),
				m.kind,
				m.score,
				ESTADO[m.status],
				m.reasons.join(' | ')
			];
		})
	];
}
