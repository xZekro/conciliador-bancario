/** PRNG con semilla (mulberry32): rápido, de 32 bits y suficiente para datos sintéticos reproducibles. */
export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface Rng {
	next(): number;
	/** Entero en [min, max], ambos incluidos. */
	int(min: number, max: number): number;
	chance(p: number): boolean;
	pick<T>(xs: readonly T[]): T;
	/** Copia mezclada (Fisher-Yates). */
	shuffle<T>(xs: readonly T[]): T[];
}

export function rng(seed: number): Rng {
	const next = mulberry32(seed);
	const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
	return {
		next,
		int,
		chance: (p) => next() < p,
		pick: (xs) => xs[int(0, xs.length - 1)],
		shuffle: (xs) => {
			const a = [...xs];
			for (let i = a.length - 1; i > 0; i--) {
				const j = int(0, i);
				[a[i], a[j]] = [a[j], a[i]];
			}
			return a;
		}
	};
}
