-- SOLO PRUEBAS LOCALES · «SOLICITAR APROBACIÓN URGENTE» DESDE COMERCIAL (20261204000100). Datos y destinatarios FICTICIOS; sin envíos reales
-- (la campana y la cola push son tablas locales). Comercial C1 (Montecaseros) → aprobador asignado W. Respaldo configurado: F. Escalamiento: GB.
create temp table mc_checks(name text, ok boolean, detail text);
\set A  'e0000000-0000-0000-0000-00000000000a'
\set O  'e0000000-0000-0000-0000-000000000006'
\set C1 'c0000000-0000-0000-0000-0000000000c1'
\set C2 'c0000000-0000-0000-0000-0000000000c2'
\set W  'c0000000-0000-0000-0000-0000000000a1'
\set F  'c0000000-0000-0000-0000-0000000000a2'
\set GB 'c0000000-0000-0000-0000-0000000000a3'
create or replace function pg_temp.mc_u(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
create or replace function pg_temp.mc_j(t text) returns jsonb language sql as $f$ select case when t like '{%' or t like '[%' then t::jsonb when t is null then 'null'::jsonb else jsonb_build_object('error', t) end $f$;
create or replace function pg_temp.mc_new(op text, kind text) returns uuid language plpgsql as $f$ begin
  perform pg_temp.mc_u('c0000000-0000-0000-0000-0000000000c1', format($q$select public.com_create_request(%L, %L, null, %L::jsonb, null, %L)::text$q$, kind,
    (select id from public.com_clients where erp_id = '106'),
    case when kind = 'FINANCIACION' then format('{"amount":250000,"installments":1,"first_due":"%s"}', ((now() at time zone 'America/Argentina/Mendoza')::date + 7))
         else format('{"amount":180000,"due_date":"%s"}', ((now() at time zone 'America/Argentina/Mendoza')::date + 20)) end, op));
  return (select id from public.com_requests where op_id = op); end $f$;
create or replace function pg_temp.mc_raise(u uuid, req uuid, op text, motivo text default 'El cliente está esperando para retirar la mercadería') returns jsonb language sql as $f$
  select pg_temp.mc_j(pg_temp.mc_u(u, format('select public.com_alarm_raise_request(%L, %L, %L)::text', req, motivo, op))) $f$;
create or replace function pg_temp.mc_state(u uuid, req uuid) returns jsonb language sql as $f$ select pg_temp.mc_j(pg_temp.mc_u(u, format('select public.com_request_alarm(%L)::text', req))) $f$;
create or replace function pg_temp.mc_decide(u uuid, req uuid, decision text, motivo text default null) returns text language sql as $f$
  select pg_temp.mc_u(u, format($q$select public.com_decide(%L, %s, %L, null, %L)::text$q$, req, (select version from public.com_requests where id = req), decision, motivo)) $f$;
-- destinatarios de PRUEBA: respaldo F (el «destinatario inicial» que hoy usa Despacho) y escalamiento GB
select pg_temp.mc_u(:'A', format($q$select public.com_set_alarm_settings(%L::jsonb)::text$q$, jsonb_build_object('initial_user', :'F', 'escalation_users', jsonb_build_array(:'GB'))));

-- ===== MC-01 · FINANCIACIÓN PROPIA: el Comercial pide la urgencia de SU solicitud; el primer aviso va al APROBADOR ASIGNADO (W), no al respaldo =====
create temp table mc_r1 as select pg_temp.mc_new('mc-fin-1', 'FINANCIACION') id;
create temp table mc_a1 as select pg_temp.mc_raise(:'C1', (select id from mc_r1), 'mc-op-1') r;
create temp table mc_al1 as select * from public.com_alarms where id = (select (r->>'id')::uuid from mc_a1);
insert into mc_checks select 'MC-01 FINANCIACIÓN PROPIA: el Comercial pide la urgencia de SU solicitud PENDIENTE sin elegir destinatario; el primer aviso (campana + push) va al APROBADOR ASIGNADO (W), no al respaldo; la respuesta informa a quién y el resultado REAL',
  (select r->>'ok' = 'true' and r->>'existing' = 'false' and r->>'initial_source' = 'APROBADOR_ASIGNADO' and r->>'initial_user' like 'Wilfredo%'
     and r->'delivery'->>'campana' = 'REGISTRADA' and r->'delivery'->>'push' = 'QUEUED' from mc_a1)
  and (select initial_user = :'W' and raised_by = :'C1' and request_id = (select id from mc_r1) and sheet_key = 'AUTORIZACION' from mc_al1)
  and exists (select 1 from public.com_alarm_events e join public.notifications n on n.id = e.notification_id join public.push_jobs j on j.notification_id = n.id
              where e.alarm_id = (select id from mc_al1) and e.kind = 'NOTIFICADO' and e.recipient_id = :'W' and n.type = 'COM_ALARMA' and n.body like 'Autorización AUT-%solicitada por Comercial Montecaseros%')
  and not exists (select 1 from public.com_alarm_events e where e.alarm_id = (select id from mc_al1) and e.recipient_id in (:'F', :'GB'))
  and (select detail->>'pedida_por' = 'COMERCIAL' and detail->>'destinatario_inicial' = 'APROBADOR_ASIGNADO' from public.com_alarm_events where alarm_id = (select id from mc_al1) and kind = 'CREADA'),
  (select r::text from mc_a1);
-- ===== MC-02 · el aprobador ABRE la solicitud correcta desde el aviso; le suena; el Comercial la ve sin sonido y con quién la pidió y cuándo =====
create temp table mc_n1 as select e.notification_id nid from public.com_alarm_events e where e.alarm_id = (select id from mc_al1) and e.kind = 'NOTIFICADO' and e.recipient_id = :'W';
create temp table mc_o2 as select pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_by_notification(%L)::text', (select nid from mc_n1)))) por_aviso,
  pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_request_detail(%L)::text', (select id from mc_al1)))) detalle,
  pg_temp.mc_j(pg_temp.mc_u(:'C1', 'select public.com_my_alarms()::text')) del_comercial, pg_temp.mc_state(:'C1', (select id from mc_r1)) estado_comercial;
insert into mc_checks select 'MC-02 el aprobador abre desde el aviso la AUTORIZACIÓN correcta (mismo request_id) y le suena; el Comercial ve su alarma SIN sonido, con quién la pidió (Comercial) y cuándo, y sin botón (ya hay una activa)',
  por_aviso->'request'->>'id' = (select id::text from mc_r1) and (por_aviso->>'ring')::boolean and detalle->'request'->>'id' = (select id::text from mc_r1)
  and (select (x->>'ring')::boolean = false and (x->>'can_attend')::boolean = false from jsonb_array_elements(del_comercial) x where x->>'id' = (select id::text from mc_al1))
  and estado_comercial->>'status' = 'PENDIENTE_ATENCION' and estado_comercial->>'raised_by' like 'Comercial Montecaseros%' and estado_comercial->>'raised_by_role' = 'COMERCIAL'
  and estado_comercial->>'raised_at' is not null and estado_comercial->>'can_raise' = 'false' and estado_comercial->'delivery'->>'destinatario' like 'Wilfredo%',
  left(estado_comercial::text, 300) from mc_o2;
-- ===== MC-03 · ESCALAMIENTO con reloj simulado: vence → GB (configurado); repetir la tarea no duplica =====
update public.com_alarms set escalate_at = now() - interval '1 second' where id = (select id from mc_al1);
create temp table mc_e3 as select public.com_alarm_escalate_due() n1, public.com_alarm_escalate_due() n2;
insert into mc_checks select 'MC-03 ESCALAMIENTO (reloj simulado): al vencer el plazo configurado escala a los destinatarios configurados (GB) con aviso que nombra la autorización; repetir la tarea no vuelve a escalar',
  n1 >= 1 and n2 = 0 and (select escalated_to = array[:'GB']::uuid[] from public.com_alarms where id = (select id from mc_al1))
  and (select count(*) from public.com_alarm_events e join public.notifications n on n.id = e.notification_id where e.alarm_id = (select id from mc_al1) and n.type = 'COM_ALARMA_ESCALADA' and e.recipient_id = :'GB' and n.body like 'Autorización AUT-%') = 1
  and (select count(*) from public.com_alarm_events where alarm_id = (select id from mc_al1) and kind = 'ESCALADA') = 1, format('n1=%s n2=%s', n1, n2) from mc_e3;
-- ===== MC-04 · ATENDER no es DECIDIR: W atiende; la solicitud sigue PENDIENTE; el Comercial ve quién y cuándo; luego decide por separado =====
create temp table mc_t4 as select pg_temp.mc_j(pg_temp.mc_u(:'C1', format('select public.com_alarm_attend(%L, 1)::text', (select id from mc_al1)))) comercial,
  pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_attend(%L, 1)::text', (select id from mc_al1)))) aprobador;
create temp table mc_s4 as select pg_temp.mc_state(:'C1', (select id from mc_r1)) st, (select status from public.com_requests where id = (select id from mc_r1)) req;
insert into mc_checks select 'MC-04 el Comercial NO puede atender su propia alarma (queda registrado); el aprobador la ATIENDE: queda quién y cuándo, se avisa al Comercial, y la solicitud sigue PENDIENTE (atender no decide)',
  (select comercial->>'code' = 'FORBIDDEN' and aprobador->>'ok' = 'true' and aprobador->>'attended_as' = 'DESTINATARIO_INICIAL' from mc_t4)
  and st->>'status' = 'ATENDIDA' and st->>'attended_by' like 'Wilfredo%' and st->>'attended_at' is not null and req = 'PENDIENTE'
  and exists (select 1 from public.com_alarm_events e join public.notifications n on n.id = e.notification_id where e.alarm_id = (select id from mc_al1) and e.recipient_id = :'C1' and n.type = 'COM_ALARMA_ATENDIDA')
  and exists (select 1 from public.com_alarm_events where alarm_id = (select id from mc_al1) and kind = 'INTENTO_ATENDER_RECHAZADO' and actor_id = :'C1'),
  left(st::text, 200) from mc_s4;
create temp table mc_d4 as select pg_temp.mc_decide(:'W', (select id from mc_r1), 'APROBAR') d;
insert into mc_checks select 'MC-04b el aprobador decide APARTE con su permiso de siempre (APROBADA); la alarma ya atendida conserva su atención (no se reescribe)',
  d like '{%' and (select status = 'APROBADA' and decided_by = :'W' from public.com_requests where id = (select id from mc_r1))
  and (select status = 'ATENDIDA' and attended_by = :'W' from public.com_alarms where id = (select id from mc_al1))
  and not exists (select 1 from public.com_alarm_events where alarm_id = (select id from mc_al1) and kind = 'CANCELADA' and detail->>'motivo' = 'FINALIZADA_POR_RESOLUCION'), left(d, 120) from mc_d4;

-- ===== MC-05 · ACEPTACIÓN DE E-CHEQ: urgencia → aviso al aprobador; se APRUEBA con la alarma ACTIVA → finaliza, no escala, push omitido =====
create temp table mc_r5 as select pg_temp.mc_new('mc-echeq-5', 'ECHEQ') id;
create temp table mc_a5 as select pg_temp.mc_raise(:'C1', (select id from mc_r5), 'mc-op-5') r;
create temp table mc_al5 as select * from public.com_alarms where id = (select (r->>'id')::uuid from mc_a5);
insert into mc_checks select 'MC-05a E-CHEQ: el Comercial pide la urgencia de su aceptación de e-cheq PENDIENTE; el aviso va al aprobador asignado (W) y abre ESA autorización',
  (select r->>'ok' = 'true' and r->>'initial_source' = 'APROBADOR_ASIGNADO' from mc_a5) and (select kind = 'ECHEQ' from public.com_requests where id = (select id from mc_r5))
  and (select initial_user = :'W' from mc_al5)
  and (pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_request_detail(%L)::text', (select id from mc_al5))))->'request'->>'id') = (select id::text from mc_r5),
  (select r::text from mc_a5);
update public.com_alarms set escalate_at = now() - interval '1 second' where id = (select id from mc_al5);   -- vencida, pero todavía no corrió la tarea
create temp table mc_d5 as select pg_temp.mc_decide(:'W', (select id from mc_r5), 'APROBAR') d;
create temp table mc_x5 as select public.com_alarm_escalate_due() n, pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_attend(%L, 1)::text', (select id from mc_al5)))) at,
  pg_temp.mc_j(pg_temp.mc_u(:'W', 'select public.com_my_alarms()::text')) mis_w, pg_temp.mc_state(:'C1', (select id from mc_r5)) st;
insert into mc_checks select 'MC-05b se APRUEBA con la alarma ACTIVA: la alarma FINALIZA (CANCELADA, evento con estado y quién resolvió), NO escala aunque haya vencido, su push pendiente se OMITE, el aviso sale de la campana y atenderla responde FINALIZADA',
  (select d like '{%' from mc_d5) and (select status = 'CANCELADA' and escalated_at is null and attended_by is null from public.com_alarms where id = (select id from mc_al5))
  and (select detail->>'estado' = 'APROBADA' and detail->>'resolvio' like 'Wilfredo%' and actor_id = :'W' from public.com_alarm_events where alarm_id = (select id from mc_al5) and kind = 'CANCELADA' and detail->>'motivo' = 'FINALIZADA_POR_RESOLUCION')
  and not exists (select 1 from public.com_alarm_events where alarm_id = (select id from mc_al5) and kind = 'ESCALADA')
  and not exists (select 1 from public.com_alarm_events e join public.push_jobs j on j.notification_id = e.notification_id where e.alarm_id = (select id from mc_al5) and j.status in ('QUEUED', 'ERROR'))
  and exists (select 1 from public.com_alarm_events e join public.push_jobs j on j.notification_id = e.notification_id where e.alarm_id = (select id from mc_al5) and j.status = 'SKIPPED' and j.last_error like '%resuelta (APROBADA)%')
  and not exists (select 1 from public.com_alarm_events e join public.notifications n on n.id = e.notification_id where e.alarm_id = (select id from mc_al5) and n.read_at is null and n.type = 'COM_ALARMA')
  and at->>'code' = 'FINALIZADA' and not exists (select 1 from jsonb_array_elements(mis_w) x where x->>'id' = (select id::text from mc_al5) and (x->>'ring')::boolean)
  and st->>'status' = 'CANCELADA' and st->'finished'->>'estado' = 'APROBADA',
  format('escaladas=%s · atender=%s', n, at->>'message') from mc_x5;
-- RECHAZAR y DEVOLVER también finalizan la alarma
create temp table mc_r5c as select pg_temp.mc_new('mc-fin-5c', 'FINANCIACION') id;
create temp table mc_a5c as select pg_temp.mc_raise(:'C1', (select id from mc_r5c), 'mc-op-5c') r;
create temp table mc_d5c as select pg_temp.mc_decide(:'W', (select id from mc_r5c), 'RECHAZAR', 'Sin cupo disponible este mes') d;
create temp table mc_r5d as select pg_temp.mc_new('mc-fin-5d', 'FINANCIACION') id;
create temp table mc_a5d as select pg_temp.mc_raise(:'C1', (select id from mc_r5d), 'mc-op-5d') r;
create temp table mc_d5d as select pg_temp.mc_u(:'W', format($q$select public.com_decide(%L, %s, 'DEVOLVER', '{"amount":200000,"installments":1,"first_due":"%s"}'::jsonb, 'Bajar el importe')::text$q$,
  (select id from mc_r5d), (select version from public.com_requests where id = (select id from mc_r5d)), ((now() at time zone 'America/Argentina/Mendoza')::date + 7))) d;
insert into mc_checks select 'MC-05c RECHAZAR y DEVOLVER con la alarma activa también la FINALIZAN (sin recordatorios por algo que ya no espera al aprobador)',
  (select d like '{%' from mc_d5c) and (select d like '{%' from mc_d5d)
  and (select status from public.com_alarms where id = (select (r->>'id')::uuid from mc_a5c)) = 'CANCELADA'
  and (select status from public.com_alarms where id = (select (r->>'id')::uuid from mc_a5d)) = 'CANCELADA'
  and (select detail->>'estado' from public.com_alarm_events where alarm_id = (select (r->>'id')::uuid from mc_a5c) and kind = 'CANCELADA' and detail->>'motivo' = 'FINALIZADA_POR_RESOLUCION') = 'RECHAZADA'
  and (select detail->>'estado' from public.com_alarm_events where alarm_id = (select (r->>'id')::uuid from mc_a5d) and kind = 'CANCELADA' and detail->>'motivo' = 'FINALIZADA_POR_RESOLUCION') = 'DEVUELTA',
  (select left(d, 80) from mc_d5d);

-- ===== MC-06 · SOLICITUD AJENA: otro Comercial (C2) → FORBIDDEN igual que inexistente; no ve el estado; no se crea alarma =====
create temp table mc_r6 as select pg_temp.mc_new('mc-fin-6', 'FINANCIACION') id;
create temp table mc_a6 as select pg_temp.mc_raise(:'C2', (select id from mc_r6), 'mc-op-6') ajena, pg_temp.mc_raise(:'C2', gen_random_uuid(), 'mc-op-6b') inexistente,
  pg_temp.mc_state(:'C2', (select id from mc_r6)) estado_ajeno, pg_temp.mc_raise(:'C1', (select id from mc_r6), 'mc-op-6c', 'corto') motivo_corto;
insert into mc_checks select 'MC-06 SOLICITUD AJENA: otro Comercial recibe FORBIDDEN (igual que una inexistente, sin revelar su estado ni número); tampoco consulta su alarma; motivo corto → REASON_REQUIRED; no se crea alarma',
  ajena->>'error' like 'ERR FORBIDDEN%' and inexistente->>'error' = ajena->>'error' and estado_ajeno->>'error' like 'ERR FORBIDDEN%' and motivo_corto->>'error' like 'ERR REASON_REQUIRED%'
  and not exists (select 1 from public.com_alarms where request_id = (select id from mc_r6)) and ajena::text not like '%AUT-%', left(ajena::text, 80) from mc_a6;
-- ===== MC-07 · YA DECIDIDA: NOT_PENDING, se informa el estado vigente; repetir da lo mismo =====
create temp table mc_a7 as select pg_temp.mc_raise(:'C1', (select id from mc_r1), 'mc-op-7') r, pg_temp.mc_raise(:'C1', (select id from mc_r1), 'mc-op-7') again;
insert into mc_checks select 'MC-07 solicitud YA DECIDIDA (APROBADA): no se envía la alarma; se informa el estado vigente; repetir la misma operación devuelve lo mismo',
  r->>'code' = 'NOT_PENDING' and r->>'status' = 'APROBADA' and again->>'code' = 'NOT_PENDING' and again->>'repeated' = 'true'
  and (select count(*) from public.com_alarms where request_id = (select id from mc_r1)) = 1, left(r->>'message', 120) from mc_a7;
-- ===== MC-08 · COMPARTIDA con Despacho, en los dos sentidos =====
create temp table mc_r8 as select pg_temp.mc_new('mc-fin-8', 'FINANCIACION') id;
create temp table mc_a8 as select pg_temp.mc_raise(:'C1', (select id from mc_r8), 'mc-op-8c') comercial;
create temp table mc_b8 as select pg_temp.mc_raise(:'O', (select id from mc_r8), 'mc-op-8o') despacho, pg_temp.mc_state(:'O', (select id from mc_r8)) visto_despacho;
create temp table mc_r8b as select pg_temp.mc_new('mc-fin-8b', 'ECHEQ') id;
create temp table mc_c8 as select pg_temp.mc_raise(:'O', (select id from mc_r8b), 'mc-op-8bo') despacho;
create temp table mc_e8 as select pg_temp.mc_raise(:'C1', (select id from mc_r8b), 'mc-op-8bc') comercial, pg_temp.mc_state(:'C1', (select id from mc_r8b)) visto_comercial;
insert into mc_checks select 'MC-08 UNA alarma por solicitud compartida: si la pidió el Comercial, Despacho ve la ACTIVA (pedida por el Comercial, cuándo) y no crea otra; si la pidió Despacho, el Comercial ve la ACTIVA (pedida por Despacho) y no crea otra',
  (select despacho->>'existing' = 'true' and despacho->>'id' = (select comercial->>'id' from mc_a8) and despacho->>'raised_by' like 'Comercial Montecaseros%'
          and visto_despacho->>'raised_by_role' = 'COMERCIAL' and visto_despacho->>'raised_at' is not null from mc_b8)
  and (select comercial->>'existing' = 'true' and comercial->>'id' = (select despacho->>'id' from mc_c8) and visto_comercial->>'raised_by_role' = 'DESPACHO' from mc_e8)
  and (select count(*) from public.com_alarms where request_id in ((select id from mc_r8), (select id from mc_r8b))) = 2
  and (select count(*) from public.com_alarm_events e join public.com_alarms a on a.id = e.alarm_id where a.request_id = (select id from mc_r8) and e.kind = 'CREADA') = 1,
  (select left(despacho::text, 160) from mc_b8);
-- ===== MC-09 · DOBLE CLIC y REINTENTO: un solo aviso inicial =====
create temp table mc_r9 as select pg_temp.mc_new('mc-fin-9', 'FINANCIACION') id;
create temp table mc_a9 as select pg_temp.mc_raise(:'C1', (select id from mc_r9), 'mc-op-9') a, pg_temp.mc_raise(:'C1', (select id from mc_r9), 'mc-op-9') b, pg_temp.mc_raise(:'C1', (select id from mc_r9), 'mc-op-9-reintento') c;
insert into mc_checks select 'MC-09 DOBLE CLIC (misma operación) y REINTENTO (otra operación): UNA alarma, UN evento de alta y UN solo aviso inicial; la repetición devuelve lo mismo y el reintento la existente',
  a->>'existing' = 'false' and b->>'repeated' = 'true' and b->>'id' = a->>'id' and c->>'existing' = 'true' and c->>'id' = a->>'id'
  and (select count(*) from public.com_alarms where request_id = (select id from mc_r9)) = 1
  and (select count(*) from public.com_alarm_events where alarm_id = (a->>'id')::uuid and kind = 'NOTIFICADO' and recipient_id = :'W') = 1
  and (select count(*) from public.com_alarm_events where alarm_id = (a->>'id')::uuid and kind = 'CREADA') = 1, '' from mc_a9;
-- ===== MC-10 · RESPALDO: sin aprobador asignado activo → el destinatario configurado de Despacho; sin respaldo → error claro, nada creado =====
create temp table mc_r10 as select pg_temp.mc_new('mc-fin-10', 'FINANCIACION') id;
select set_config('okd.sync', 'on', false);
update public.com_requests set assigned_approver_id = null where id = (select id from mc_r10);
select set_config('okd.sync', '', false);
create temp table mc_a10 as select pg_temp.mc_raise(:'C1', (select id from mc_r10), 'mc-op-10') r;
insert into mc_checks select 'MC-10a sin aprobador asignado: se aplica el RESPALDO de Despacho (destinatario configurado F); la respuesta lo dice con el motivo y el resultado del aviso',
  r->>'ok' = 'true' and r->>'initial_source' = 'RESPALDO_CONFIGURADO' and r->>'initial_user' like 'Franco%' and r->>'backup_reason' like '%no tiene aprobador asignado%'
  and r->'delivery'->>'campana' = 'REGISTRADA' and (select initial_user = :'F' from public.com_alarms where id = (r->>'id')::uuid), r::text from mc_a10;
create temp table mc_r10b as select pg_temp.mc_new('mc-fin-10b', 'FINANCIACION') id;
select set_config('okd.sync', 'on', false);
update public.com_requests set assigned_approver_id = null where id = (select id from mc_r10b);
update public.com_settings set alarm_initial_user = null where id = 'DEFAULT';
select set_config('okd.sync', '', false);
create temp table mc_a10b as select pg_temp.mc_raise(:'C1', (select id from mc_r10b), 'mc-op-10b') r;
select set_config('okd.sync', 'on', false); update public.com_settings set alarm_initial_user = :'F' where id = 'DEFAULT'; select set_config('okd.sync', '', false);
insert into mc_checks select 'MC-10b sin aprobador y SIN respaldo configurado: la pantalla recibe el error REAL (ALARM_NOT_CONFIGURED, con el motivo) y no se crea ninguna alarma ni aviso',
  r->>'error' like 'ERR ALARM_NOT_CONFIGURED: la autorización no tiene aprobador asignado%' and not exists (select 1 from public.com_alarms where request_id = (select id from mc_r10b)), r->>'error' from mc_a10b;
-- ===== MC-11 · la alarma NO da permiso de decisión: el respaldo (no asignado, no administrador) la atiende pero no puede decidir =====
select pg_temp.mc_u(:'A', format($q$select public.com_set_alarm_settings(%L::jsonb)::text$q$, jsonb_build_object('initial_user', :'W', 'escalation_users', jsonb_build_array(:'GB'))));
create temp table mc_r11 as select pg_temp.mc_new('mc-fin-11', 'FINANCIACION') id;
select set_config('okd.sync', 'on', false); update public.com_requests set assigned_approver_id = :'F' where id = (select id from mc_r11); select set_config('okd.sync', '', false);
select set_config('okd.sync', 'on', false); update public.profiles set status = 'DESHABILITADO' where id = :'F'; select set_config('okd.sync', '', false);
create temp table mc_a11 as select pg_temp.mc_raise(:'C1', (select id from mc_r11), 'mc-op-11') r;
select set_config('okd.sync', 'on', false); update public.profiles set status = 'ACTIVO' where id = :'F'; select set_config('okd.sync', '', false);
create temp table mc_t11 as select pg_temp.mc_j(pg_temp.mc_u(:'W', format('select public.com_alarm_attend(%L, 1)::text', (select (r->>'id')::uuid from mc_a11)))) at,
  pg_temp.mc_decide(:'W', (select id from mc_r11), 'APROBAR') decis;
insert into mc_checks select 'MC-11 aprobador asignado INACTIVO → respaldo (W); W ATIENDE la alarma pero NO puede decidir una solicitud que no le está asignada (la alarma conserva los permisos de decisión); trazabilidad de quién la pidió y quién la atendió',
  (select r->>'initial_source' = 'RESPALDO_CONFIGURADO' and r->>'backup_reason' like '%no está activo%' from mc_a11) and at->>'ok' = 'true' and decis like 'ERR FORBIDDEN%'
  and (select status = 'PENDIENTE' from public.com_requests where id = (select id from mc_r11))
  and (select raised_by = :'C1' and attended_by = :'W' and attended_at is not null from public.com_alarms where id = (select (r->>'id')::uuid from mc_a11)), left(decis, 90) from mc_t11;
-- ===== MC-12 · DESPACHO sin cambios: su alarma sigue yendo al destinatario configurado =====
create temp table mc_r12 as select pg_temp.mc_new('mc-fin-12', 'FINANCIACION') id;
select pg_temp.mc_u(:'A', format($q$select public.com_set_alarm_settings(%L::jsonb)::text$q$, jsonb_build_object('initial_user', :'F', 'escalation_users', jsonb_build_array(:'GB'))));
create temp table mc_a12 as select pg_temp.mc_raise(:'O', (select id from mc_r12), 'mc-op-12') r;
insert into mc_checks select 'MC-12 la alarma de DESPACHO sigue igual: su primer aviso va al destinatario CONFIGURADO (F), aunque la solicitud tenga aprobador asignado (W)',
  r->>'ok' = 'true' and r->>'initial_source' = 'CONFIGURADO' and (select initial_user = :'F' and raised_by = :'O' from public.com_alarms where id = (r->>'id')::uuid), r::text from mc_a12;
-- ===== MC-13 · permisos y privilegios =====
create temp table mc_p13 as select has_function_privilege('anon', 'public.com_alarm_raise_request(uuid,text,text)', 'EXECUTE') anon_raise,
  has_function_privilege('authenticated', 'public._com_alarm_close_on_resolution()', 'EXECUTE') auth_trg, has_function_privilege('authenticated', 'public._com_alarm_delivery(public.com_alarms)', 'EXECUTE') auth_dlv,
  has_function_privilege('authenticated', 'public._com_alarm_role(public.com_alarms,uuid)', 'EXECUTE') auth_role,
  pg_temp.mc_raise('e0000000-0000-0000-0000-000000000007'::uuid, (select id from mc_r12), 'mc-op-13') sin_permiso;
insert into mc_checks select 'MC-13 PRIVILEGIOS: anon no ejecuta; las funciones internas (disparador, resultado del aviso, papel) no son llamables por usuarios; un usuario sin com.request/com.track recibe FORBIDDEN',
  not anon_raise and not auth_trg and not auth_dlv and not auth_role and sin_permiso->>'error' like 'ERR FORBIDDEN%', sin_permiso::text from mc_p13;
