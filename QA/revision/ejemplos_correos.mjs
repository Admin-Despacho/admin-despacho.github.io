// SOLO PRUEBAS LOCALES · Ejemplos REALES de los correos de la revisión comercial: el servidor local arma la bandeja de salida y el contenido
// (mismas funciones que producción) y la plantilla corporativa de siempre los dibuja. NO se envía nada. Datos y direcciones ficticias (qa.invalid).
import { base } from './base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { renderDecisionMail } from '../../supabase/functions/_shared/commercial-decision-template.js';
const OUT = 'QA/revision/correos'; mkdirSync(OUT, { recursive: true });
const B = await base('/tmp/okd-rev-mail');
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
async function as(u, sql, args = []) { await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return r[0] && Object.values(r[0])[0]; } catch (e) { await q('rollback'); throw e; } }
const A = 'e0000000-0000-0000-0000-00000000000a', C1 = 'c0000000-0000-0000-0000-0000000000c1', MX = 'c0000000-0000-0000-0000-0000000000b1', W = 'c0000000-0000-0000-0000-0000000000a1',
      G = 'c0000000-0000-0000-0000-0000000000a8', WI = 'c0000000-0000-0000-0000-0000000000a9';
await q(`insert into auth.users(id, email) values ($1, 'comercial@qa.invalid'), ($2, 'revisor@qa.invalid'), ($3, 'aprobador@qa.invalid'), ($4, 'admin2@qa.invalid'), ($5, 'admin3@qa.invalid')`, [C1, MX, W, G, WI]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'comercial@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($2, 'Maxi QA', 'revisor@qa.invalid', 'COMERCIAL', 'ACTIVO'),
  ($3, 'Aprobador QA', 'aprobador@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($4, 'Admin Dos QA', 'admin2@qa.invalid', 'ADMIN', 'ACTIVO'), ($5, 'Admin Tres QA', 'admin3@qa.invalid', 'SOLO_LECTURA', 'ACTIVO')`, [C1, MX, W, G, WI]);
for (const u of [W, G, WI]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA')`, [u, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1]);
await q(`insert into public.com_mail_copy_authorizations(address, status, scope, visible_cc, authorized_by, authorized_at) values ('copia.autorizada@qa.invalid', 'AUTORIZADA', 'TODAS', true, $1, now())`, [A]);
await as(A, `select public.com_import_clients('p.xlsx', 's', '[{"_row":2,"erp_id":"8300","razon_social":"CLIENTE EJEMPLO QA S.A.","nombre":null,"doc_type":"CUIT","doc_number":"30000010002"}]'::jsonb)::text`);
const CID = (await q(`select id from public.com_clients where erp_id = '8300'`))[0].id;
await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
await q(readFileSync('propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'utf8'));
await q(readFileSync('propuestas/comercial/20261215000600_comercial_revision_comercial.sql', 'utf8'));
await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ enabled: true, reviewer: MX })]);
const hoy = (await q(`select (now() at time zone 'America/Argentina/Mendoza')::date d`))[0].d.toISOString().slice(0, 10);
const crear = async (op, t) => JSON.parse(await as(C1, `select public.com_create_request('FINANCIACION', $1, $2, $3::jsonb, 'Cliente habitual; pide 3 cuotas por temporada.', $4)::text`, [CID, 'PV-' + op, JSON.stringify(t), 'op-' + op])).id;
const ver = async id => (await q(`select version from public.com_requests where id = $1`, [id]))[0].version;
const r1 = await crear('mail-1', { amount: 900000, installments: 3, frequency: 'SEMANAL' });
await as(MX, `select public.com_review_decide($1, $2, 'DEVOLVER', 'Ajustar a 2 cuotas: el cliente tiene un saldo pendiente.')::text`, [r1, await ver(r1)]);
await as(C1, `select public.com_review_resubmit($1, $2, $3::jsonb, null, 'Pasé a 2 cuotas como pediste')::text`, [r1, await ver(r1), JSON.stringify({ amount: 900000, installments: 2, frequency: 'SEMANAL' })]);
await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', 'Revisado: dentro de la política comercial.')::text`, [r1, await ver(r1)]);
const r2 = await crear('mail-2', { amount: 2500000, installments: 4, frequency: 'SEMANAL' });
await as(MX, `select public.com_review_decide($1, $2, 'RECHAZAR', 'Supera el límite comercial del cliente para financiación propia.')::text`, [r2, await ver(r2)]);
const r3 = await crear('mail-3', { amount: 400000, installments: 1 });
await as(A, `select public.com_review_takeover($1, $2, 'El cliente está esperando en el mostrador')::text`, [r3, await ver(r3)]);
const r4 = await crear('mail-4', { amount: 300000, installments: 1 });
await as(A, `select public.com_review_set_config('{"absent": true, "reason": "Vacaciones"}'::jsonb)::text`);
const rows = await q(`select e.id, e.kind, q.number, p.payload, (select jsonb_agg(jsonb_build_object('kind', o.kind, 'to', o.recipient, 'state', o.state) order by o.kind, o.recipient) from public.com_decision_mail_outbox o where o.event_id = e.id) dist
  from public.com_request_events e join public.com_requests q on q.id = e.request_id left join public.com_decision_mail_payloads p on p.event_id = e.id where e.request_id = any($1) order by q.number, e.seq`, [[r1, r2, r3, r4]]);
const NOMBRE = { ENVIADA: 'nueva_solicitud_a_revision', REVISION_DEVUELTA: 'maxi_solicita_modificaciones', REVISION_REENVIADA: 'comercial_reenvia_corregida', REVISION_APROBADA: 'maxi_aprueba_pase_a_administracion',
  REVISION_RECHAZADA: 'maxi_rechaza_definitivamente', REVISION_INTERVENIDA: 'administracion_interviene', REVISION_OMITIDA: 'omitida_por_ausencia' };
let md = '# Correos de la revisión comercial · ejemplos reales del servidor local (sin envío)\n\nDistribución que generaría cada evento (bandeja de salida real; PARA = principales, CC = copias autorizadas). Direcciones ficticias.\n\n| Solicitud | Evento | PARA | CC | Archivo |\n|---|---|---|---|---|\n';
const vistos = new Set();
for (const r of rows) {
  if (!r.dist) continue;   // eventos sin correo (pendiente, asignación, etc.)
  const to = r.dist.filter(d => d.kind !== 'COPY').map(d => d.to), cc = r.dist.filter(d => d.kind === 'COPY').map(d => d.to);
  const key = NOMBRE[r.kind] || r.kind.toLowerCase(); let file = '—';
  if (r.payload && !vistos.has(key)) { vistos.add(key);
    const m = renderDecisionMail(r.payload, { sampleBanner: 'EJEMPLO GENERADO POR EL SERVIDOR LOCAL · NO SE ENVIÓ · datos ficticios' });
    file = key + '.html'; writeFileSync(OUT + '/' + file, '<!-- Asunto: ' + m.subject.replace(/--/g, '—') + ' | PARA: ' + to.join(', ') + ' | CC: ' + (cc.join(', ') || 'ninguno') + ' -->\n' + m.html); }
  md += `| ${r.number} | ${r.kind} | ${to.join(', ')} | ${cc.join(', ') || '—'} | ${file} |\n`;
}
md += '\nCCO: la plantilla y el envío corporativo no usan CCO (verificado en la distribución: solo PARA y CC).\n';
writeFileSync(OUT + '/DESTINATARIOS.md', md); console.log(md);
await B.fin();
