// Instructivos «▷ Ver cómo se hace» (04/12/2026): quién los ve y que el catálogo esté completo y ordenado.
import { describe, it, expect } from 'vitest';
import { helpGroups } from '../../src/online/help.js';
import CATALOG from '../../src/online/help-catalog.js';
const u = (role, perms) => ({ status: 'ACTIVO', role, effective_permissions: perms });
describe('instructivos · visibilidad por rol', () => {
  it('transportistas (externo e interno) no ven ninguno, aunque tengan permisos', () => {
    expect(helpGroups(u('TRANSPORTISTA', ['routes.create']))).toEqual([]);
    expect(helpGroups(u('TRANSPORTISTA_INTERNO', ['com.track']))).toEqual([]);
  });
  it('cada grupo sale de un permiso: Depósito, Comercial, aprobación, Administración', () => {
    expect(helpGroups(u('OPERARIO_DEPOSITO', ['routes.create', 'com.track']))).toEqual(['deposito', 'seguimiento']);
    expect(helpGroups(u('COMERCIAL', ['com.request']))).toEqual(['comercial']);
    expect(helpGroups(u('SOLO_LECTURA', ['com.approve']))).toEqual(['aprobacion']);
    expect(helpGroups(u('ADMIN', ['routes.create', 'com.approve']))).toContain('administracion');
    expect(helpGroups(null)).toEqual([]);
  });
});
describe('instructivos · catálogo generado', () => {
  const ids = Object.keys(CATALOG);
  it('cada instructivo tiene video, subtítulos, capítulos y pasos con tiempos crecientes', () => {
    for (const id of ids) {
      const it = CATALOG[id];
      expect(it.video).toBe('instructivos/' + id + '.mp4'); expect(it.vtt).toBe('instructivos/' + id + '.vtt');
      expect(it.steps.length).toBeGreaterThan(1);
      it.steps.forEach((s, i) => { expect(s.text.length).toBeGreaterThan(5); if (i) expect(s.start).toBeGreaterThan(it.steps[i - 1].start); });
      it.chapters.forEach(c => expect(it.steps.some(s => s.chapter === c.id && s.start === c.start)).toBe(true));
      expect(it.duration).toBeGreaterThan(it.steps[it.steps.length - 1].start);
    }
  });
});
