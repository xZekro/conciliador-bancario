import { describe, expect, it } from 'vitest';
import { parseCsv, parseInvoices, parseMovements } from './csv';
import { parseDate } from './normalize';

describe('parseDate', () => {
	it.each([
		['2026-11-05', '2026-11-05'],
		['05/11/2026', '2026-11-05'],
		['5-11-2026', '2026-11-05'],
		['5/1/2026', '2026-01-05']
	])('%s → %s', (input, iso) => expect(parseDate(input)).toBe(iso));
	it.each(['31/02/2026', '2026-02-30', '2026-13-01', '00/01/2026', '11/05/26', 'ayer', ''])('rechaza "%s"', (s) =>
		expect(parseDate(s)).toBeNull()
	);
	it('acepta el 29 de febrero solo en año bisiesto', () => {
		expect(parseDate('29/02/2028')).toBe('2028-02-29');
		expect(parseDate('29/02/2027')).toBeNull();
	});
});

describe('parseCsv', () => {
	it('respeta comillas y separador ;', () => {
		expect(parseCsv('a;b\n"x;y";2\n')).toEqual([['a', 'b'], ['x;y', '2']]);
	});
});

describe('parseMovements', () => {
	it.each([
		['fecha;glosa;monto\n2026-11-05;TEF A;1000', '2026-11-05'],
		['fecha;glosa;monto\n05/11/2026;TEF A;1000', '2026-11-05'],
		['fecha;glosa;monto\n05-11-2026;TEF A;1000', '2026-11-05']
	])('normaliza la fecha de %j', (csv, iso) => {
		const r = parseMovements(csv);
		expect(r.errors).toEqual([]);
		expect(r.rows).toEqual([{ id: expect.stringMatching(/^m_[0-9a-f]{8}$/), fecha: iso, glosa: 'TEF A', monto: 1000 }]);
	});
	it('una fecha inexistente es un error con su línea, no una excepción', () => {
		const r = parseMovements('fecha;glosa;monto\n2026-11-05;OK;100\n31/02/2026;MAL;200\n');
		expect(r.rows.map((m) => m.glosa)).toEqual(['OK']);
		expect(r.errors).toEqual([{ line: 3, reason: 'fecha inválida "31/02/2026"' }]);
	});
	it.each(['descripcion', 'descripción', 'detalle'])('acepta el alias "%s" para la glosa', (h) => {
		const r = parseMovements(`fecha;${h};monto\n2026-11-05;TEF;100`);
		expect(r.errors).toEqual([]);
		expect(r.rows[0].glosa).toBe('TEF');
	});
	it('acepta "abono" como monto', () => {
		expect(parseMovements('fecha;glosa;abono\n2026-11-05;TEF;$1.500').rows[0].monto).toBe(1500);
	});
	it('con columnas de cargo y abono usa abono y no cuenta los cargos como error', () => {
		const r = parseMovements('fecha,glosa,cargo,abono\n2026-11-05,PAGO LUZ,5000,\n2026-11-06,TEF,,7000\n');
		expect(r.errors).toEqual([]);
		expect(r.rows.map((m) => m.monto)).toEqual([7000]);
		expect(r.skipped).toBe(1);
	});
	it('falta la columna glosa: error claro, sin excepción', () => {
		const r = parseMovements('fecha;monto\n2026-11-05;100');
		expect(r.rows).toEqual([]);
		expect(r.errors).toHaveLength(1);
		expect(r.errors[0].reason).toMatch(/falta la columna obligatoria "glosa"/);
	});
	it('una fila con monto vacío o ilegible queda en errors', () => {
		const r = parseMovements('fecha;glosa;monto\n2026-11-05;A;\n2026-11-05;B;1.23.456\n2026-11-05;C;100');
		expect(r.rows.map((m) => m.glosa)).toEqual(['C']);
		expect(r.errors.map((e) => [e.line, e.reason])).toEqual([
			[2, 'monto vacío'],
			[3, 'monto inválido "1.23.456"']
		]);
	});
	it('un monto negativo o cero es un cargo: se omite y se cuenta', () => {
		const r = parseMovements('fecha;glosa;monto\n2026-11-05;A;-100\n2026-11-05;B;0');
		expect(r.rows).toEqual([]);
		expect(r.errors).toEqual([]);
		expect(r.skipped).toBe(2);
	});
	it('un archivo vacío devuelve un error, no una excepción', () => {
		expect(parseMovements('').errors[0].reason).toMatch(/vacío/);
	});
	it('la línea del error cuenta los saltos dentro de comillas', () => {
		const r = parseMovements('fecha;glosa;monto\n2026-11-05;"A\nB";100\n2026-11-06;C;x');
		expect(r.errors[0].line).toBe(4);
	});
});

