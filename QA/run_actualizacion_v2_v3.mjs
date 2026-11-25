// SOLO PRUEBAS LOCALES · ENSAYO de ACTUALIZACIÓN V2 → V3 y REVERSIÓN de la V3 con DATOS EXISTENTES (documento DNI + calendario del informe).
// V2_DIR: carpeta con el SQL de la V2 (del ZIP V2 verificado). Datos ficticios.
import EmbeddedPostgres from './tooling/node_modules/embedded-postgres/dist/index.js';
import pg from './tooling/node_modules/pg/lib/index.js';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
const vars={};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
const V2=process.env.V2_DIR||'/tmp/v2mig/SQL_PROPUESTO_NO_APLICADO', PORT=55447, PW='local-upg';
const server=new EmbeddedPostgres({databaseDir:'/tmp/okd-upg',port:PORT,user:'postgres',password:PW,persistent:false,createPostgresUser:true,postgresFlags:['-c','unix_socket_directories=','-c','listen_addresses=127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const R=[]; const res=(name,ok,detail='')=>R.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
let c; const q=async(s,a=[])=>(await c.query(s,a)).rows; const q1=async(s,a=[])=>(await q(s,a))[0];
const md=async s=>(await q1("select coalesce(md5(pg_get_functiondef(to_regprocedure($1))),'NO EXISTE') m",[s])).m;
const BASE={'public.com_ingest(text,jsonb,jsonb)':'afcc1f9ab96df7ba8962909894061e92','public.com_import_clients(text,text,jsonb)':'7a01ddd5cab6251d33d8ecd21511d959','public._com_kpi_raw(uuid,timestamptz)':'b6e2817fc5bd7c1e09ad7ef35e442b63',   // = PRODUCCIÓN
  'public.com_client_finance(uuid)':'568d98674e35b2884607fd6fca85e36b','public.com_sources_status()':'9aba93c5bbc9f5202df34595edb28fbc','public.daily_dispatch_prepare()':'92054f00c2f8421e9f04f71093114e4f','public.daily_dispatch_claim()':'4d78ef2ef86c4ea46573e049ce74dc2c'};
const datos=async()=>(await q1(`select (select md5(coalesce(string_agg(doc_key||'|'||cuit||'|'||amount||'|'||coalesce(last_saldo::text,'-')||'|'||seen_count||'|'||status, ',' order by doc_key),'')) from public.com_sc_documents) docs,
   (select count(*) from public.com_sc_documents where cuit like 'DNI:%')::int dni, (select md5(coalesce(string_agg(ingest_id||'|'||cuit||'|'||saldo, ',' order by ingest_id,cuit),'')) from public.com_cc_balances) cc,
   (select md5(coalesce(string_agg(report_day||'|'||state, ',' order by report_day),'')) from public.daily_dispatch_batches) lotes,
   (select md5(coalesce(string_agg(recipient||'|'||state||'|'||attempts, ',' order by recipient,id),'')) from public.daily_dispatch_recipients) dest,
   (select count(*) from public.com_requests)::int solicitudes`));
const as=async(u,sql,args=[])=>{ await c.query('begin'); await c.query(`select tst.u('${u}')`); await c.query('set local role authenticated');
  try{ const r=await c.query(sql,args); await c.query('commit'); return r.rows[0]?.r; }catch(e){ await c.query('rollback'); return 'ERR '+e.message; } };
const A='e0000000-0000-0000-0000-00000000000a', O='e0000000-0000-0000-0000-000000000006';
const ing=async(hash,rows,kind='SC')=>JSON.parse(await as(O,"select public.com_ingest($3,$1::jsonb,$2::jsonb)::text r",[JSON.stringify({hash,file_name:hash+'.xlsx',loaded_at:'2026-11-24',batch:1,batches:1}),JSON.stringify(rows),kind]));
try{
  rmSync('/tmp/okd-upg',{recursive:true,force:true}); await server.initialise(); await server.start();
  c=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await c.connect();
  for(const f of ['QA/base_setup.sql','QA/storage_stub.sql','propuestas/comercial/20261201000100_comercial_autorizaciones.sql','propuestas/comercial/20261201000200_comercial_cuotas_respaldo.sql','propuestas/comercial/20261201000300_comercial_consultar_aprobacion.sql','propuestas/comercial/20261201000400_comercial_alarma_urgente.sql','propuestas/comercial/20261201000500_comercial_admin_sesion_vigente.sql','propuestas/comercial/20261201000600_comercial_modulo_historial.sql','propuestas/comercial/20261201000700_comercial_sesion_vigente_total.sql','propuestas/comercial/20261201000800_comercial_v4_alarma_escala_push.sql','propuestas/comercial/20261201000900_comercial_v5_permisos_kpi_fechas.sql','propuestas/comercial/20261201001000_comercial_v6_push_instalacion.sql','propuestas/comercial/20261201001100_comercial_kpi_facturacion.sql','propuestas/comercial/20261201001200_comercial_cuotas_calendario.sql','propuestas/comercial/20261201001300_comercial_alarma_solicitud.sql','supabase/migrations/20261119190000_kpi_cobertura_historica_verificada.sql','supabase/migrations/20261119191000_kpi_comprobantes_por_dni.sql']) await c.query(pre(readFileSync(f,'utf8')));
  await c.query(pre(readFileSync('propuestas/comercial/comercial_test.sql','utf8')));
  await c.query(readFileSync('propuestas/informe_diario/INTEGRACION_PENDIENTE.sql','utf8'));
  await c.query(readFileSync('supabase/migrations/20261120121000_daily_dispatch_allow_report_without_pending_pdfs.sql','utf8'));
  // ===== 1) base de PRODUCCIÓN (con la corrección del 19/11) + calendario V2 + DATOS; la 001400 V2 NO puede aplicarse aquí =====
  await c.query(readFileSync(V2+'/20261124_CALENDARIO_FERIADOS.sql','utf8'));
  await as(A,"select public.com_import_clients('p.xlsx','sha-upg',$1::jsonb)::text r",[JSON.stringify([{_row:2,erp_id:'U1',razon_social:'CLIENTE DNI UPG',doc_type:'DNI',doc_number:'28777666'},{_row:3,erp_id:'U2',razon_social:'CLIENTE CUIT UPG',doc_type:'CUIT',doc_number:'30500010912'}])]);
  await ing('v2-sc',[{c:'CLIENTE DNI UPG',cuit:'28777666',cuit_raw:'28777666',comp:'FAC [B] 0009-00000001',d:'2026-09-03',m:1000,s:0},{c:'CLIENTE CUIT UPG',cuit:'30500010912',cuit_raw:'30500010912',comp:'FAC [A] 0009-00000002',d:'2026-09-04',m:4000,s:4000}]);
  await ing('v2-cc',[{c:'CLIENTE DNI UPG',cuit:'28777666',cuit_raw:'28777666',saldo:1234.5}],'CC');
  await c.query(`insert into public.notification_settings(id) values('DEFAULT') on conflict do nothing;
    update public.notification_settings set sheet_email_enabled=true, sheet_email_time='21:00', sheet_email_recipients=array['uno@qa.invalid'] where id='DEFAULT';
    update public.daily_dispatch_control set enabled=true, cutover_day='2026-06-01', max_mime_bytes=1000000 where id='DEFAULT'; update public.routes set published_at=null, dispatched_at=null;`);
  await c.query("select set_config('okd.reloj_simulado','2026-11-21 21:00:00-03',false)");
  const p=(await q1('select public.daily_dispatch_prepare() r')).r;
  if(p.state==='READY') await q("select public.daily_dispatch_seal($1,$2::jsonb)",[p.id,JSON.stringify({to:['uno@qa.invalid'],cc:[],subject:'x',html:'x',text:'x',files:[],missing:[],fingerprint:'a'.repeat(64),messageId:'okd-daily-'+'b'.repeat(32)+'@okaccesorios.com'})]);
  const d0=await datos();
  let v2err=''; try{ await c.query(readFileSync(V2+'/20261201001400_comercial_documento_dni.sql','utf8')); }catch(x){ v2err=x.message; await c.query('rollback').catch(()=>{}); }
  const intacta=(await Promise.all(Object.entries(BASE).filter(([s])=>!s.includes('daily_dispatch')).map(async([s,h])=>(await md(s))===h))).every(Boolean) && (await datos()).docs===d0.docs;   // las 5 comerciales (el calendario V2 sí está aplicado)
  res('UP-00 base de PRODUCCIÓN con DATOS (el DNI del cliente del padrón ya cruzado por la corrección del 19/11) e informe sellado; la 001400 de la V2 se DETIENE (BASE_CAMBIADA) sin modificar nada',
      d0.dni===1 && p.state==='READY' && /BASE_CAMBIADA/.test(v2err) && intacta, {datos:d0, v2:v2err.slice(0,70), intacta});
  // ===== 2) ACTUALIZACIÓN V2 → V3: reversión V2 (restaura lo publicado) + V3 =====
  await c.query(readFileSync(V2+'/REVERSION_20261124_CALENDARIO_FERIADOS.sql','utf8'));   // el calendario V2 sí estaba: se revierte antes de la V3
  const baseOk=(await Promise.all(Object.entries(BASE).map(async([s,h])=>(await md(s))===h))).every(Boolean);
  await c.query(readFileSync('propuestas/comercial/20261201001400_comercial_documento_dni.sql','utf8'));
  await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8'));
  const d1=await datos();
  const v3=(await q1("select to_regprocedure('public._com_apply_row(public.com_ingests,jsonb,text)') is not null a, to_regprocedure('public.daily_dispatch_can_send()') is not null b, (select count(*) from public.ar_national_holidays where year=2026)::int f")) ;
  const vieja=await ing('v3-pwa-vieja',[{c:'CLIENTE DNI UPG',cuit:'28777666',comp:'FAC [B] 0009-00000003',d:'2026-10-03',m:500,s:0}]);
  const nueva=await ing('v3-pwa-nueva',[{c:'CLIENTE DNI UPG',cuit:'28777666',cuit_raw:'28777666',comp:'FAC [B] 0009-00000004',d:'2026-10-04',m:600,s:0}]);
  res('UP-01 ACTUALIZACIÓN a V3 sobre PRODUCCIÓN: la base sigue EXACTAMENTE como la publicada; con la V3 los DATOS quedan INTACTOS (comprobantes ya cruzados, saldos, informes y destinatarios) y rige la lógica V3 (PWA anterior retenida, nueva atribuida; calendario 2026 cargado)',
      baseOk && d1.docs===d0.docs && d1.cc===d0.cc && d1.lotes===d0.lotes && d1.dest===d0.dest && v3.a && v3.b && v3.f===17 && vieja.stats.retenidas_sin_original===1 && nueva.stats.nuevos===1,
      {base_publicada:baseOk, datos_intactos:d1.docs===d0.docs&&d1.cc===d0.cc&&d1.lotes===d0.lotes&&d1.dest===d0.dest, v3, vieja:vieja.stats, nueva:nueva.stats});
  // ===== 3) REVERSIÓN de la V3 con datos =====
  const d2=await datos(); const retenidas=(await q1('select count(*)::int n from public.com_ingest_held_rows')).n;
  await c.query(readFileSync('propuestas/comercial/REVERSION_DOCUMENTO_DNI.sql','utf8')); await c.query(readFileSync('propuestas/informe_diario/REVERSION_20261124_CALENDARIO_FERIADOS.sql','utf8'));
  const exact=await Promise.all(Object.entries(BASE).map(async([s,h])=>[s,(await md(s))===h])); const d3=await datos();
  const conserva=(await q1("select to_regclass('public.com_ingest_held_rows') is not null t, (select count(*) from public.com_ingest_held_rows)::int n")) ;
  res('UP-02 REVERSIÓN de la V3 con DATOS: las 7 funciones vuelven EXACTAMENTE a PRODUCCIÓN (incluida la corrección del 19/11); comprobantes, saldos, informes y destinatarios INTACTOS; las filas retenidas se CONSERVAN para revisión',
      exact.every(x=>x[1]) && d3.docs===d2.docs && d3.cc===d2.cc && d3.lotes===d2.lotes && d3.dest===d2.dest && conserva.t && conserva.n===retenidas,
      {exactas:exact.filter(x=>!x[1]).map(x=>x[0]), retenidas_conservadas:conserva.n});
  // ===== 4) REAPLICAR la V3 sobre la base revertida =====
  let e=''; try{ await c.query(readFileSync('propuestas/comercial/20261201001400_comercial_documento_dni.sql','utf8')); await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8')); }catch(x){ e=x.message; await c.query('rollback').catch(()=>{}); }
  res('UP-03 la V3 se REAPLICA sobre la base revertida (las tablas conservadas no la traban) y los datos siguen intactos', e==='' && (await datos()).docs===d3.docs, e.slice(0,160));
}catch(e){ res('UP-XX ERROR',false,String(e.message).slice(0,300)); }
finally{ try{await c.end();}catch{} await server.stop(); }
for(const r of R) console.log((r.ok?'PASS':'FAIL')+' | '+r.name+' | '+r.detail.slice(0,400));
console.log('ACTUALIZACIÓN Y REVERSIÓN',R.filter(r=>r.ok).length,'/',R.length); process.exitCode=R.every(r=>r.ok)?0:1;
