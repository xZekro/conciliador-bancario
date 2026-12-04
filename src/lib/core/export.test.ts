import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';
import { cobranzaRows, csvCell, toCsv } from './export';

describe('csvCell', () => {
	it('deja el texto simple tal cual', () => {
		expect(csvCell('hola')).toBe('hola');
		expect(csvCell(1234)).toBe('1234');
	});
	it('entrecomilla y duplica comillas si hay ; comillas o saltos de línea', () => {
		expect(csvCell('a;b')).toBe('"a;b"');
		expect(csvCell('di "hola"')).toBe('"di ""hola"""');
		expect(csvCell('a\nb')).toBe('"a\nb"');
	});
	it.each(['=1+1', '+1', '-1', '@SUMA(A1)', '\tx', '\rx'])('neutraliza el inicio "%s" con un apóstrofe', (v) => {
		expect(csvCell(v).replace(/^"|"$/g, '')).toMatch(/^'/);
	});
	it('un número negativo (no texto) no se altera', () => {
		expect(csvCell(-1500)).toBe('-1500');
	});
});

describe('toCsv', () => {
	it('separa con ; y termina con salto de línea', () => {
		expect(toCsv([['a', 'b'], ['1', '2']])).toBe('a;b\n1;2\n');
	});
	it('ida y vuelta con parseCsv', () => {
		const rows = [['fecha', 'glosa', 'monto'], ['2026-11-05', 'TRANSF; "X"\nlínea 2', '1428000']];
		expect(parseCsv(toCsv(rows))).toEqual(rows);
	});
	it('un valor malicioso sale neutralizado y no empieza con = + - @', () => {
		const evil = '=HYPERLINK("http://x","clic")';
		const out = toCsv([['glosa'], [evil]]);
		const cell = parseCsv(out)[1][0];
		expect(cell).toBe(`'${evil}`);
		expect(/^[=+\-@\t\r]/.test(cell)).toBe(false);
	});
});

describe('cobranzaRows', () => {
	it('una fila por factura con la prioridad del cliente y sin apóstrofes en los números', () => {
		const rows = cobranzaRows([
			{
				rut: '76.123.450-1',
				razonSocial: '=HYPERLINK("x")',
				totalSaldo: 5,
				totalVencido: 5,
				prioridad: { ponderado: 5, vencidas: 1, puntaje: 6, explicacion: '' },
				facturas: [{ invoiceId: 'a', folio: '1001', vencimiento: '2026-11-01', saldo: 5, dias: 33, tramo: '31-60', referencia: 'F1001-4' }]
			}
		]);
		expect(rows[1]).toEqual(['76.123.450-1', '=HYPERLINK("x")', '1001', '01-11-2026', 5, 33, '31-60', 'F1001-4', 6]);
		expect(toCsv(rows).split('\n')[1]).toBe(`76.123.450-1;"'=HYPERLINK(""x"")";1001;01-11-2026;5;33;31-60;F1001-4;6`);
	});
});
