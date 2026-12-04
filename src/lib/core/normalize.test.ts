import { describe, expect, it } from 'vitest';
import { parseClp } from './normalize';
import { parseMovements } from './csv';

describe('parseClp', () => {
	it.each([
		['$1.234.567', 1234567],
		['1234567', 1234567],
		['1.234.567,00', 1234567],
		['1190000.00', 1190000],
		['1,190,000', 1190000],
		['-1.000', -1000],
		['$ 45.000', 45000],
		['1.190', 1190], // 3 dígitos tras el único separador: miles
		['1190,5', NaN] // 1-2 dígitos: decimal distinto de 0
	])('%j → %j', (input, expected) => {
		expect(parseClp(input)).toBe(expected);
	});

	it('rechaza decimales distintos de 0 (CLP es entero)', () => {
		expect(parseClp('1.190.000,50')).toBeNaN();
		expect(parseClp('1190000.5')).toBeNaN();
	});
	it('acepta decimales en cero', () => {
		expect(parseClp('1.190.000,00')).toBe(1190000);
		expect(parseClp('1190000.0')).toBe(1190000);
	});
	it('vacío o sin dígitos → NaN', () => {
		expect(parseClp('')).toBeNaN();
		expect(parseClp('   ')).toBeNaN();
		expect(parseClp('$')).toBeNaN();
		expect(parseClp('-')).toBeNaN();
	});
	it('formatos ambiguos o mal formados → NaN en vez de adivinar', () => {
		expect(parseClp('1.23.456')).toBeNaN();
		expect(parseClp('12,3456')).toBeNaN();
	});
});

describe('csv: montos inválidos se filtran', () => {
	it('una fila con monto vacío o ilegible no se convierte en movimiento', () => {
		const csv = 'fecha;glosa;monto\n2026-11-01;A;\n2026-11-01;B;1.190.000,50\n2026-11-01;C;1190000.00\n';
		expect(parseMovements(csv).map((m) => [m.glosa, m.monto])).toEqual([['C', 1190000]]);
	});
});
