import { cleanRut, formatClp, normFolio } from './normalize';
import type { Invoice } from './types';

/**
 * FNV-1a de 32 bits sobre los caracteres UTF-16 de la cadena, en hexadecimal de 8 dígitos.
 * No es criptográfico: solo da identificadores cortos y estables para decisiones guardadas.
 */
export function fnv1a(s: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h.toString(16).padStart(8, '0');
}

/** Identidad de un documento: RUT limpio, tipo y folio sin ceros ("76123450-1|33|1001"). Una NC y una factura con el mismo folio no chocan. */
export function invoiceId(i: Pick<Invoice, 'rut' | 'tipoDte' | 'folio'>): string {
	const rut = cleanRut(i.rut);
	return `${rut.slice(0, -1)}-${rut.slice(-1)}|${i.tipoDte}|${normFolio(i.folio)}`;
}

/**
 * Ids de abonos: hash de fecha|monto|glosa más el n.º de ocurrencia (1, 2…) entre los abonos idénticos.
 * No dependen del orden de las filas; los idénticos se numeran en el orden en que aparecen.
 */
export function movementIds(rows: { fecha: string; monto: number; glosa: string }[]): string[] {
	const seen = new Map<string, number>();
	return rows.map((r) => {
		const base = `${r.fecha}|${r.monto}|${r.glosa}`;
		const n = (seen.get(base) ?? 0) + 1;
		seen.set(base, n);
		return `m_${fnv1a(`${base}|${n}`)}`;
	});
}

/** Avisos de abonos idénticos (mismo día, monto y glosa): pueden ser un duplicado de la cartola o dos pagos reales. */
export function duplicateWarnings(rows: { fecha: string; monto: number; glosa: string }[]): string[] {
	const counts = new Map<string, { n: number; r: (typeof rows)[number] }>();
	for (const r of rows) {
		const k = `${r.fecha}|${r.monto}|${r.glosa}`;
		const e = counts.get(k);
		if (e) e.n++;
		else counts.set(k, { n: 1, r });
	}
	return [...counts.values()]
		.filter((e) => e.n > 1)
		.map(({ n, r }) => {
			const [y, m, d] = r.fecha.split('-');
			return `Hay ${n} abonos idénticos del ${d}-${m}-${y} por ${formatClp(r.monto)} ("${r.glosa}"): puede ser un duplicado o dos pagos reales; se tratan como distintos.`;
		});
}
