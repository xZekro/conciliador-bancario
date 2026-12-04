import { describe, expect, it } from 'vitest';
import { fnv1a } from './ids';
import { parseInvoices, parseMovements } from './csv';

describe('fnv1a', () => {
	it('valores conocidos de FNV-1a de 32 bits', () => {
		expect(fnv1a('')).toBe('811c9dc5');
		expect(fnv1a('a')).toBe('e40c292c');
		expect(fnv1a('foobar')).toBe('bf9cf968');
	});
	it('distingue cadenas distintas y es determinista', () => {
		expect(fnv1a('2026-11-05|1428000|TRANSF')).toBe(fnv1a('2026-11-05|1428000|TRANSF'));
		expect(fnv1a('x')).not.toBe(fnv1a('y'));
	});
});

const CARTOLA = 'fecha;glosa;monto\n2026-11-05;TRANSF A;1000\n2026-11-06;TRANSF B;2000\n2026-11-07;TRANSF C;3000\n';
const reorder = 'fecha;glosa;monto\n2026-11-07;TRANSF C;3000\n2026-11-05;TRANSF A;1000\n2026-11-06;TRANSF B;2000\n';

describe('ids de abonos', () => {
	it('no dependen del orden de las filas', () => {
		const a = parseMovements(CARTOLA).rows;
		const b = parseMovements(reorder).rows;
		const idOf = (rows: typeof a, glosa: string) => rows.find((r) => r.glosa === glosa)?.id;
		for (const g of ['TRANSF A', 'TRANSF B', 'TRANSF C']) expect(idOf(a, g)).toBe(idOf(b, g));
	});
	it('no cambian al agregar filas nuevas', () => {
		const before = parseMovements(CARTOLA).rows.map((r) => r.id);
		const after = parseMovements(CARTOLA + '2026-11-08;TRANSF D;4000\n').rows.map((r) => r.id);
		expect(after.slice(0, 3)).toEqual(before);
	});
	it('dos abonos idénticos reciben ids distintos y estables (n.º de ocurrencia)', () => {
		const dup = 'fecha;glosa;monto\n2026-11-05;TRANSF A;1000\n2026-11-05;TRANSF A;1000\n';
		const r = parseMovements(dup);
		expect(new Set(r.rows.map((x) => x.id)).size).toBe(2);
		expect(parseMovements(dup).rows.map((x) => x.id)).toEqual(r.rows.map((x) => x.id));
	});
	it('avisa de abonos idénticos sin descartarlos', () => {
		const dup = 'fecha;glosa;monto\n2026-11-05;TRANSF A;1.428.000\n2026-11-05;TRANSF A;1.428.000\n';
		const r = parseMovements(dup);
		expect(r.rows).toHaveLength(2);
		expect(r.warnings).toEqual(['Hay 2 abonos idénticos del 05-11-2026 por $1.428.000 ("TRANSF A"): puede ser un duplicado o dos pagos reales; se tratan como distintos.']);
	});
	it('sin duplicados no hay avisos', () => {
		expect(parseMovements(CARTOLA).warnings).toEqual([]);
	});
});

const INV = (rows: string) => `folio;rut;razon_social;monto;emision;vencimiento;tipo_dte\n${rows}`;
describe('ids de facturas', () => {
	it('salen de RUT, tipo y folio, no de la posición', () => {
		const a = parseInvoices(INV('1001;76.123.450-1;A;100;2026-10-01;2026-10-31;33\n1002;79.456.780-8;B;200;2026-10-01;2026-10-31;33\n')).rows;
		const b = parseInvoices(INV('1002;79.456.780-8;B;200;2026-10-01;2026-10-31;33\n1001;76.123.450-1;A;100;2026-10-01;2026-10-31;33\n')).rows;
		expect(a.find((i) => i.folio === '1001')?.id).toBe(b.find((i) => i.folio === '1001')?.id);
		expect(a[0].id).toBe('76123450-1|33|1001');
	});
	it('una NC con el mismo folio que una factura tiene otro id', () => {
		const r = parseInvoices(INV('501;76.123.450-1;A;100;2026-10-01;2026-10-31;33\n501;76.123.450-1;A;50;2026-10-01;2026-10-31;61\n')).rows;
		expect(r[0].id).not.toBe(r[1].id);
	});
});
