import {submissionPDF} from '../_shared/recibo-presentado.js';
import { routedMailProvider, mailChannel } from '../_shared/corporate-mail.js';
// Edge Function "internal-approvals". Secrets: CRON_SECRET, RESEND_API_KEY, REPORT_FROM, APP_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from '../_shared/http.js';
import { handle } from './handler.js';
import { resendBody, inlineLogoFrom } from '../_shared/resend-body.js';
import { pgStore, gmailProvider } from '../comm-dispatcher/adapters.js';
import { inspectionGmailSender, GMAIL_HOLD, canEmailInspection } from './inspection-gmail.js';
import * as logoModule from '../_shared/ok-accesorios-logo.js';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const must = <T>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };
const store = {
  // 11/12/2026: el envío AUTOMÁTICO deja de reintentar un correo con 10 intentos fallidos (antes: cada minuto, sin límite; hubo 30.414 intentos de una
  // dirección inválida). Queda en ERROR, visible, y el reintento MANUAL por id (Configuración → reintentar) lo vuelve a intentar igual que antes.
  async listJobs(f: any) { let q = admin.from('approval_email_jobs').select('*').in('status', f.statuses); if (f.ids) q = q.in('id', f.ids); else q = q.lt('retry_count', 10); return must(await q) as any[]; },
  async routeFor(j: any) {
    const r = must(await admin.from('routes').select('*, route_stops(*)').eq('id', j.route_id).single()) as any;
    const q = must(await admin.from('route_approval_requests').select('review_note').eq('route_id', j.route_id).eq('route_version', j.route_version).maybeSingle()) as any;
    return { ...r, stops: r.route_stops, review_note: q?.review_note };
  },
  async driverName(r: any) { const p = must(await admin.from('profiles').select('full_name').eq('id', r.responsable_id).single()) as any; return p.full_name; },
  async updateJob(id: string, patch: any) { must(await admin.from('approval_email_jobs').update(patch).eq('id', id)); }
};
const customerStore = {
  async listJobs(f: any) { let q = admin.from('customer_email_jobs').select('*').in('status', f.statuses); if (f.ids) q = q.in('id', f.ids); else q = q.lt('retry_count', 10); return must(await q) as any[]; },
  async stopFor(j: any) { return must(await admin.from('route_stops').select('client_name, order_numbers, address, bultos, routes!route_id(carrier_id, number)').eq('id', j.stop_id).single()); },
  // RC4.1: el Recibido Conforme se arma SIEMPRE desde el comprobante guardado (nunca se regenera ni se duplica)
  async receiptFor(j: any) { return must(await admin.from('delivery_receipts').select('receipt_number, snapshot').eq('stop_id', j.stop_id).single()); },
  async updateJob(id: string, patch: any) { must(await admin.from('customer_email_jobs').update(patch).eq('id', id)); }
};
// Devoluciones (beta): correos de dev_email_jobs (pendientes o con error, hasta 10 intentos; con ids = reintento manual)
const devStore = {
  async listJobs(f: any) { let q = admin.from('dev_email_jobs').select('*').in('status', f.statuses); if (f.ids) q = q.in('id', f.ids); else q = q.lt('retry_count', 10); return must(await q.order('queued_at').limit(200)) as any[]; },
  async updateJob(id: string, patch: any) { must(await admin.from('dev_email_jobs').update(patch).eq('id', id)); }
};
// Recibos digitales (23/12): rec_email_jobs en cola o con error (hasta 10 intentos). Adjunta el PDF definitivo guardado (depósito privado rec-files).
const bajaStore = {
  async claim(limit:number){return must(await admin.rpc('com_claim_fin_baja_mail',{p_limit:limit}));},
  async finish(j:any,patch:any){must(await admin.from('com_fin_baja_mail').update(patch).eq('id',j.id).eq('status','SENDING').eq('attempts',j.attempts));}
};
const resolutionStore = {
  async claim(limit:number) { return must(await admin.rpc('rec_claim_resolution_mail',{p_limit:limit})); },
  async finish(j:any,patch:any) {
    must(await admin.from('rec_resolution_mail').update(patch).eq('id',j.id).eq('status','SENDING').eq('attempts',j.attempts));
  }
};
const recStore = {
  async listJobs(f: any) { let q = admin.from('rec_email_jobs').select('*').in('status', f.statuses); if (f.ids) q = q.in('id', f.ids); else q = q.lt('retry_count', 10); return must(await q.order('queued_at').limit(200)) as any[]; },
  async claimJob(j:any) {
    const now=Date.now();
    const rows=must(await admin.from('rec_email_jobs').update({lease_until:new Date(now+300000).toISOString()})
      .eq('id',j.id).eq('status',j.status).eq('retry_count',j.retry_count)
      .or('lease_until.is.null,lease_until.lt.'+new Date(now).toISOString()).select('id'));
    return !!rows?.length;
  },
  async receiptFor(j: any) {
    if(j.submission_version){
      const version=j.submission_version;
      const snap=must(await admin.from('rec_versions').select('*').eq('receipt_id',j.receipt_id).eq('version',version).single()) as any;
      if(snap.email!==j.recipient) throw Error('El correo no coincide con la versión');
      const signatures=must(await admin.from('rec_signatures').select('role,signer_name,png').eq('receipt_id',j.receipt_id).eq('version',version));
      const r={...snap,number:j.submission_number,branch:j.submission_branch,status:'PENDIENTE'};
      const bytes=await submissionPDF(r,signatures);
      return {r,pdf:{file_name:'Recibo_X_'+String(r.number).padStart(7,'0')+'_v'+version+'.pdf',bytes}};
    }
    const r = must(await admin.from('rec_receipts').select('*').eq('id', j.receipt_id).single()) as any;
    const p = r.resolved_by ? must(await admin.from('profiles').select('full_name').eq('id', r.resolved_by).maybeSingle()) as any : null;
    if (!r.pdf_path) return { r: { ...r, resolved_by_name: p?.full_name }, pdf: null };
    const f = await admin.storage.from('rec-files').download(r.pdf_path); if (f.error) throw new Error('PDF: ' + f.error.message);
    return { r: { ...r, resolved_by_name: p?.full_name }, pdf: { file_name: 'Recibo_X_' + String(r.number).padStart(7, '0') + '.pdf', bytes: new Uint8Array(await f.data.arrayBuffer()) } };
  },
  async updateJob(id: string, patch: any) { must(await admin.from('rec_email_jobs').update({...patch,lease_until:null}).eq('id', id)); }
};
const sheetStore = {
  async listJobs() { return must(await admin.from('sheet_email_jobs').select('*').in('status', ['QUEUED', 'ERROR']).lt('retry_count', 5)) as any[]; },
  async pdfFor(j: any) { const p = must(await admin.from('route_pdfs').select('*').eq('route_id', j.route_id).eq('route_version', j.route_version).single()) as any;
    const f = await admin.storage.from('route-pdfs').download(p.storage_path); if (f.error) throw new Error('PDF: ' + f.error.message);
    return { number: p.route_number, file_name: p.file_name, bytes: new Uint8Array(await f.data.arrayBuffer()) }; },
  async updateJob(id: string, patch: any) { must(await admin.from('sheet_email_jobs').update(patch).eq('id', id)); }
};
// V4.25 · pedidos de email de inspecciones (vehicle_inspection_email_requests): pendientes o con error, hasta 5 intentos
const inspStore = {
  async pending(by: string | null, ids: number[] | null) {
    let q = admin.from('vehicle_inspection_email_requests').select('*').in('status', ['PENDIENTE_ENVIO', 'ERROR']).lt('retry_count', 5).order('id');
    if (by) q = q.eq('requested_by', by); if (ids && ids.length) q = q.in('id', ids);
    return ((must(await q) || []) as any[]).filter(j => !String(j.error || '').startsWith(GMAIL_HOLD));
  },
  async update(id: number, p: Record<string, unknown>) { must(await admin.from('vehicle_inspection_email_requests').update(p).eq('id', id)); },
};
const legacyMailProvider = { async send(m: any) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + Deno.env.get('RESEND_API_KEY'), 'content-type': 'application/json', 'idempotency-key': m.idempotencyKey },
    body: JSON.stringify(resendBody(m, Deno.env.get('REPORT_FROM'))) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('Resend ' + r.status + ': ' + (j.message ?? 'error')); return { id: j.id };
} };
const provider=routedMailProvider(admin,legacyMailProvider,{connectTls:(o: Deno.ConnectTlsOptions)=>Deno.connectTls(o),scope:'operaciones'});
// Reutiliza la conexión y el control de cuota de Comunicaciones, sin ejecutar su despachador.
const originalGmailStore = pgStore(admin);
const originalGmail = gmailProvider(originalGmailStore, { clientId: Deno.env.get('GOOGLE_CLIENT_ID') ?? '', clientSecret: Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '' });
const sendInspectionGmail = inspectionGmailSender({
  provider: {async prepare(){const c=await mailChannel(admin,{legacyStore:originalGmailStore,legacyProvider:originalGmail,connectTls:(o:Deno.ConnectTlsOptions)=>Deno.connectTls(o),scope:'inspecciones'});return {channel:c,token:await c.provider.prepare(false)};},async post(raw:any,t:any,opts:any){return t.channel.provider.post(raw,t.token,opts);},interpret:(r:any)=>originalGmail.interpret(r)},
  gmailStore:{...originalGmailStore,async gmailStatus(){const r=await admin.rpc('comm_mail_runtime');if(r.error)throw Error('MAIL_CONFIG');return r.data;}} ,
  async claim(j: any, lock: string) {
    let q = admin.from('vehicle_inspection_email_requests').update({status:'ERROR', error:lock}).eq('id',j.id).eq('status',j.status).eq('retry_count',j.retry_count);
    q = j.error === null ? q.is('error',null) : q.eq('error',j.error);
    return !!must(await q.select('id').maybeSingle());
  },
  async finish(j: any, lock: string, patch: any) {
    const row = must(await admin.from('vehicle_inspection_email_requests').update(patch).eq('id',j.id).eq('error',lock).select('id').maybeSingle());
    if (!row) throw new Error('Se perdió la reserva del pedido de inspección');
  },
  async authorized(j: any) {
    const p = must(await admin.from('profiles').select('role,status').eq('id',j.requested_by).single()) as any;
    const i = must(await admin.from('vehicle_inspections').select('status,created_by,team_supervisor_id').eq('id',j.inspection_id).single()) as any;
    return canEmailInspection(p, i, j.requested_by);
  },
  async audit(j: any, action: string, after: any) { must(await admin.from('audit_log').insert({actor_id:j.requested_by,action,target_type:'inspection_email',target_id:String(j.id),after})); },
});
const deps = {
  mailBatchLimit:()=>provider.batchLimit(),
  cronSecret: Deno.env.get('CRON_SECRET') ?? '', appUrl: (Deno.env.get('APP_URL') ?? '').replace(/\/$/, ''), store, customerStore, devStore, recStore, bajaStore, resolutionStore, sheetStore, inspStore, provider, sendInspectionGmail,
  inlineLogo: inlineLogoFrom(logoModule),   // RC4.1: logo del Recibido Conforme embebido por CID (no depende de APP_URL)
  async sheetVia() { const r = must(await admin.from('notification_settings').select('sheet_email_via').eq('id', 'DEFAULT').single()) as any; return r && r.sheet_email_via || 'RESEND'; },
  async queueSheetEmails() { must(await admin.rpc('queue_sheet_emails', { p_day: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza' }).format(new Date()) })); },
  async runServiceAlerts() {
    const settings = must(await admin.from('notification_settings').select('*').eq('id', 'DEFAULT').single()) as any;
    if (!settings.service_email_enabled) return [];
    const warning = Math.max(0, Number(settings.service_warning_km ?? 1000));
    const repeat = Math.max(1, Number(settings.service_repeat_km ?? 500));
    const vehicles = must(await admin.from('vehicle_service_status').select('*').eq('active', true)) as any[];
    const admins = settings.service_copy_admin ? must(await admin.from('profiles').select('email').eq('role', 'ADMIN').eq('status', 'ACTIVO')) as any[] : [];
    const out: any[] = [];
    for (const v of vehicles) {
      const remaining = Number(v.km_to_service);
      if (!Number.isFinite(remaining) || remaining > warning) continue;
      const level = remaining <= 0 ? 'REQUIRED' : 'UPCOMING';
      const bucket = level === 'REQUIRED'
        ? Math.floor(Math.max(0, -remaining) / repeat)
        : Math.floor(Math.max(0, warning - remaining) / repeat);
      const recipients = new Set<string>((settings.service_email_recipients || []).map((x: string) => String(x).trim().toLowerCase()).filter(Boolean));
      admins.forEach((a: any) => { if (a.email) recipients.add(String(a.email).trim().toLowerCase()); });
      if (settings.service_copy_driver && v.habitual_driver_id) {
        const p = must(await admin.from('profiles').select('email').eq('id', v.habitual_driver_id).maybeSingle()) as any;
        if (p?.email) recipients.add(String(p.email).trim().toLowerCase());
      }
      const cycle = Number(v.last_service_km ?? 0);
      for (const to of recipients) {
        const key = ['service', v.id, cycle, level, bucket, to].join(':');
        const existing = must(await admin.from('vehicle_service_email_jobs').select('id,status').eq('idempotency_key', key).maybeSingle()) as any;
        if (!existing) {
          must(await admin.from('vehicle_service_email_jobs').insert({ vehicle_id: v.id, cycle_base_km: cycle, alert_level: level, alert_bucket: bucket, recipient: to, idempotency_key: key }));
        }
      }
    }
    const jobs = must(await admin.from('vehicle_service_email_jobs').select('*, vehicle:vehicles(name,plate,current_km,last_service_km,last_service_date,service_interval_km,habitual_driver_id)').in('status', ['QUEUED','ERROR']).lt('retry_count', 5).order('queued_at').limit(Math.min(200,await provider.batchLimit()))) as any[];
    for (const j of jobs) {
      const v = j.vehicle || {};
      const currentCycle = Number(v.last_service_km ?? 0);
      if (Number(j.cycle_base_km ?? 0) !== currentCycle) {
        must(await admin.from('vehicle_service_email_jobs').update({
          status: 'CANCELLED',
          error: 'Alerta anterior cancelada porque el vehículo ya inició un nuevo ciclo de service.'
        }).eq('id', j.id));
        out.push({ id: j.id, status: 'CANCELLED', recipient: j.recipient, vehicle_id: j.vehicle_id, level: j.alert_level });
        continue;
      }
      const next = currentCycle + Number(v.service_interval_km || 0), current = Number(v.current_km || 0), remaining = next - current;
      const status = j.alert_level === 'REQUIRED' ? (remaining < 0 ? 'VENCIDO' : 'SERVICE REQUERIDO') : 'PRÓXIMO SERVICE';
      const subject = 'OK Despacho · ' + status + ' · ' + (v.name || 'Vehículo') + ' · ' + (v.plate || '');
      const html = '<div style="font-family:Arial,sans-serif;color:#10222c"><h2>' + status + '</h2><p><b>Vehículo:</b> ' + (v.name || '—') + ' · ' + (v.plate || '—') + '</p><p><b>KM actual:</b> ' + current.toLocaleString('es-AR') + '<br><b>Último service:</b> ' + Number(v.last_service_km || 0).toLocaleString('es-AR') + (v.last_service_date ? ' · ' + v.last_service_date : '') + '<br><b>Próximo service:</b> ' + next.toLocaleString('es-AR') + '<br><b>' + (remaining >= 0 ? 'KM restantes' : 'KM excedidos') + ':</b> ' + Math.abs(remaining).toLocaleString('es-AR') + '</p><p>Revisá Vehículos / Service en OK Despacho.</p></div>';
      const textBody = status + '\nVehículo: ' + (v.name || '—') + ' · ' + (v.plate || '—') + '\nKM actual: ' + current + '\nPróximo service: ' + next + '\n' + (remaining >= 0 ? 'KM restantes: ' : 'KM excedidos: ') + Math.abs(remaining);
      try {
        const r = await provider.send({ to: j.recipient, idempotencyKey: j.idempotency_key, subject, html, text: textBody, attachments: [] });
        must(await admin.from('vehicle_service_email_jobs').update({ status: 'SENT', sent_at: new Date().toISOString(), provider_id: r?.id || null, error: null }).eq('id', j.id));
        out.push({ id: j.id, status: 'SENT', recipient: j.recipient, vehicle_id: j.vehicle_id, level: j.alert_level });
      } catch (e) {
        must(await admin.from('vehicle_service_email_jobs').update({ status: 'ERROR', error: String((e as Error).message || e), retry_count: (j.retry_count || 0) + 1 }).eq('id', j.id));
        out.push({ id: j.id, status: 'ERROR', recipient: j.recipient, vehicle_id: j.vehicle_id, level: j.alert_level });
      }
    }
    return out;
  },
  async getUserFromJwt(jwt: string) { const { data } = await admin.auth.getUser(jwt); return data?.user ? { id: data.user.id } : null; },
  async getProfile(id: string) { return must(await admin.from('profiles').select('*').eq('id', id).maybeSingle()); },
  async getSettings() { return must(await admin.from('internal_route_notification_settings').select('*').eq('id', 'DEFAULT').single()); },
  async setSettings(s: any) { must(await admin.from('internal_route_notification_settings').update(s).eq('id', 'DEFAULT')); },
  async audit(e: any) { await admin.from('audit_log').insert(e); }
};
await admin.rpc('comm_mail_register',{p_component:'internal-approvals'});
Deno.serve(async (req) => { try { return await handle(req, deps); } catch (e) { return json(500, { error: String((e as Error).message || e), code: 'SERVER_ERROR' }); } });
