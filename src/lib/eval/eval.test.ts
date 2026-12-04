import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reconcile } from '../core/reconcile';
import { generate } from './generate';
import { evaluate, type Evaluation, type Metrics } from './metrics';

/**
 * Evaluación con datos sintéticos etiquetados (semillas 1, 2 y 3, ~300 abonos cada una).
 * Escribe docs/metrics.md y falla si la precisión de los 'auto' baja de 99 % o si la semilla 1
 * tiene algún 'auto' equivocado. La cobertura solo se informa: no es un criterio de aprobación.
 */
const SEEDS = [1, 2, 3];
const N = 300;
/** Tolerancia con la que se evalúa (la familia `tolerancia` genera diferencias de $1 a $10). */
const TOLERANCIA = 10;

/** Limitaciones conocidas: se muestran en docs/metrics.md. Si un caso falla, se documenta acá; no se ajusta el generador para esconderlo. */
export const KNOWN_LIMITATIONS: string[] = [
	'Los datos son sintéticos: los nombres, glosas y montos salen de un generador propio. La precisión medida es la de ese mundo simulado; con una cartola real puede ser menor.',
	'`montos_repetidos`: si dos clientes deben el mismo monto y la glosa no dice quién paga, el abono queda sin propuesta (el puntaje máximo es 50, bajo el mínimo de 55). Es lo conservador, pero deja el trabajo al humano.',
	'`solo_nombre_truncado` y `folio_corto` nunca llegan a "auto" (máximo ~70 puntos): sin RUT el sistema siempre pide revisión.',
	'`folio_contradictorio` con tolerancia activa: si la factura que cita la glosa difiere en $1 del abono, el sistema propone esa (tolerancia, "revisar") y no la de monto exacto. Es una ambigüedad real —el pagador dice una factura y el monto dice otra— y siempre queda en revisión, pero la propuesta puede ser la equivocada.',
	'Los abonos con ruido bancario o de terceros cuyo monto coincide por azar con una factura quedan sin propuesta porque no tienen RUT ni folio que los respalde; si lo tuvieran, el sistema no puede saber que es un tercero.'
];

const pct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(1)} %`);

function row(label: string, m: Metrics): string {
	return `| ${label} | ${m.total} | ${m.nAuto} | ${m.autoWrong} | ${pct(m.autoPrecision)} | ${m.nRevisar} | ${pct(m.revisarPrecision)} | ${pct(m.coverage)} | ${pct(m.autoCoverage)} |`;
}

const HEAD = '| | Abonos | Auto | Auto incorrectos | Precisión auto | Revisar | Precisión revisar | Cobertura | Cobertura auto |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|';

function render(runs: { seed: number; ev: Evaluation }[]): string {
	const families = [...new Set(runs.flatMap((r) => Object.keys(r.ev.byFamily)))];
	const out = [
		'# Métricas del conciliador',
		'',
		'Generado por `npm run eval` (`src/lib/eval/eval.test.ts`) con datos sintéticos etiquetados y tolerancia de $10. No editar a mano.',
		'',
		'- **Precisión auto**: de los abonos que el sistema concilió solo, cuántos eran correctos. Un "auto" sobre un abono que no debía conciliarse, o sobre un caso ambiguo, cuenta como incorrecto.',
		'- **Auto incorrectos**: el número que importa. Cada uno es un error que nadie revisó.',
		'- **Cobertura**: abonos con respuesta esperada para los que hay una propuesta correcta (auto o revisar).',
		'- **Cobertura auto**: abonos no ambiguos que se concilian sin intervención humana.',
		'',
		'## Resultado general',
		'',
		HEAD,
		...runs.map((r) => row(`semilla ${r.seed}`, r.ev.overall)),
		'',
		'## Por familia',
		''
	];
	for (const r of runs) {
		out.push(`### Semilla ${r.seed}`, '', HEAD.replace('| |', '| Familia |'), ...families.filter((f) => r.ev.byFamily[f]).map((f) => row(f, r.ev.byFamily[f])), '');
	}
	out.push('## Limitaciones conocidas', '', ...KNOWN_LIMITATIONS.map((l) => `- ${l}`), '');
	return out.join('\n');
}

describe('evaluación con datos etiquetados', () => {
	const runs = SEEDS.map((seed) => {
		const g = generate(seed, { movements: N });
		return { seed, ev: evaluate(reconcile(g.movements, g.invoices, { tolerancia: TOLERANCIA, aliases: g.aliases }), g.labels) };
	});

	it('escribe docs/metrics.md', () => {
		mkdirSync('docs', { recursive: true });
		writeFileSync('docs/metrics.md', render(runs));
	});

	it('la precisión de los auto es al menos 99 % en cada semilla', () => {
		for (const { seed, ev } of runs) expect(ev.overall.autoPrecision ?? 1, `semilla ${seed}`).toBeGreaterThanOrEqual(0.99);
	});

	it('la semilla 1 no tiene ningún auto equivocado', () => {
		expect(runs[0].ev.overall.autoWrong).toBe(0);
	});

	it('invariantes sobre datos generados: lo aplicado calza con el abono, no hay saldos negativos y parcial/tolerancia nunca son auto', () => {
		for (const seed of SEEDS) {
			const g = generate(seed, { movements: N });
			const r = reconcile(g.movements, g.invoices, { tolerancia: TOLERANCIA, aliases: g.aliases });
			const monto = new Map(g.movements.map((m) => [m.id, m.monto]));
			for (const m of r.matches) {
				const aplicado = Object.values(m.aplicado).reduce((a, b) => a + b, 0);
				const abono = monto.get(m.movementId) ?? NaN;
				expect(Math.abs(aplicado - abono), `seed ${seed} ${m.movementId}`).toBeLessThanOrEqual(m.kind === 'tolerancia' ? TOLERANCIA : 0);
				if (m.kind === 'parcial' || m.kind === 'tolerancia') expect(m.status).toBe('revisar');
			}
			for (const [id, saldo] of Object.entries(r.saldos)) expect(saldo, `saldo de ${id}`).toBeGreaterThanOrEqual(0);
		}
	});

	it('referencia: los errores de tipeo existen en los datos y ninguno termina en auto', () => {
		let typos = 0;
		for (const seed of SEEDS) {
			const g = generate(seed, { movements: N });
			const r = reconcile(g.movements, g.invoices, { tolerancia: TOLERANCIA, aliases: g.aliases });
			for (const l of g.labels.filter((x) => x.family === 'referencia' && x.mustReview)) {
				typos++;
				expect(r.matches.find((m) => m.movementId === l.movementId)?.status ?? 'revisar', `semilla ${seed} ${l.movementId}`).not.toBe('auto');
			}
		}
		expect(typos).toBeGreaterThan(0);
	});

	it('alias: los pagadores confirmados existen en los datos, suman y nunca terminan en auto', () => {
		let casos = 0;
		for (const seed of SEEDS) {
			const g = generate(seed, { movements: N });
			const r = reconcile(g.movements, g.invoices, { tolerancia: TOLERANCIA, aliases: g.aliases });
			for (const l of g.labels.filter((x) => x.family === 'alias')) {
				casos++;
				const m = r.matches.find((x) => x.movementId === l.movementId);
				expect(m?.status, `semilla ${seed} ${l.movementId}`).toBe('revisar');
				expect(m?.reasons.join(' ')).toMatch(/alias confirmado el 01-09-2026/);
			}
		}
		expect(casos).toBeGreaterThan(0);
	});

	it('hay autos suficientes para que la métrica signifique algo', () => {
		for (const { ev } of runs) expect(ev.overall.nAuto).toBeGreaterThan(50);
	});
});
