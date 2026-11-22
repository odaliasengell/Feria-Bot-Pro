import { describe, expect, it } from 'vitest';
import { crearExcel } from './excel';

/** El .xlsx se arma sin comprimir («store»), así que su texto se puede leer directo del ZIP. */
async function contenido(blob: Blob): Promise<{ bytes: Uint8Array; texto: string }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, texto: new TextDecoder().decode(bytes) };
}

describe('crearExcel', () => {
  it('genera un ZIP con las partes de un .xlsx', async () => {
    const blob = crearExcel([['Nombre'], ['Ana']]);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const { bytes, texto } = await contenido(blob);
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]); // «PK»: cabecera ZIP
    for (const parte of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml']) {
      expect(texto).toContain(parte);
    }
  });

  it('cada valor queda en su propia columna', async () => {
    const { texto } = await contenido(crearExcel([['Código', 'Nombre', 'Ciudad'], ['FB-7K3PQX', 'Ana', 'Quito']]));
    expect(texto).toContain('<c r="A2"');
    expect(texto).toContain('<c r="B2"');
    expect(texto).toContain('<c r="C2"');
  });

  it('teléfonos, RUC y códigos van como texto (sin perder el + ni los ceros)', async () => {
    const { texto } = await contenido(crearExcel([['Teléfono', 'RUC'], ['+593991234567', '0990012345001']]));
    expect(texto).toContain('t="inlineStr"><is><t xml:space="preserve">+593991234567</t>');
    expect(texto).toContain('>0990012345001<');
  });

  it('escapa los caracteres especiales del XML', async () => {
    const { texto } = await contenido(crearExcel([['Empresa'], ['Pérez & Hijos <S.A.>']]));
    expect(texto).toContain('Pérez &amp; Hijos &lt;S.A.&gt;');
  });

  it('usa el nombre de hoja indicado', async () => {
    const { texto } = await contenido(crearExcel([['A']], { hoja: 'Visitantes' }));
    expect(texto).toContain('name="Visitantes"');
  });

  it('más de 26 columnas: AA, AB…', async () => {
    const fila = Array.from({ length: 28 }, (_, i) => `c${i}`);
    const { texto } = await contenido(crearExcel([fila, fila]));
    expect(texto).toContain('<c r="AB2"');
  });
});
