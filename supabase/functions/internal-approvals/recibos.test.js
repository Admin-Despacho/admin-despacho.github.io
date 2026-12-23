// RECIBOS DIGITALES (23/12/2026) · el envío automático de clientes (cron existente) también manda los recibos APROBADOS, sin afectar lo demás.
import { handle } from './handler.js';
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
const R = { id: 'r1', number: 7, version: 1, status: 'APROBADO', currency: 'ARS', total_cents: 100000, signed: true, resolved_by_name: 'Tesorería QA', resolved_at: '2026-12-23T15:00:00Z',
  data: { concepto: 'QA', entrega: { nombre: 'A' }, recibe: { nombre: 'B' }, lineas: [{ medio: 'EFECTIVO', importe_cents: 100000 }] } };
function setup({ recFails = false } = {}) {
  const sent = [], jobs = [{ id: 'rj1', receipt_id: 'r1', recipient: 'cliente@qa.test', idempotency_key: 'r1|APROBADO|cliente@qa.test', status: 'QUEUED', retry_count: 0 }];
  const deps = { cronSecret: 's', getUserFromJwt: async () => null, getProfile: async () => null, audit: async () => {},
    customerStore: { listJobs: async () => [], updateJob: async () => {} },
    recStore: recFails ? { listJobs: async () => { throw new Error('relation "rec_email_jobs" does not exist'); } }
      : { listJobs: async q => jobs.filter(j => q.statuses.includes(j.status)), receiptFor: async () => ({ r: R, pdf: { file_name: 'Recibo_X_0000007.pdf', bytes: new Uint8Array([37, 80, 68, 70]) } }), updateJob: async (id, p) => Object.assign(jobs.find(j => j.id === id), p) },
    provider: { send: async m => { sent.push(m); return { id: 'p' + sent.length }; } } };
  return { deps, sent, jobs };
}
const call = (deps, body) => handle(new Request('https://x', { method: 'POST', headers: { 'x-cron-secret': 's' }, body: JSON.stringify(body) }), deps).then(async r => ({ status: r.status, body: await r.json() }));
Deno.test('REC-MAIL-01 el cron de clientes manda el recibo aprobado UNA vez con el PDF adjunto', async () => {
  const s = setup(); const r = await call(s.deps, { action: 'send_customer_queued' });
  eq(r.status, 200); eq(s.sent.length, 1); eq(s.sent[0].to, 'cliente@qa.test'); eq(s.sent[0].attachments[0].filename, 'Recibo_X_0000007.pdf'); eq(s.jobs[0].status, 'SENT');
  await call(s.deps, { action: 'send_customer_queued' }); eq(s.sent.length, 1, 'no repite');
});
Deno.test('REC-MAIL-02 sin la tabla de recibos (migración sin aplicar) el envío de clientes sigue y lo informa', async () => {
  const s = setup({ recFails: true }); const r = await call(s.deps, { action: 'send_customer_queued' });
  eq(r.status, 200); eq(r.body.results.some(x => x.recibos === 'ERROR'), true);
});
Deno.test('REC-MAIL-03 un reintento MANUAL de clientes no toca la cola de recibos', async () => {
  const s = setup(); await call(s.deps, { action: 'retry_customer', job_ids: [] }); eq(s.sent.length, 0); eq(s.jobs[0].status, 'QUEUED');
});
for (const estado of ['RECHAZADO','DEVUELTO']) Deno.test('Aviso interno '+estado+' una vez y sin PDF',async()=>{
  const s=setup(); s.jobs.length=0;
  const j={id:'job',version:2,attempts:1,recipient:'autor@example.org',payload:{numero:'0000071',estado,motivo:'Diferencia <QA>',moneda:'ARS',importe:7500,area:'ADMINISTRACION',responsable:'Admin',autor:'Autor'}};
  s.deps.resolutionStore={claim:async()=>j.status?[]:[j],finish:async(_,patch)=>Object.assign(j,patch)};
  await call(s.deps,{action:'retry_customer',job_ids:[]}); eq(s.sent.length,0);
  for(let i=0;i<2;i++)await call(s.deps,{action:'send_customer_queued'});
  eq(s.sent.length,1);eq(s.sent[0].to,j.recipient);eq(s.sent[0].attachments,[]);
  eq(s.sent[0].html.includes('Diferencia &lt;QA&gt;'),true);eq(s.sent[0].text.includes('0000071'),true);eq(j.status,'SENT');
});
Deno.test('Aviso interno reintenta si falla el proveedor',async()=>{
  const s=setup(); s.jobs.length=0;
  const j={id:'job',attempts:1,payload:{estado:'DEVUELTO',motivo:'Diferencia'}};
  s.deps.resolutionStore={claim:async()=>[j],finish:async(_,patch)=>Object.assign(j,patch)};
  s.deps.provider.send=async()=>{throw new Error('QA')};
  await call(s.deps,{action:'send_customer_queued'});eq(j.status,'ERROR');eq(Date.parse(j.due_at)>Date.now(),true);
});
