// SOLO PRUEBAS LOCALES · Constructor en un clic: base de Work + la MISMA cadena que producción (comercial, DNI, índice de pedidos y piso). Datos ficticios.
import EmbeddedPostgres from '../tooling/node_modules/embedded-postgres/dist/index.js';
import pg from '../tooling/node_modules/pg/lib/index.js';
import { readFileSync, rmSync, readdirSync } from 'node:fs';
const vars = {};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
export const CADENA = [
  ...readdirSync('propuestas/comercial').filter(f => /^2026120100(0[1-9]|1[0-3])00_.*\.sql$/.test(f)).sort().map(f => 'propuestas/comercial/' + f),
  'supabase/migrations/20261119190000_kpi_cobertura_historica_verificada.sql',
  'supabase/migrations/20261119191000_kpi_comprobantes_por_dni.sql',
  'propuestas/comercial/20261201001400_comercial_documento_dni.sql',
  'propuestas/noc_saldo/00_conciliacion_por_lote.sql',
  'propuestas/noc_saldo/01_indice_pedidos.sql',
  'propuestas/noc_saldo/produccion/20261130185417_activar_piso_exigible_publicacion_revision_externo.sql',
  'propuestas/noc_saldo/produccion/20261130200450_noc_publication_nonblocking_operator_override.sql',
  'QA/un_clic/prod_defs.sql',
];
export async function base({ dir = '/tmp/okd-unclic', port = 55447, aplicar = [] } = {}) {
  rmSync(dir, { recursive: true, force: true });
  const server = new EmbeddedPostgres({ databaseDir: dir, port, user: 'postgres', password: 'x', persistent: true, createPostgresUser: false,
    postgresFlags: ['-c', 'unix_socket_directories=', '-c', 'listen_addresses=127.0.0.1'], initdbFlags: ['--locale=C', '--encoding=UTF8'] });
  await server.initialise(); await server.start();
  const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres' }); await c.connect(); c.on('error', () => {});
  for (const f of ['QA/base_setup.sql', 'QA/storage_stub.sql']) await c.query(pre(readFileSync(f, 'utf8')));
  for (const f of [...CADENA, ...aplicar]) { try { await c.query(pre(readFileSync(f, 'utf8'))); } catch (e) { throw new Error(f + ': ' + e.message); } }
  return { c, async fin() { try { await c.end(); } catch { } await server.stop(); rmSync(dir, { recursive: true, force: true }); } };
}
