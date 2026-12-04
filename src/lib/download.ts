/** Baja un texto como archivo desde el navegador. Solo la UI lo usa. */
export function download(nombre: string, texto: string, tipo = 'text/csv;charset=utf-8'): void {
	// BOM para que Excel abra bien las tildes.
	const url = URL.createObjectURL(new Blob(['﻿', texto], { type: tipo }));
	const a = document.createElement('a');
	a.href = url;
	a.download = nombre;
	a.click();
	URL.revokeObjectURL(url);
}
