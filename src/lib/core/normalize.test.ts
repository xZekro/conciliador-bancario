import { describe, expect, it } from 'vitest';
import { findRuts, parseClp, stripRuts } from './normalize';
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
		expect(parseMovements(csv).rows.map((m) => [m.glosa, m.monto])).toEqual([['C', 1190000]]);
	});
});

describe('findRuts', () => {
	it('detecta RUT pegado a letras', () => {
		expect(findRuts('RUT76123450-1')).toEqual(['761234501']);
	});
	it('un RUT sin guion ni puntos solo cuenta con el prefijo RUT', () => {
		expect(findRuts('RUT: 761234501')).toEqual(['761234501']);
		expect(findRuts('rut 761234501')).toEqual(['761234501']);
		expect(findRuts('CTA 761234501')).toEqual([]);
		expect(findRuts('OP 761234501 PAGO')).toEqual([]);
	});
	it('con guion o con puntos no necesita prefijo', () => {
		expect(findRuts('TEF 76123450-1 PAGO')).toEqual(['761234501']);
		expect(findRuts('TEF 76.123.450-1 PAGO')).toEqual(['761234501']);
	});
	it('no corta un número más largo', () => {
		expect(findRuts('OP 9876123450-1')).toEqual([]);
		expect(findRuts('761234501234')).toEqual([]);
	});
	it('ignora números con dígito verificador inválido', () => {
		expect(findRuts('TEF 76123450-2')).toEqual([]);
	});
});

describe('stripRuts', () => {
	it('quita de la glosa solo los RUT válidos', () => {
		expect(stripRuts('TRANSF DE 76123450-1 PAGO').replace(/\s+/g, ' ')).toBe('TRANSF DE PAGO');
		expect(stripRuts('TEF 79.456.780-8 FACT 7')).not.toMatch(/456/);
		expect(stripRuts('OP 12345678 PAGO')).toMatch(/12345678/);
	});
});
