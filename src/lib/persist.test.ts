import { describe, expect, it } from 'vitest';
import { STORAGE_KEY, load, save, type Saved, type Store } from './persist';

const mem = (init: Record<string, string> = {}): Store & { data: Record<string, string> } => {
	const data = { ...init };
	return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};
const sample: Saved = {
	v: 1,
	cartola: 'a;b',
	facturas: 'c;d',
	umbral: 80,
	tolerancia: 5,
	log: [{ seq: 1, at: '2026-12-04', accion: 'aprobar', detalle: 'x', decision: { movementId: 'm_1', invoiceIds: ['i'], accion: 'aprobar' } }]
};

describe('persistencia en el navegador', () => {
	it('sin nada guardado parte de cero y no avisa', () => {
		expect(load(mem())).toEqual({ saved: null, warning: null });
		expect(load(null)).toEqual({ saved: null, warning: null });
	});
	it('guarda y vuelve a leer lo mismo', () => {
		const s = mem();
		expect(save(s, sample)).toBe(true);
		expect(load(s)).toEqual({ saved: sample, warning: null });
	});
	it('JSON corrupto: se descarta y se avisa', () => {
		const r = load(mem({ [STORAGE_KEY]: '{no es json' }));
		expect(r.saved).toBeNull();
		expect(r.warning).toMatch(/dañado/);
	});
	it('JSON válido pero con otra forma o versión: se descarta y se avisa', () => {
		for (const bad of ['[]', '{"v":2}', JSON.stringify({ ...sample, log: 'x' }), JSON.stringify({ ...sample, umbral: '80' }), JSON.stringify({ ...sample, log: [{ seq: 1 }] })])
			expect(load(mem({ [STORAGE_KEY]: bad })).warning, bad).toMatch(/dañado/);
	});
	it('un almacenamiento que falla al leer o escribir no rompe nada', () => {
		const roto: Store = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); } };
		expect(load(roto).warning).toMatch(/No se pudo leer/);
		expect(save(roto, sample)).toBe(false);
	});
});
