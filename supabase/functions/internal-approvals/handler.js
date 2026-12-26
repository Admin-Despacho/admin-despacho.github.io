import {sendBajas} from '../_shared/fin-baja-mail.js';
// Edge Function "internal-approvals": envío de emails de rutas internas (cola idempotente), reintento y configuración.
import { hasPerm } from './mail-legacy-rules.js';
import { sendQueuedEmails } from '../_shared/internal-route.js';
import { sendCustomerEmails } from '../_shared/customer-email.js';
import { sendDevolucionEmails } from '../_shared/devolucion-mail.js';
import { sendReciboEmails, sendResolutionMail } from '../_shared/recibo-mail.js';   // 23/12: recibos digitales (aprobados)

import { json, withCors } from '../_shared/http.js';
/** deps: { cronSecret, getUserFromJwt, getProfile, store (ver sendQueuedEmails), provider, appUrl, inlineLogo (logo del Recibido Conforme por CID), getSettings, setSettings(s), audit } */
export const handle = withCors(handleRaw);
async function handleRaw(req, deps) {
  if (req.method === 'OPTIONS') return json(200, { ok: true });
  let body; try { body = await req.json(); } catch (e) { return json(400, { error: 'JSON inválido.' }); }
  const { action } = body || {};
  let me = null;
  if (req.headers.get('x-cron-secret')) { if (!deps.cronSecret || req.headers.get('x-cron-secret') !== deps.cronSecret) return json(401, { error: 'No autorizado.' }); }
  else {
    const auth = req.headers.get('authorization') || ''; const who = auth.startsWith('Bearer ') ? await deps.getUserFromJwt(auth.slice(7)) : null;
    me = who && await deps.getProfile(who.id);
    if (!me) return json(401, { error: 'Sesión inválida.' });
    // SEGURIDAD (todas las acciones): perfil ACTIVO, leído del servidor, ANTES de consultar datos o ejecutar cualquier acción.
    // Deshabilitado / archivado / invitación pendiente → 403 genérico, sin envíos ni modificaciones.
    if (me.status !== 'ACTIVO') return json(403, { error: 'Sin permiso.' });
  }
  const can = p => !me || hasPerm(me, p);
  if (action === 'send_queued' || action === 'retry') {
    if (me && !(hasPerm(me, 'can_approve_internal_route_changes') || hasPerm(me, 'settings.manage'))) return json(403, { error: 'Sin permiso.' });
    const out = await sendQueuedEmails({ store: deps.store, provider: deps.provider, appUrl: deps.appUrl, onlyIds: action === 'retry' ? body.job_ids : undefined });
    if (me && action === 'retry') await deps.audit({ actor_id: me.id, action: 'APPROVAL_EMAIL_RETRY', target_type: 'email', target_id: (body.job_ids || []).join(','), after: { results: out } });
    return json(200, { results: out });
  }
  if (action === 'send_customer_queued' || action === 'retry_customer') {
    // Solo lectura no puede provocar envíos ni reintentos, aunque tenga routes.view_all.
    if (me && (me.role === 'SOLO_LECTURA' || !(hasPerm(me, 'settings.manage') || hasPerm(me, 'routes.view_all')))) return json(403, { error: 'Sin permiso.' });
    const results = await sendCustomerEmails({ store: deps.customerStore, provider: deps.provider, inlineLogo: deps.inlineLogo, onlyIds: action === 'retry_customer' ? body.job_ids : undefined });
    // Devoluciones (beta): su cola viaja con el envío automático de clientes (mismo proveedor, sin cron nuevo). Un reintento manual de clientes no la toca.
    // Nunca afecta el envío de clientes: si la tabla todavía no existe (migración sin aplicar) o falla, se informa y se sigue.
    if (action === 'send_customer_queued' && deps.devStore) { try { results.push(...await sendDevolucionEmails({ store: deps.devStore, provider: deps.provider, inlineLogo: deps.inlineLogo })); } catch (e) { results.push({ devoluciones: 'ERROR', error: String(e.message || e) }); } }
    // Recibos digitales (23/12): misma regla. Solo recibos APROBADOS con su PDF definitivo; si la tabla no existe o falla, se informa y se sigue.
    if (action === 'send_customer_queued' && deps.recStore) { try { results.push(...await sendReciboEmails({ store: deps.recStore, provider: deps.provider, inlineLogo: deps.inlineLogo })); } catch (e) { results.push({ recibos: 'ERROR', error: String(e.message || e) }); } }
    if (action === 'send_customer_queued' && !me && deps.bajaStore) {
      try {results.push(...await sendBajas(deps.bajaStore,deps.provider));}
      catch {results.push({avisosBaja:'ERROR'});}
    }
    if (action === 'send_customer_queued' && !me && deps.resolutionStore) {
      try { results.push(...await sendResolutionMail({store:deps.resolutionStore,provider:deps.provider})); }
      catch { results.push({avisosRecibos:'ERROR'}); }
    }
    return json(200, { results });
  }
  // Email diario de PDFs de hojas (default 18:00 Mendoza): cola idempotente hoja+versión+destinatario; adjunta el PDF guardado
  if (action === 'send_sheet_emails') {
    if (me && !hasPerm(me, 'settings.manage')) return json(403, { error: 'Sin permiso.' });
    // canal GMAIL (Configuración → F): el correo de hojas lo envía Comunicaciones; Resend no envía nada (tampoco lo encolado antes del cambio)
    if (deps.sheetVia && (await deps.sheetVia()) === 'GMAIL') return json(200, { results: [], skipped: 'GMAIL' });
    if (deps.queueSheetEmails) await deps.queueSheetEmails();
    const out = [];
    for (const j of (await deps.sheetStore.listJobs()).slice(0,deps.mailBatchLimit?await deps.mailBatchLimit():Infinity)) {
      try {
        const pdf = await deps.sheetStore.pdfFor(j);
        const r = await deps.provider.send({ to: j.recipient, idempotencyKey: j.idempotency_key, subject: 'OK Despacho · Hoja ' + pdf.number + ' (v' + j.route_version + ')',
          html: '<p style="font-family:Arial,sans-serif">Adjuntamos la hoja <b>' + pdf.number + '</b> versión ' + j.route_version + '.</p>', text: 'Hoja ' + pdf.number + ' v' + j.route_version, attachments: [{ filename: pdf.file_name, content: pdf.bytes }] });
        await deps.sheetStore.updateJob(j.id, { status: 'SENT', sent_at: new Date().toISOString(), provider_id: r && r.id, error: null }); out.push({ id: j.id, status: 'SENT' });
      } catch (e) { await deps.sheetStore.updateJob(j.id, { status: 'ERROR', error: String(e.message || e), retry_count: (j.retry_count || 0) + 1 }); out.push({ id: j.id, status: 'ERROR' }); }
    }
    return json(200, { results: out });
  }
  // V4.25 · email de inspección APROBADA: lo pide y confirma un Admin o Superior ACTIVO (o el cron reintenta);
  // usa el proveedor existente, un envío por destinatario con clave de idempotencia (un reintento no duplica). La aprobación nunca lo dispara.
  if (action === 'send_inspection_emails') {
    // Seguridad: ADMIN (Administrador General) o SUPERVISOR_DESPACHO y perfil ACTIVO, leídos del servidor antes de acceder a pedidos.
    // Deshabilitado / sin permiso → 403 genérico: sin consultar pedidos, sin enviar, sin cambiar estados y sin revelar nada.
    const activeInspectorSender = p => !!p && ['ADMIN', 'SUPERVISOR_DESPACHO'].includes(p.role) && p.status === 'ACTIVO';
    if (me && !activeInspectorSender(me)) return json(403, { error: 'Sin permiso.' });
    if (!deps.inspStore) return json(200, { results: [] });
    const out = [];
    for (const j of (await deps.inspStore.pending(me ? me.id : null, Array.isArray(body.request_ids) ? body.request_ids : null)).slice(0,deps.mailBatchLimit?await deps.mailBatchLimit():Infinity)) {
      if (me && j.requested_by !== me.id) continue;   // con usuario: SOLO sus propios pedidos (aunque el almacén devolviera otros)
      if (!me && !activeInspectorSender(await deps.getProfile(j.requested_by))) continue;   // cron: no se envía en nombre de un solicitante que ya no está ACTIVO (queda intacto)
      // Gmail exclusivo de Inspecciones; nunca cae al proveedor de otros correos.
      if (!deps.sendInspectionGmail) throw new Error('Gmail de Inspecciones no configurado');
      out.push(await deps.sendInspectionGmail(j));
    }
    return json(200, { results: out });
  }
  if (action === 'send_service_alerts') {
    // Cualquier usuario autenticado y ACTIVO (o el cron): no acepta destinatarios ni contenido arbitrario,
    // solo evalúa la configuración central y los vehículos registrados. (Antes no verificaba el estado del perfil.)
    if (me && me.status !== 'ACTIVO') return json(403, { error: 'Sin permiso.' });
    return json(200, { results: await deps.runServiceAlerts() });
  }
  if (action === 'settings_get' || action === 'settings_set') {
    // La clave de cron es exclusiva de tareas automáticas: no autoriza lectura/escritura de configuración.
    if (!me || !hasPerm(me, 'settings.manage')) return json(403, { error: 'Sin permiso.' });
    if (action === 'settings_get') return json(200, { settings: await deps.getSettings() });
    const s = body.settings || {};
    if ((s.extra_emails || []).some(e => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) return json(400, { error: 'Hay un email adicional inválido.' });
    const before = await deps.getSettings(); await deps.setSettings(s);
    await deps.audit({ actor_id: me && me.id, action: 'INTERNAL_ROUTE_NOTIF_SETTINGS', target_type: 'settings', target_id: 'DEFAULT', before, after: s });
    return json(200, { settings: await deps.getSettings() });
  }
  return json(400, { error: 'Acción desconocida.' });
}