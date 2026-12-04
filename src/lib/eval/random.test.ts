import { describe, expect, it } from 'vitest';
import { mulberry32, rng } from './random';

describe('mulberry32', () => {
	it('misma semilla, misma secuencia', () => {
		const a = mulberry32(42);
		const b = mulberry32(42);
		expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
	});
	it('semillas distintas, secuencias distintas', () => {
		expect(mulberry32(1)()).not.toBe(mulberry32(2)());
	});
	it('valor conocido (fija el algoritmo)', () => {
		expect(mulberry32(1)()).toBeCloseTo(0.6270739405881613, 12);
	});
	it('produce valores en [0, 1)', () => {
		const r = mulberry32(7);
		for (let i = 0; i < 1000; i++) {
			const x = r();
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(1);
		}
	});
});

describe('rng', () => {
	it('int respeta el rango inclusivo y pick/shuffle son deterministas', () => {
		const a = rng(9);
		const b = rng(9);
		const xs = Array.from({ length: 200 }, () => a.int(3, 5));
		expect(Math.min(...xs)).toBe(3);
		expect(Math.max(...xs)).toBe(5);
		for (let i = 0; i < 200; i++) b.int(3, 5);
		expect(Array.from({ length: 10 }, () => a.pick(['x', 'y', 'z']))).toEqual(Array.from({ length: 10 }, () => b.pick(['x', 'y', 'z'])));
		expect(rng(3).shuffle([1, 2, 3, 4, 5])).toEqual(rng(3).shuffle([1, 2, 3, 4, 5]));
		expect([...rng(3).shuffle([1, 2, 3, 4, 5])].sort()).toEqual([1, 2, 3, 4, 5]);
	});
});
