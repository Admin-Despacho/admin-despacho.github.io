// SOLO PRUEBAS LOCALES · V3 DNI/CUIT de punta a punta + RECUPERACIÓN = IMPORTACIÓN NUEVA (bases limpias, fases independientes).
// FASE=A|B|B2|C|D escribe su foto; FASE=COMPARAR la contrasta. Sin EXCEL: planillas FICTICIAS (lo que queda en Git).
// EXCEL=<ruta> + EXCEL_CONFIG=<json local> + OUT=<carpeta local>: el Excel real (SOLO local; ni fotos ni cifras van al repositorio).
// DNI_MIG=<ruta>: usar OTRA 001400 (p. ej. la V2) para demostrar que estas pruebas detectan sus defectos.
import EmbeddedPostgres from './tooling/node_modules/embedded-postgres/dist/index.js';
import pg from './tooling/node_modules/pg/lib/index.js';
import {readFileSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import { recoverAll, appReader, sha256 } from '../tools/recuperacion_dni_core.mjs';
import { pickRecords } from '../src/online/com-capture.js';
const vars={};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
const FASE=process.env.FASE||'A', REAL=process.env.EXCEL||'', OUT=process.env.OUT||'QA/results/dni_v3', PORT=55447, PW='local-dniv3';
const DNI_MIG=process.env.DNI_MIG||'propuestas/comercial/20261201001400_comercial_documento_dni.sql';
const OLD=['QA/base_setup.sql','QA/storage_stub.sql','propuestas/comercial/20261201000100_comercial_autorizaciones.sql','propuestas/comercial/20261201000200_comercial_cuotas_respaldo.sql','propuestas/comercial/20261201000300_comercial_consultar_aprobacion.sql','propuestas/comercial/20261201000400_comercial_alarma_urgente.sql','propuestas/comercial/20261201000500_comercial_admin_sesion_vigente.sql','propuestas/comercial/20261201000600_comercial_modulo_historial.sql','propuestas/comercial/20261201000700_comercial_sesion_vigente_total.sql','propuestas/comercial/20261201000800_comercial_v4_alarma_escala_push.sql','propuestas/comercial/20261201000900_comercial_v5_permisos_kpi_fechas.sql','propuestas/comercial/20261201001000_comercial_v6_push_instalacion.sql','propuestas/comercial/20261201001100_comercial_kpi_facturacion.sql','propuestas/comercial/20261201001200_comercial_cuotas_calendario.sql','propuestas/comercial/20261201001300_comercial_alarma_solicitud.sql','supabase/migrations/20261119190000_kpi_cobertura_historica_verificada.sql','supabase/migrations/20261119191000_kpi_comprobantes_por_dni.sql'];
mkdirSync(OUT,{recursive:true});
const read=appReader(process.cwd());
const CFG=REAL?JSON.parse(readFileSync(process.env.EXCEL_CONFIG,'utf8')):null;
const BATCH_ING=REAL?2000:5, BATCH_REC=REAL?2000:7;   // lotes de importación y de recuperación DISTINTOS a propósito (ficticio)
// ---------------- planillas FICTICIAS ----------------
const X={}; { const ctx={self:{},console}; ctx.window=ctx; vm.createContext(ctx); vm.runInContext(readFileSync('public/legacy/xlsx.full.min.js','utf8'),ctx); X.lib=ctx.XLSX; }
const book=(rows,headers)=>{ const wb=X.lib.utils.book_new(); X.lib.utils.book_append_sheet(wb,X.lib.utils.aoa_to_sheet([headers,...rows]),'Clientes'); return Buffer.from(X.lib.write(wb,{type:'buffer',bookType:'xlsx'})); };
const HSC=['Cliente','Nombre fantasía','CUIT','F. Emisión','F. Vencimiento','Comprobante','Moneda','Tasa de cambio','Monto original','Ventas','Cobros','Saldo Comp.','Saldo','Vendedor','Zona','Plazo'];
const dmy=f=>f?f.slice(8,10)+'/'+f.slice(5,7)+'/'+f.slice(0,4):null;
const sc=(c,doc,f,comp,m,s)=>[c,null,doc,dmy(f),dmy(f),comp,'Peso',1,m,m>0?m:0,0,s,null,'V','Z',0];
const D='CLIENTE DNI PRUEBA';
const S1=[sc(D,28777666,'2026-09-02','FAC [B] 0001-00000008',800,0),                 // FAC8: CONFLICTO ENTRE LOTES (ver fila 14)
  [D,null,28777666,null,null,'Saldo Anterior','Peso',1,null,5000,null,null,null,'V','Z',0],
  sc(D,28777666,'2026-09-03','FAC [B] 0001-00000001',1000,0), sc(D,28777666,'2026-09-03','FAC [B] 0001-00000001',1000,0),   // FILAS IDÉNTICAS
  sc(D,'28.777.666','2026-09-10','NDP [X] 0001-00000007',300,0), sc(D,28777666,'2026-09-10','NDP [X] 0001-00000007',350,0),   // CONFLICTO EN EL MISMO LOTE
  sc(D,28777666,'2026-09-12','NOC [B] 0001-00000003',-200,0), sc(D,28777666,'2026-09-15','REC [X] 0001-00000004',800,0), sc(D,28777666,'2026-09-16','REP [X] 0001-00000005',300,0),
  sc(D,28777666,'2026-10-02','FAC [B] 0001-00000006',700,700),
  sc('CLIENTE PUNTOS PRUEBA','12.345.678','2026-09-20','FAC [B] 0001-00000020',100,0), sc('CLIENTE PUNTOS PRUEBA','12X345678','2026-09-21','FAC [B] 0001-00000021',999,0),
  sc('CLIENTE SIETE PRUEBA','7.123.456','2026-09-22','FAC [B] 0001-00000030',77,0),
  sc(D,28777666,'2026-09-02','FAC [B] 0001-00000008',880,0),                          // FAC8 con OTRO importe, en otro lote
  sc('HOMONIMO PRUEBA',21000111,'2026-09-05','FAC [B] 0001-00000010',111,0), sc('HOMONIMO PRUEBA',21000222,'2026-09-06','FAC [B] 0001-00000011',222,0),
  sc('COMPARTIDO UNO',31222333,'2026-09-07','FAC [B] 0001-00000012',333,0), sc('SIN DOCUMENTO PRUEBA',null,'2026-09-08','FAC [B] 0001-00000040',44,0),
  sc('CLIENTE CUIT PRUEBA SA',30500010912,'2026-09-09','FAC [A] 0001-00000014',4000,0), sc('CLIENTE CUIT PRUEBA SA','30-50001091-2','2026-10-09','FAC [A] 0001-00000015',4500,4500)];
const S2=S1.map(r=>r[5]==='FAC [B] 0001-00000006'?sc(D,28777666,'2026-10-02','FAC [B] 0001-00000006',700,0):r[5]==='FAC [A] 0001-00000015'?sc('CLIENTE CUIT PRUEBA SA','30-50001091-2','2026-10-09','FAC [A] 0001-00000015',4500,0):r)
  .concat([sc(D,28777666,'2026-10-20','FAC [B] 0001-00000009',250,250)]);   // posterior: FAC6 y FAC15 PAGADAS; FAC9 nueva
const S0=[sc(D,28777666,'2026-08-20','FAC [B] 0001-00000090',90,90), sc('CLIENTE CUIT PRUEBA SA',30500010912,'2026-08-21','FAC [A] 0001-00000091',910,0),
  sc('CLIENTE FUERA DEL PADRON',33444555,'2026-08-22','FAC [B] 0001-00000092',92,92)];   // vieja SIN respaldo (FAC 92: DNI fuera del padrón → la versión anterior lo descartó)
const S3=[sc('CLIENTE SIETE PRUEBA','7.123.456','2026-09-22','FAC [B] 0001-00000030',77,0), sc(D,28777666,'2026-11-02','FAC [B] 0001-00000095',95,95),
  sc('CLIENTE FUERA DEL PADRON',33444555,'2026-11-03','FAC [B] 0001-00000096',96,96)];   // posterior PARCIAL
const HCC=['Cliente','Nombre fantasía','CUIT','Saldo','Localidad'];
const C1=[[D,null,28777666,1000,'LOCALIDAD PRUEBA'],['CLIENTE CUIT PRUEBA SA',null,30500010912,500,'LOCALIDAD PRUEBA'],[D,null,'28.777.666',1234.5,'LOCALIDAD PRUEBA']];   // DOS saldos del mismo cliente: gana el ÚLTIMO
const C2=[[D,null,28777666,999,'LOCALIDAD PRUEBA'],['CLIENTE CUIT PRUEBA SA',null,30500010912,0,'LOCALIDAD PRUEBA']];
const FILES=REAL?{S1:readFileSync(REAL)}:{S1:book(S1,HSC),S2:book(S2,HSC),S0:book(S0,HSC),S3:book(S3,HSC),C1:book(C1,HCC),C2:book(C2,HCC)};
const PADRON=REAL?CFG.padron:[{_row:2,erp_id:'F1',razon_social:D,doc_type:'DNI',doc_number:'28.777.666'},{_row:3,erp_id:'F2',razon_social:'CLIENTE CUIT PRUEBA SA',doc_type:'CUIT',doc_number:'30-50001091-2'},
  {_row:4,erp_id:'F3',razon_social:'CLIENTE PUNTOS PRUEBA',doc_type:'DNI',doc_number:'12.345.678'},{_row:5,erp_id:'F4',razon_social:'COMPARTIDO UNO',doc_type:'DNI',doc_number:'31222333'},
  {_row:6,erp_id:'F5',razon_social:'COMPARTIDO DOS',doc_type:'DNI',doc_number:'31.222.333'},{_row:7,erp_id:'F6',razon_social:'PADRON CON LETRA',doc_type:'DNI',doc_number:'12X345670'},
  {_row:8,erp_id:'F7',razon_social:'CLIENTE SIETE PRUEBA',doc_type:'DNI',doc_number:'7123456'},{_row:9,erp_id:'F8',razon_social:'HOMONIMO PRUEBA',doc_type:'DNI',doc_number:'21000111'},
  {_row:10,erp_id:'F9',razon_social:'HOMONIMO PRUEBA',doc_type:'DNI',doc_number:'21000222'}];
// ---------------- base ----------------
const server=new EmbeddedPostgres({databaseDir:'/tmp/okd-dniv3-'+FASE,port:PORT,user:'postgres',password:PW,persistent:false,createPostgresUser:true,postgresFlags:['-c','unix_socket_directories=','-c','listen_addresses=127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const R=[]; const res=(name,ok,detail='')=>R.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
const A='e0000000-0000-0000-0000-00000000000a', O='e0000000-0000-0000-0000-000000000006', C1U='c0000000-0000-0000-0000-0000000000c1';
const conn=()=>{ const x=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); return x.connect().then(()=>x); };
let c; const LBL={};   // id de carga → etiqueta estable (S1, C1, …) para comparar bases distintas
const q=async(sql,a=[],k=c)=>(await k.query(sql,a)).rows;
const hay=async t=>(await q('select to_regclass($1) is not null v',[t]))[0].v;   // para medir versiones SIN las tablas de la V3
const as=async(u,sql,args=[])=>{ await c.query('begin'); await c.query(`select tst.u('${u}')`); await c.query('set local role authenticated');
  try{ const r=await c.query(sql,args); await c.query('commit'); return r.rows[0]?.r; }catch(e){ await c.query('rollback'); return 'ERR '+e.message; } };
async function setup(v3){ rmSync('/tmp/okd-dniv3-'+FASE,{recursive:true,force:true}); await server.initialise(); await server.start(); c=await conn();
  for(const f of OLD) await c.query(pre(readFileSync(f,'utf8')));
  await c.query(pre(readFileSync('propuestas/comercial/comercial_test.sql','utf8')));
  if(v3) await applyV3(); await padron(); }
const applyV3=async()=>{ await c.query(readFileSync(DNI_MIG,'utf8')); };
const padron=async()=>as(A,"select public.com_import_clients('padron.xlsx',$2,$1::jsonb)::text r",[JSON.stringify(PADRON),'sha-'+Math.random()]);
const rowsOf=(name)=>{ const p=read(FILES[name],name+'.xlsx'); if(!p.ok) throw new Error('lector: '+name); return pickRecords(p.kind,p.records); };
async function ingest(name,day,{backup=false,stripRaw=false,alter=false}={}){
  const kind=name[0]==='C'?'CC':'SC'; let rows=rowsOf(name); if(stripRaw) rows=rows.map(({cuit_raw,...r})=>r);   // PWA ANTERIOR: sin el original
  let ack; const nb=Math.ceil(rows.length/BATCH_ING), hash=name+'-'+day+'-'+Math.random();   // UNA huella por carga (todos sus lotes)
  for(let b=1;b<=nb;b++) ack=await as(O,"select public.com_ingest($3,$1::jsonb,$2::jsonb)::text r",[JSON.stringify({hash,file_name:name+'.xlsx',loaded_at:day,batch:b,batches:nb}),JSON.stringify(rows.slice((b-1)*BATCH_ING,b*BATCH_ING)),kind]);
  const a=JSON.parse(ack); if(a.status!=='OK') throw new Error('la carga '+name+' no terminó: '+ack); LBL[a.ingest_id]=name;
  if(backup){ const buf=FILES[name], sha=sha256(buf);
    const fid=(await q("insert into public.com_source_files(kind,version,sha256,size_bytes,original_name,mime,storage_path,uploaded_by) values($1,(select coalesce(max(version),0)+1 from public.com_source_files where kind=$1),$2,$3,$4,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',$5,$6) on conflict (kind,sha256) do update set original_name=excluded.original_name returning id",[kind,sha,buf.length,name+'.xlsx',kind+'/'+sha+'.xlsx',A]))[0].id;
    await q('update public.com_ingests set source_file_id=$1 where id=$2',[fid,a.ingest_id]); }
  return a; }
// recuperación con la herramienta REAL (descarga = el original guardado; «ausente»/«alterado» se simulan en el almacenamiento)
const STORE={}; const putStore=(name,{alter=false,absent=false}={})=>{ const buf=FILES[name]; const p=(name[0]==='C'?'CC':'SC')+'/'+sha256(buf)+'.xlsx'; if(!absent) STORE[p]=alter?Buffer.concat([buf,Buffer.from('x')]):buf; };
async function recover(k=c,{stopAfter=Infinity}={}){
  const ingests=(await q("select i.id, i.kind, i.status, f.storage_path, f.sha256 from public.com_ingests i left join public.com_source_files f on f.id=i.source_file_id order by i.id",[],k)).filter(x=>LBL[x.id]).map(x=>({id:Number(x.id),kind:x.kind,status:x.status,source:x.storage_path?{storage_path:x.storage_path,sha256:x.sha256}:null}));
  const v2=(await q("select to_regprocedure('public.com_recover_dni(bigint,jsonb)') is not null v",[],k))[0].v;   // adaptador SOLO para medir la V2
  return recoverAll({ingests,apply:true,read,stopAfter,batchSize:BATCH_REC,download:async p=>STORE[p]||null,
    rpc:async(id,desde,rows)=>JSON.parse((await (v2?q('select public.com_recover_dni($1,$2::jsonb)::text r',[id,JSON.stringify(rows)],k):q('select public.com_recover_dni($1,$2,$3::jsonb)::text r',[id,desde,JSON.stringify(rows)],k)))[0].r),
    finish:async(id,total)=>v2?{completa:true}:JSON.parse((await q('select public.com_recover_dni_finish($1,$2)::text r',[id,total],k))[0].r)}); }
// ---------------- FOTO comparable entre bases (por clave de comprobante) ----------------
async function foto(){
  const L=id=>LBL[id]||('#'+id);
  const docs=(await q("select doc_key, cuit, client_name, amount::text, doc_date::text, last_saldo::text, class, status, seen_count, first_ingest_id, last_ingest_id, conflict from public.com_sc_documents d where exists(select 1 from public.com_ingests i where i.id in (d.first_ingest_id,d.last_ingest_id) and i.file_name ~ '^(S|C)[0-9]\\.xlsx$|^informe')")).filter(d=>LBL[d.first_ingest_id]||LBL[d.last_ingest_id])
    .map(d=>({k:d.doc_key,cli:d.client_name,doc:d.cuit,imp:d.amount,fecha:d.doc_date,saldo:d.last_saldo,clase:d.class,estado:d.status,vistas:d.seen_count,primera:L(d.first_ingest_id),ultima:L(d.last_ingest_id),
      conflictos:(d.conflict||[]).map(x=>L(x.ingest)+':'+(x.motivo||(x.importe+':'+x.fecha))).sort()}));
  const inc=(await q("select ingest_id, cuit, doc_key, kind, detail from public.com_reconciliation_issues")).filter(x=>LBL[x.ingest_id]).map(x=>[L(x.ingest_id),x.kind,x.cuit,x.doc_key||'',JSON.stringify(x.detail)].join('|')).sort();
  const cc=(await q("select ingest_id, cuit, saldo::text from public.com_cc_balances")).filter(x=>LBL[x.ingest_id]).map(x=>L(x.ingest_id)+'|'+x.cuit+'|'+x.saldo).sort();
  const claves=[...new Set(docs.map(d=>d.doc))].filter(k=>k&&k.startsWith('DNI:')).sort();
  const kpi={}; for(const k of claves){ kpi[k]=(await q("select string_agg(to_char(m,'YYYY-MM')||'='||((public._com_month_sales($1,m::date))->>'amount'),' ' order by m) s from generate_series('2026-05-01'::date,'2026-11-01','1 month') m",[k]))[0].s; }
  return {docs:Object.fromEntries(docs.sort((a,b)=>a.k<b.k?-1:1).map(d=>[d.k,d])),inc,cc,kpi};
}
// comprobantes CREADOS por la recuperación (lo que mide la interrupción/reanudación, independiente de otras cargas)
const recDocs=async()=>await hay('public.com_recovery_docs')?(await q("select d.doc_key k, d.amount::text imp, d.doc_date::text fecha, d.class clase, d.status estado from public.com_recovery_docs r join public.com_sc_documents d using (doc_key) order by 1")):[];
const guardar=async(nombre)=>{ const f=await foto(); writeFileSync(OUT+'/'+nombre+'.json',JSON.stringify(f)); return f; };
try{
  if(FASE==='A'){                     // ===== A · importación DIRECTA con V3 =====
    await setup(true);
    await ingest('S1','2026-11-24'); if(!REAL) await ingest('C1','2026-11-24');
    const fA1=await guardar('A1');
    if(!REAL){ await ingest('S2','2026-11-25'); await ingest('C2','2026-11-25'); await guardar('A2');
      // ---- recorrido funcional de punta a punta (PWA nueva y ANTERIOR) en la misma base ----
      const key=async erp=>(await q("select public._com_client_doc_key(c) k from public.com_clients c where erp_id=$1",[erp]))[0].k;
      const docs=async k=>(await q("select comp, amount::text from public.com_sc_documents where cuit=$1 order by comp",[k]));
      res('DV-01 PWA NUEVA: «12.345.678» = DNI 12345678 (su comprobante de 100 se atribuye); «12X345678» RECHAZADO aunque exista el cliente 12345678 (su 999 NO se atribuye)',
        (await docs('DNI:12345678')).map(x=>x.comp+'='+Number(x.amount)).join()==='FAC [B] 0001-00000020=100' && await key('F3')==='DNI:12345678', await docs('DNI:12345678'));
      // PWA ANTERIOR: el mismo archivo SIN el original (solo «cuit» normalizado) en un dispositivo con la versión vieja
      const old=await ingest('S1','2026-11-26',{stripRaw:true});
      const held=await hay('public.com_ingest_held_rows')?await q("select motivo, doc_digits, comp from public.com_ingest_held_rows where ingest_id=$1 order by idx",[old.ingest_id]):[];
      const sinCambios=(await q("select count(*)::int n from public.com_sc_documents where last_ingest_id=$1 and cuit like 'DNI:%'",[old.ingest_id]))[0].n;
      const cuitVisto=(await q("select count(*)::int n from public.com_sc_documents where last_ingest_id=$1 and cuit='30500010912'",[old.ingest_id]))[0].n;
      res('DV-02 PWA ANTERIOR (solo «cuit: 12345678», sin el original): las filas con apariencia de DNI NO se atribuyen — quedan RETENIDAS e identificables (DNI_SIN_ORIGINAL, con su fila completa para reproceso); las filas CUIT válidas del MISMO lote SÍ se procesan',
        held.length>0 && held.every(h=>h.motivo==='DNI_SIN_ORIGINAL') && held.some(h=>h.doc_digits==='12345678' && /0000002[01]/.test(h.comp)) && sinCambios===0 && cuitVisto===2 && old.stats.retenidas_sin_original===held.length,
        {retenidas:held.length, ej:held.slice(0,2), dni_tocados:sinCambios, cuit_procesados:cuitVisto, stats:old.stats});
      const contra=await as(O,"select public.com_ingest('SC',$1::jsonb,$2::jsonb)::text r",[JSON.stringify({hash:'contra',file_name:'contra.xlsx',loaded_at:'2026-11-27',batch:1,batches:1}),
        JSON.stringify([{c:'CONTRA UNO',cuit:'99999999',cuit_raw:'28777666',comp:'FAC [B] 0002-00000001',d:'2026-11-01',m:11,s:0},{c:'CONTRA DOS',cuit:'12345678',cuit_raw:'12X345678',comp:'FAC [B] 0002-00000002',d:'2026-11-01',m:22,s:0}])]);
      const k1=(await q("select cuit from public.com_sc_documents where comp like 'FAC [B] 0002-00000001%'"))[0]?.cuit, k2=(await q("select count(*)::int n from public.com_sc_documents where comp like 'FAC [B] 0002-00000002%'"))[0].n;
      res('DV-03 campos CONTRADICTORIOS: manda el ORIGINAL — {cuit 99999999, original 28777666} → DNI:28777666; {cuit 12345678, original 12X345678} → RECHAZADO',k1==='DNI:28777666' && k2===0,{k1,k2,ack:JSON.parse(contra).stats});
      const ab=await Promise.all(['F1','F7','F8','F9','F4','F5','F2','F6'].map(key));
      res('DV-04 claves: DNI 8 dígitos · DNI 7 dígitos · HOMÓNIMOS con DNI distinto (cada uno el suyo) · DNI COMPARTIDO sin clave (no se atribuye) · CUIT igual que siempre · padrón con letra sin clave',
        ab.join()==='DNI:28777666,DNI:7123456,DNI:21000111,DNI:21000222,,,30500010912,', ab);
      const sinDoc=(await q("select count(*)::int n from public.com_sc_documents where comp like '%00000040%'"))[0].n;
      res('DV-05 documento AUSENTE: la fila no se atribuye a nadie',sinDoc===0);
      // selección → solicitud → reapertura (Comercial) y saldo (Administración)
      const P=(etq,t)=>{ try{ return JSON.parse(t); }catch{ throw new Error(etq+' → '+t); } };
      // ---- PERMISOS: la recuperación, su estado, la lógica interna y las filas retenidas son SOLO del servidor (service_role) ----
      const neg=[]; for(const u of [A,C1U]) for(const sql of ["select public.com_recover_dni(1,0,'[]'::jsonb)::text r","select public.com_recover_dni_finish(1,0)::text r","select public.com_recovery_status()::text r",
          "select public._com_row_doc('{}'::jsonb)::text r","select count(*)::text r from public.com_ingest_held_rows","select count(*)::text r from public.com_recovery_progress"]) neg.push([u===A?'ADMIN':'COMERCIAL',sql.slice(14,48),await as(u,sql)]);
      const sr=await (async()=>{ await c.query('begin'); await c.query('set local role service_role'); try{ const r=(await c.query('select public.com_recovery_status() r')).rows[0].r; await c.query('rollback'); return Array.isArray(r); }catch(e){ await c.query('rollback'); return 'ERR '+e.message; } })();
      res('DV-08 PERMISOS: Administración y Comercial autenticados NO pueden ejecutar la recuperación, su cierre, su estado ni la lógica interna, ni leer filas retenidas o el avance; service_role SÍ',
        neg.every(x=>/^ERR permission denied/.test(String(x[2]))) && sr===true, {denegados:neg.filter(x=>/^ERR permission denied/.test(String(x[2]))).length+'/'+neg.length, otros:neg.filter(x=>!/^ERR permission denied/.test(String(x[2]))).map(x=>x[0]+' '+x[1]+' → '+String(x[2]).slice(0,60)), service_role:sr});
      const busca=P('buscar',await as(C1U,"select public.com_search_clients('28.777.666',12)::text r"));
      const cli=(await q("select id from public.com_clients where erp_id='F1'"))[0].id;
      const crea=P('crear',await as(C1U,"select public.com_create_request('FINANCIACION',$1,null,$2::jsonb,null,'v3-op')::text r",[cli,JSON.stringify({amount:1000,installments:1,first_due:new Date(Date.now()+5*864e5).toISOString().slice(0,10)})]));
      const reabre=P('reabrir',await as(C1U,"select public.com_request_detail($1)::text r",[(await q("select id from public.com_requests where op_id='v3-op'"))[0]?.id]));   // id como lo tiene la pantalla
      const fin=P('saldo',await as(A,"select public.com_client_finance($1)::text r",[cli]));
      const kpiPant=P('kpi',await as(C1U,"select public.com_kpi_for_client($1)::text r",[cli]));
      const kpiInt=(await q("select public._com_kpi_raw($1,'2026-11-24 12:00-03')::text r",[cli]))[0].r;
      res('DV-06 RECORRIDO: buscar por DNI → elegir → solicitud SIN CUIT → REABRIR conserva DNI 28777666; saldo de cuenta corriente = ÚLTIMO de la carga más reciente (999, NO VERIFICADO)',
        busca[0]?.doc_type==='DNI' && crea.status==='PENDIENTE' && reabre.client?.doc_type==='DNI' && reabre.client?.doc_number==='28777666' && !reabre.client?.cuit && Number(fin.cc_saldo)===999 && fin.cc_verificacion==='NO_VERIFICADO',
        {reabre:reabre.client, saldo:fin.cc_saldo});
      const ki=JSON.parse(kpiInt);   // ventana CUBIERTA por cargas diarias (ago–oct 2026): un 0 de agosto es legítimo (cubierto y sin compras)
      const ku=JSON.parse((await q("select public._com_kpi_raw($1,'2027-04-15 12:00-03')::text r",[cli]))[0].r);   // ventana SIN cargas (ene–mar 2027)
      const ceroSinCobertura=(ku.months||[]).filter(m=>m.covered===false && m.amount!==null && m.amount!==undefined);
      res('DV-07 KPI: sigue DESHABILITADO en pantalla; con cobertura distingue el cero legítimo (agosto cubierto = 0); SIN cobertura mensual dice «SIN HISTORIAL SUFICIENTE», sin promedio y sin convertir ningún mes en importe cero',
        kpiPant.status==='DESHABILITADO' && ki.status==='OK' && ki.months.find(m=>m.month.startsWith('2026-08'))?.covered===true
        && ku.status==='SIN_HISTORIAL' && /SIN HISTORIAL SUFICIENTE/.test(ku.detail) && !('average' in ku) && ceroSinCobertura.length===0,
        {pantalla:kpiPant.status, cubierta:ki.months.map(m=>m.month.slice(0,7)+'='+m.amount+(m.covered?'':'·sin')), sin_cobertura:ku.detail, meses_sin_cobertura:(ku.months||[]).map(m=>m.month?.slice(0,7)+':'+JSON.stringify(m.amount)+':'+m.covered)});
    }
  }
  if(FASE==='B'||FASE==='B2'){       // ===== B · versión ANTERIOR → V3 → RECUPERACIÓN (B2: la carga posterior entra ANTES de recuperar) =====
    await setup(false);
    await ingest('S1','2026-11-24',{backup:true}); if(!REAL) await ingest('C1','2026-11-24',{backup:true});
    const antes=(await q("select count(*)::int n from public.com_sc_documents where cuit ~ '^DNI:'"))[0].n;
    const clavesAntes=(await q("select coalesce(string_agg(distinct cuit, ',' order by cuit),'') k from public.com_sc_documents where cuit ~ '^DNI:'"))[0].k;
    const cuitAntes=(await q("select md5(string_agg(doc_key||'|'||amount||'|'||coalesce(last_saldo::text,'-')||'|'||seen_count||'|'||status, ',' order by doc_key)) h, count(*)::int n, sum(amount)::text t from public.com_sc_documents where cuit !~ '^DNI:'"))[0];
    await applyV3(); await padron(); putStore('S1'); if(!REAL) putStore('C1');
    if(FASE==='B2'){ await ingest('S2','2026-11-25'); await ingest('C2','2026-11-25'); }
    const r1=await recover(); const fB=await guardar(FASE==='B'?'B1':'B2x');
    const r2=await recover(); const fB2=await foto();
    const dudosos=(await q("select d.doc_key, d.status, d.conflict, (select count(*)::int from public.com_ingest_held_rows h where h.motivo='ATRIBUIDO_SIN_FILA_VALIDA' and h.resolved_at is null and h.row->>'doc_key'=d.doc_key) pendiente from public.com_sc_documents d where d.conflict @> '[{\"motivo\":\"SIN_FILA_VALIDA_EN_RESPALDO\"}]'"));
    writeFileSync(OUT+'/'+FASE+'_info.json',JSON.stringify({antes,clavesAntes,dudosos,cuitAntes,r1,r2,recDocs:await recDocs(),cuitDespues:(await q("select md5(string_agg(doc_key||'|'||amount||'|'||coalesce(last_saldo::text,'-')||'|'||seen_count||'|'||status, ',' order by doc_key)) h, count(*)::int n, sum(amount)::text t from public.com_sc_documents where cuit !~ '^DNI:'"))[0],
      progreso:await hay('public.com_recovery_progress')?(await q("select count(*)::int n, count(distinct (ingest_id,desde))::int u from public.com_recovery_progress"))[0]:{n:0,u:0}, segunda_igual:JSON.stringify(fB)===JSON.stringify(fB2)}));
    if(FASE==='B' && !REAL){ await ingest('S2','2026-11-25'); await ingest('C2','2026-11-25'); await guardar('B2'); }
  }
  if(FASE==='C'){                     // ===== C · sin respaldo, ausente, alterado, INTERRUMPIDA y retomada, posterior PARCIAL =====
    await setup(false);
    await ingest('S0','2026-11-20');                                 // SIN respaldo
    await ingest('S1','2026-11-24',{backup:true}); await ingest('C1','2026-11-24',{backup:true});
    FILES.SX=FILES.S2; FILES.SY=FILES.S3; await ingest('SX','2026-11-21',{backup:true}); await ingest('SY','2026-11-22',{backup:true});   // respaldo AUSENTE y ALTERADO
    await applyV3(); await padron(); putStore('S1'); putStore('C1'); putStore('SX',{absent:true}); putStore('SY',{alter:true});
    const ST=async()=>(await q("select to_regprocedure('public.com_recovery_status()') is not null v"))[0].v?JSON.parse((await q('select public.com_recovery_status()::text r'))[0].r):[];
    const parcial=await recover(c,{stopAfter:1}); const est1=await ST();
    const total=await recover(); const est2=await ST();
    await guardar('C');                                              // foto ANTES del posterior (comparable con B1)
    await ingest('S3','2026-11-28');                                 // Excel POSTERIOR con cobertura PARCIAL
    const est3=await ST();
    writeFileSync(OUT+'/C_info.json',JSON.stringify({parcial,est1,total,est2,est3,
      fac92:(await q("select count(*)::int n from public.com_sc_documents where comp like '%00000092%'"))[0].n,
      fac96:(await q("select first_ingest_id from public.com_sc_documents where comp like '%00000096%'"))[0]?.first_ingest_id, lbl:LBL, recDocs:await recDocs(),
      cc_s0:(await q("select count(*)::int n from public.com_cc_balances b join public.com_ingests i on i.id=b.ingest_id where i.file_name='S0.xlsx'"))[0].n}));
  }
  if(FASE==='D'){                     // ===== D · DOS recuperaciones CONCURRENTES =====
    await setup(false); await ingest('S1','2026-11-24',{backup:true}); await ingest('C1','2026-11-24',{backup:true});
    await applyV3(); await padron(); putStore('S1'); putStore('C1');
    const k1=await conn(), k2=await conn(); const [a,b]=await Promise.all([recover(k1),recover(k2)]); await k1.end(); await k2.end();
    await guardar('D'); writeFileSync(OUT+'/D_info.json',JSON.stringify({a,b,progreso:await hay('public.com_recovery_progress')?(await q("select count(*)::int n, count(distinct (ingest_id,desde))::int u from public.com_recovery_progress"))[0]:{n:0,u:0},
      incidencias_duplicadas:(await q("select count(*)::int n from (select ingest_id, cuit, coalesce(doc_key,''), kind from public.com_reconciliation_issues group by 1,2,3,4 having count(*)>1) x"))[0].n}));
  }
  if(FASE==='COMPARAR'){              // ===== contraste entre bases =====
    const J=n=>existsSync(OUT+'/'+n+'.json')?JSON.parse(readFileSync(OUT+'/'+n+'.json','utf8')):null;
    const soloDni=f=>f&&{docs:Object.fromEntries(Object.entries(f.docs).filter(([k])=>k.startsWith('DNI:'))),kpi:f.kpi};
    const marcado=d=>d && d.estado==='CONFLICTO' && (d.conflictos||[]).some(x=>/SIN_FILA_VALIDA_EN_RESPALDO/.test(x));
    const dif=(a,b)=>{ if(!a||!b) return ['FALTA LA FOTO']; const out=[]; const ks=new Set([...Object.keys(a.docs),...Object.keys(b.docs).filter(k=>!(marcado(b.docs[k]) && !a.docs[k]))]);
      for(const k of ks){ const x=a.docs[k],y=b.docs[k]; if(JSON.stringify(x)!==JSON.stringify(y)) out.push({k,a:x||null,b:y||null}); }
      for(const p of ['inc','cc','kpi']) if(a[p]!==undefined && JSON.stringify(a[p])!==JSON.stringify(b[p])) out.push({parte:p,a:a[p],b:b[p]}); return out; };
    const A1=J('A1'),B1=J('B1'),Bi=J('B_info'); const d1=dif(A1,B1);
    res('RV-01 RECUPERACIÓN = IMPORTACIÓN NUEVA: base B (anterior → V3 → recuperación) == base A (V3 directa), por clave: cliente, importe, fecha, saldo, clase, estado, CONFLICTOS (mismo lote y entre lotes), repeticiones, incidencias, saldos de cuenta corriente y efecto en el KPI',
        d1.length===0 && Object.keys(A1?.docs||{}).some(k=>k.startsWith('DNI:')), d1.length?d1.slice(0,2):{comprobantes:Object.keys(A1.docs).length, dni:Object.keys(A1.docs).filter(k=>k.startsWith('DNI:')).length, incidencias:A1.inc.length});
    const esperadasAntes=REAL?CFG.clave_dni:'DNI:12345678,DNI:21000111,DNI:21000222,DNI:28777666,DNI:7123456';
    res('RV-02 punto de partida de B = PRODUCCIÓN (corrección del 19/11): la versión anterior solo cruzaba DNI con cliente ÚNICO y ACTIVO en el padrón; el compartido y los que no están en el padrón quedaban fuera',
        Bi && Bi.clavesAntes===esperadasAntes, Bi&&{claves_cruzadas_por_la_version_anterior:Bi.clavesAntes, comprobantes:Bi.antes});
    if(!REAL){ const dd=Bi?.dudosos||[];
      res('RV-12 DUDOSO de la versión anterior: el comprobante de la fila «12X345678» que la versión del 19/11 atribuyó a 12345678 queda MARCADO (CONFLICTO → fuera del KPI), PENDIENTE de revisión y NO se borra',
          dd.length===1 && /FACB000100000021/.test(dd[0].doc_key) && dd[0].status==='CONFLICTO' && dd[0].pendiente===1, dd); }
    res('RV-03 SEGUNDA recuperación idéntica: todos los lotes «YA_APLICADO», foto IDÉNTICA, sin incidencias ni progreso duplicados',
        Bi && Bi.segunda_igual && Bi.r2.resultados.every(x=>x.lotes===x.ya_aplicados && x.agregados===0 && x.repetidos===0) && Bi.progreso.n===Bi.progreso.u, Bi&&{segunda:Bi.r2.resultados});
    res('RV-04 filas con CUIT INTACTAS (importe, saldo, repeticiones, estado) entre la carga anterior y la recuperación', Bi && Bi.cuitAntes.h===Bi.cuitDespues.h && Bi.cuitAntes.t===Bi.cuitDespues.t, Bi&&{antes:Bi.cuitAntes,despues:Bi.cuitDespues});
    if(!REAL){
      const d2=dif(J('A2'),J('B2')); res('RV-05 después de una carga POSTERIOR, B sigue == A (saldo más reciente, repeticiones, primera y última carga)', d2.length===0, d2.slice(0,2));
      const sinCarga=f=>f&&{...f,inc:[...new Set(f.inc.map(x=>x.split('|').slice(1).join('|')))].sort()};
      const d3=dif(sinCarga(J('A2')),sinCarga(J('B2x'))), B2i=J('B2_info'), dupl=J('B2x')?J('B2x').inc.map(x=>x.split('|').slice(1).join('|')).length-new Set(J('B2x').inc.map(x=>x.split('|').slice(1).join('|'))).size:-1;
      res('RV-06 carga POSTERIOR YA INCORPORADA antes de recuperar: la recuperación NO reemplaza el saldo más reciente; comprobantes, saldos de cuenta corriente y KPI == importación directa en orden; MISMAS incidencias sin duplicar (las detecta primero la carga que llegó primero)',
          d3.length===0 && dupl===0 && B2i && B2i.segunda_igual, {dif:d3.slice(0,2), incidencias_duplicadas:dupl});
      const Ci=J('C_info'); const dC=JSON.stringify(Ci?.recDocs||'x')===JSON.stringify(Bi?.recDocs||'y')?[]:[{C:Ci?.recDocs?.length,B:Bi?.recDocs?.length}];
      const st=(e,l)=>e.find(x=>Ci.lbl[x.ingest_id]===l)?.estado;
      res('RV-07 INTERRUMPIDA tras 1 lote → INCOMPLETA; RETOMADA → RECUPERADA, con el mismo resultado que sin interrupción',
          Ci && /INTERRUMPIDA/.test(Ci.parcial.errores[0]?.error||'') && st(Ci.est1,'S1')==='INCOMPLETA' && st(Ci.est2,'S1')==='RECUPERADA' && dC.length===0 && (Bi?.recDocs||[]).length>0,
          {est1:st(Ci?.est1||[],'S1'), est2:st(Ci?.est2||[],'S1'), creados_por_la_recuperacion:{C:Ci?.recDocs?.length,B:Bi?.recDocs?.length}, dif:dC});
      res('RV-08 respaldo AUSENTE y ALTERADO: se informan y NO se toca nada de esas cargas (siguen PENDIENTE)',
          Ci && Ci.total.errores.some(e=>Ci.lbl[e.ingest_id]==='SX' && /RESPALDO_AUSENTE/.test(e.error)) && Ci.total.errores.some(e=>Ci.lbl[e.ingest_id]==='SY' && /RESPALDO_ALTERADO/.test(e.error))
          && st(Ci.est2,'SX')==='PENDIENTE' && st(Ci.est2,'SY')==='PENDIENTE', Ci?.total.errores);
      res('RV-09 carga SIN RESPALDO: sigue SIN_FUENTE aunque llegue un Excel POSTERIOR PARCIAL; su comprobante con DNI fuera del padrón (FAC 92, que la versión anterior descartó) NO aparece; lo que trae el posterior (FAC 96) queda bajo SU carga; su saldo de cuenta corriente no existe (no reconstruible)',
          Ci && st(Ci.est3,'S0')==='SIN_FUENTE' && Ci.fac92===0 && Ci.lbl[Ci.fac96]==='S3' && Ci.cc_s0===0, {S0:st(Ci?.est3||[],'S0'), fac92:Ci?.fac92, fac96_bajo:Ci&&Ci.lbl[Ci.fac96]});
      const Di=J('D_info'), dD=dif(B1,J('D'));
      res('RV-10 DOS recuperaciones CONCURRENTES: resultado == una sola recuperación; cada lote aplicado UNA vez; sin incidencias duplicadas',
          Di && dD.length===0 && Di.progreso.n===Di.progreso.u && Di.incidencias_duplicadas===0, {progreso:Di?.progreso, dif:dD.slice(0,1)});
    } else {
      const g=A1.kpi[CFG.clave_dni]; const cls={}; for(const d of Object.values(A1.docs)) if(d.doc===CFG.clave_dni && d.estado!=='CONFLICTO'){ const k=d.clase||'SIN_CLASE'; cls[k]=(cls[k]||0)+1; }
      const meses=Object.fromEntries((g||'').split(' ').map(x=>x.split('=')).map(([m,v])=>[m,Number(v)]));
      res('RV-11 EXCEL REAL · caso del DNI documentado: clases y montos mensuales (A y B) = cálculo INDEPENDIENTE',
          Object.entries(CFG.esperado.meses).every(([m,v])=>Math.abs(meses[m]-v)<0.005) && JSON.stringify(B1.kpi[CFG.clave_dni])===JSON.stringify(g), {meses_ok:Object.keys(CFG.esperado.meses).length, clases:cls});
    }
  }
}catch(e){ res('DV-XX ERROR en fase '+FASE,false,String(e.message).slice(0,300)+' '+String(e.stack||'').split('\n')[1]); }
finally{ if(FASE!=='COMPARAR'){ try{await c.end();}catch{} await server.stop(); } }
for(const r of R) console.log((r.ok?'PASS':'FAIL')+' | '+r.name+' | '+r.detail.slice(0,320));
console.log('DNI V3 · FASE '+FASE, R.filter(r=>r.ok).length,'/',R.length); process.exitCode=R.every(r=>r.ok)?0:1;