const H = 'folio;rut;razon_social;monto;emision;vencimiento';
describe('parseInvoices', () => {
	it('lee una factura con valores por defecto: tipo 33 y saldo = monto', () => {
		const r = parseInvoices(`${H}\n1001;76.123.450-1;Ferretería Andes;1190000;2026-10-02;2026-11-01`);
		expect(r.errors).toEqual([]);
		expect(r.rows[0]).toMatchObject({ folio: '1001', tipoDte: 33, saldo: 1190000, monto: 1190000 });
	});
	it.each(['cliente', 'razón social', 'razon social'])('acepta el alias "%s" para la razón social', (h) => {
		const r = parseInvoices(`folio;rut;${h};monto;emision;vencimiento\n1;76.123.450-1;Ana;100;2026-10-02;05/11/2026`);
		expect(r.errors).toEqual([]);
		expect(r.rows[0].razonSocial).toBe('Ana');
		expect(r.rows[0].vencimiento).toBe('2026-11-05');
	});
	it('lee las columnas opcionales tipo_dte, saldo y folio_referencia', () => {
		const r = parseInvoices(
			`${H};tipo_dte;saldo;folio_referencia\n501;76.123.450-1;Ana;119000;2026-10-02;2026-11-01;61;;1001\n1002;76.123.450-1;Ana;500;2026-10-02;2026-11-01;;200;`
		);
		expect(r.errors).toEqual([]);
		expect(r.rows[0]).toMatchObject({ tipoDte: 61, saldo: 119000, folioReferencia: '1001' });
		expect(r.rows[1]).toMatchObject({ tipoDte: 33, saldo: 200 });
		expect(r.rows[1].folioReferencia).toBeUndefined();
	});
	it('reporta cada fila mala con su línea y sigue con el resto', () => {
		const r = parseInvoices(
			[
				H,
				'1;76.123.450-1;Ana;100;2026-10-02;2026-11-01',
				';76.123.450-1;Ana;100;2026-10-02;2026-11-01',
				'3;76.123.450-9;Ana;100;2026-10-02;2026-11-01',
				'4;76.123.450-1;Ana;;2026-10-02;2026-11-01',
				'5;76.123.450-1;Ana;100;31/02/2026;2026-11-01',
				'7;76.123.450-1;Ana;100;2026-10-02;2026-11-01'
			].join('\n')
		);
		expect(r.rows.map((f) => f.folio)).toEqual(['1', '7']);
		expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5, 6]);
		expect(r.errors[0].reason).toBe('folio vacío');
		expect(r.errors[1].reason).toMatch(/RUT inválido/);
	});
	it('rechaza un tipo_dte desconocido, un saldo mayor al monto y un documento duplicado', () => {
		const r = parseInvoices(
			`${H};tipo_dte;saldo\n1;76.123.450-1;A;100;2026-10-02;2026-11-01;39;\n2;76.123.450-1;A;100;2026-10-02;2026-11-01;33;150\n3;76.123.450-1;A;100;2026-10-02;2026-11-01;33;\n003;76.123.450-1;A;100;2026-10-02;2026-11-01;33;`
		);
		expect(r.rows.map((f) => f.folio)).toEqual(['3']);
		expect(r.errors.map((e) => e.reason)).toEqual([
			expect.stringMatching(/tipo_dte inválido/),
			expect.stringMatching(/saldo inválido/),
			expect.stringMatching(/documento duplicado/)
		]);
	});
	it('una factura y una nota de crédito pueden compartir folio', () => {
		const r = parseInvoices(
			`${H};tipo_dte\n501;76.123.450-1;A;100;2026-10-02;2026-11-01;33\n501;76.123.450-1;A;100;2026-10-02;2026-11-01;61`
		);
		expect(r.errors).toEqual([]);
		expect(r.rows).toHaveLength(2);
	});
	it('falta una columna obligatoria: error claro', () => {
		const r = parseInvoices('folio;rut;monto\n1;76.123.450-1;100');
		expect(r.rows).toEqual([]);
		expect(r.errors.map((e) => e.reason).join('|')).toMatch(/razon_social/);
	});
});
