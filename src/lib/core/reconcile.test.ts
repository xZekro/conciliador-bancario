import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseInvoices, parseMovements, parseCsv } from './csv';
import { cleanRut, findRuts, isValidRut, nameSimilarity, parseClp } from './normalize';
import { reconcile } from './reconcile';

const read = (f: string) => readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8');

describe('normalize', () => {
	it('valida y limpia RUT', () => {
		expect(isValidRut('11.111.111-1')).toBe(true);
		expect(isValidRut('11.111.111-2')).toBe(false);
		expect(cleanRut('11.111.111-1')).toBe('111111111');
	});
	it('encuentra RUT dentro de la glosa, con o sin formato', () => {
		expect(findRuts('TEF 11111111-1 PAGO')).toEqual(['111111111']);
		expect(findRuts('TEF 11.111.111-1 PAGO')).toEqual(['111111111']);
		expect(findRuts('FACT 12345678')).toEqual([]);
	});
	it('interpreta montos chilenos', () => {
		expect(parseClp('$1.234.567')).toBe(1234567);
		expect(parseClp('1234567')).toBe(1234567);
		expect(parseClp('1.234.567,00')).toBe(1234567);
	});
	it('similitud de nombre ignora tildes y sufijos societarios', () => {
		expect(nameSimilarity('AGRICOLA EL BOLDO', 'Agrícola El Boldo Ltda')).toBe(1);
		expect(nameSimilarity('JUAN PEREZ', 'Agrícola El Boldo Ltda')).toBe(0);
	});
});

describe('csv', () => {
	it('respeta comillas y separador ;', () => {
		expect(parseCsv('a;b\n"x;y";2\n')).toEqual([['a', 'b'], ['x;y', '2']]);
	});
});

describe('reconcile (datos de ejemplo)', () => {
	const movs = parseMovements(read('cartola.csv')).rows;
	const invs = parseInvoices(read('facturas.csv')).rows;
	const res = reconcile(movs, invs);
	const byMov = (fecha: string, part: string) => movs.find((m) => m.fecha === fecha && m.glosa.includes(part))!;
	const matchOf = (m: { id: string }) => res.matches.find((x) => x.movementId === m.id);
	const folios = (ids: string[]) => ids.map((id) => invs.find((i) => i.id === id)!.folio).sort();

	it('concilia solo con RUT + folio + nombre automáticamente', () => {
		const m = matchOf(byMov('2026-10-28', 'FACT 1001'))!;
		expect(folios(m.invoiceIds)).toEqual(['1001']);
		expect(m.status).toBe('auto');
		expect(m.reasons.join(' ')).toMatch(/RUT/);
	});
	it('detecta un pago agrupado que cubre 3 facturas', () => {
		const m = matchOf(byMov('2026-11-03', 'MAIPO'))!;
		expect(folios(m.invoiceIds)).toEqual(['1004', '1005', '1006']);
		expect(m.status).toBe('auto');
	});
	it('un pago sin referencias claras queda para revisión, no automático', () => {
		const m = matchOf(byMov('2026-11-04', 'SONRISA'))!;
		expect(folios(m.invoiceIds)).toEqual(['1007']);
		expect(m.status).toBe('revisar');
	});
	it('dos facturas iguales de un mismo cliente: no usa una factura dos veces', () => {
		const used = res.matches.flatMap((m) => m.invoiceIds);
		expect(new Set(used).size).toBe(used.length);
		const m = matchOf(byMov('2026-11-05', 'BOLDO'))!;
		expect(m.invoiceIds).toHaveLength(1);
		expect(m.status).toBe('revisar'); // no puede saber cuál de las dos: lo marca para revisión
		expect(res.unmatchedInvoices.map((i) => i.folio)).toContain('1009');
	});
	it('una glosa con solo la referencia de pago (sin RUT ni nombre) concilia sola', () => {
		const m = matchOf(byMov('2026-11-13', 'F1014-6'))!;
		expect(folios(m.invoiceIds)).toEqual(['1014']);
		expect(m.status).toBe('auto');
		expect(m.reasons).toContain('referencia de pago F1014-6');
	});
	it('ruido bancario y transferencias de terceros quedan sin conciliar', () => {
		const glosas = res.unmatchedMovements.map((m) => m.glosa);
		expect(glosas.some((g) => g.includes('INTERESES'))).toBe(true);
		expect(glosas.some((g) => g.includes('JUAN PEREZ'))).toBe(true);
	});
	it('un monto que no calza nunca se concilia', () => {
		const r = reconcile([{ id: 'x', fecha: '2026-11-01', glosa: 'FACT 1001', monto: 1_189_999 }], invs);
		expect(r.matches).toHaveLength(0);
	});
});
