// SOLO PRUEBAS LOCALES · HALLAZGOS 1 y 2 (V2): recuperación del historial con DNI desde el RESPALDO + validación del documento ORIGINAL.
// Sin argumentos: datos FICTICIOS generados en memoria (lo que queda en el repositorio). Con EXCEL=<ruta>: el Excel real (SOLO local; nunca a Git).
import EmbeddedPostgres from './tooling/node_modules/embedded-postgres/dist/index.js';
import pg from './tooling/node_modules/pg/lib/index.js';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import vm from 'node:vm';
import { recoverAll, appReader, sha256 } from '../tools/recuperacion_dni_core.mjs';
import { pickRecords } from '../src/online/com-capture.js';
const vars={};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
const REAL=process.env.EXCEL||'', PORT=55447, PW='local-recup';
const OLD=['QA/base_setup.sql','QA/storage_stub.sql','propuestas/comercial/20261201000100_comercial_autorizaciones.sql','propuestas/comercial/20261201000200_comercial_cuotas_respaldo.sql','propuestas/comercial/20261201000300_comercial_consultar_aprobacion.sql','propuestas/comercial/20261201000400_comercial_alarma_urgente.sql','propuestas/comercial/20261201000500_comercial_admin_sesion_vigente.sql','propuestas/comercial/20261201000600_comercial_modulo_historial.sql','propuestas/comercial/20261201000700_comercial_sesion_vigente_total.sql','propuestas/comercial/20261201000800_comercial_v4_alarma_escala_push.sql','propuestas/comercial/20261201000900_comercial_v5_permisos_kpi_fechas.sql','propuestas/comercial/20261201001000_comercial_v6_push_instalacion.sql','propuestas/comercial/20261201001100_comercial_kpi_facturacion.sql','propuestas/comercial/20261201001200_comercial_cuotas_calendario.sql','propuestas/comercial/20261201001300_comercial_alarma_solicitud.sql','supabase/migrations/20261119190000_kpi_cobertura_historica_verificada.sql','supabase/migrations/20261119191000_kpi_comprobantes_por_dni.sql'], V2='propuestas/comercial/20261201001400_comercial_documento_dni.sql';
const server=new EmbeddedPostgres({databaseDir:'/tmp/okd-recup',port:PORT,user:'postgres',password:PW,persistent:false,createPostgresUser:true,postgresFlags:['-c','unix_socket_directories=','-c','listen_addresses=127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const R=[]; const res=(name,ok,detail='')=>R.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
const read=appReader(process.cwd());
// ---------- planilla FICTICIA (mismas columnas que el informe de cuenta corriente de Cianbox) ----------
function fictitious(){
  const ctx={self:{},console}; ctx.window=ctx; vm.createContext(ctx); vm.runInContext(readFileSync('public/legacy/xlsx.full.min.js','utf8'),ctx);
  const H=['Cliente','Nombre fantasía','CUIT','F. Emisión','F. Vencimiento','Comprobante','Moneda','Tasa de cambio','Monto original','Ventas','Cobros','Saldo Comp.','Saldo','Vendedor','Zona','Plazo'];
  const dmy=f=>f?f.slice(8,10)+'/'+f.slice(5,7)+'/'+f.slice(0,4):null;   // fecha como la lee el lector de la app (DD/MM/AAAA)
  const row=(c,doc,f,comp,m,ve,co,s)=>[c,null,doc,dmy(f),dmy(f),comp,'Peso',1,m,ve,co,s,null,'V','Z',0];
  const rows=[H,
    row('CLIENTE DNI PRUEBA',28777666,null,'Saldo Anterior',null,5000,null,null),
    row('CLIENTE DNI PRUEBA',28777666,'2026-09-03','FAC [B] 0001-00000001',1000,1000,0,0),
    row('CLIENTE DNI PRUEBA',28777666,'2026-09-10','NDP [X] 0001-00000002',500,500,0,100),
    row('CLIENTE DNI PRUEBA','28.777.666','2026-09-12','NOC [B] 0001-00000003',-200,-200,0,0),
    row('CLIENTE DNI PRUEBA',28777666,'2026-09-15','REC [X] 0001-00000004',800,0,800,0),
    row('CLIENTE DNI PRUEBA',28777666,'2026-09-16','REP [X] 0001-00000005',300,0,300,0),
    row('CLIENTE DNI PRUEBA',28777666,'2026-10-02','FAC [B] 0001-00000006',700,700,0,700),
    row('CLIENTE PUNTOS PRUEBA','12.345.678','2026-09-20','FAC [B] 0001-00000020',100,100,0,0),
    row('CLIENTE PUNTOS PRUEBA','12X345678','2026-09-21','FAC [B] 0001-00000021',999,999,0,0),   // MISMO número con una letra: debe RECHAZARSE
    row('COMPARTIDO UNO',31222333,'2026-09-07','FAC [B] 0001-00000012',333,333,0,0),
    row('CLIENTE CUIT PRUEBA SA',30500010912,'2026-09-09','FAC [A] 0001-00000014',4000,4000,0,0),
    row('CLIENTE CUIT PRUEBA SA','30-50001091-2','2026-10-09','FAC [A] 0001-00000015',4500,4500,0,4500)];
  const wb=ctx.XLSX.utils.book_new(); ctx.XLSX.utils.book_append_sheet(wb,ctx.XLSX.utils.aoa_to_sheet(rows),'Clientes');
  return Buffer.from(ctx.XLSX.write(wb,{type:'buffer',bookType:'xlsx'}));
}
// Modo REAL: padrón, claves y totales esperados se leen de un archivo LOCAL (EXCEL_CONFIG), fuera del repositorio: aquí no hay datos reales.
const CFG=REAL?JSON.parse(readFileSync(process.env.EXCEL_CONFIG||'/nonexistent','utf8')):null;
const PADRON=REAL?CFG.padron
 :[{_row:2,erp_id:'F1',razon_social:'CLIENTE DNI PRUEBA',doc_type:'DNI',doc_number:'28.777.666'},{_row:3,erp_id:'F2',razon_social:'CLIENTE CUIT PRUEBA SA',doc_type:'CUIT',doc_number:'30-50001091-2'},
   {_row:4,erp_id:'F3',razon_social:'CLIENTE PUNTOS PRUEBA',doc_type:'DNI',doc_number:'12.345.678'},{_row:5,erp_id:'F4',razon_social:'COMPARTIDO UNO',doc_type:'DNI',doc_number:'31222333'},
   {_row:6,erp_id:'F5',razon_social:'COMPARTIDO DOS',doc_type:'DNI',doc_number:'31.222.333'},{_row:7,erp_id:'F6',razon_social:'PADRON CON LETRA',doc_type:'DNI',doc_number:'12X345670'}];
const KEY=REAL?CFG.clave_dni:'DNI:28777666', CUITK=REAL?CFG.clave_cuit:'30500010912';
let c;
try{
  rmSync('/tmp/okd-recup',{recursive:true,force:true}); await server.initialise(); await server.start();
  c=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await c.connect();
  const q=async(sql,a=[])=>(await c.query(sql,a)).rows;
  for(const f of OLD) await c.query(pre(readFileSync(f,'utf8')));
  await c.query(pre(readFileSync('propuestas/comercial/comercial_test.sql','utf8')));
  const as=async(u,sql,args=[])=>{ await c.query('begin'); await c.query(`select tst.u('${u}')`); await c.query('set local role authenticated');
    try{ const r=await c.query(sql,args); await c.query('commit'); return r.rows[0]?.r; }catch(e){ await c.query('rollback'); return 'ERR '+e.message; } };
  const A='e0000000-0000-0000-0000-00000000000a', O='e0000000-0000-0000-0000-000000000006', C1='c0000000-0000-0000-0000-0000000000c1';
  await as(A,"select public.com_import_clients('padron.xlsx','sha-recup',$1::jsonb)::text r",[JSON.stringify(PADRON)]);
  // ===== 1) CARGA con la VERSIÓN ANTERIOR (sin 001400), con su RESPALDO registrado =====
  const buf=REAL?readFileSync(REAL):fictitious(); const sha=sha256(buf), path='SC/'+sha+'.xlsx'; const parsed=read(buf,'informe.xlsx');
  const rows=pickRecords('sc',parsed.records);   // (la ingesta ANTERIOR ignora cuit_raw: es la versión previa)
  const ingest=async(hash,day,src)=>{ let ack; const nb=Math.ceil(rows.length/2000);
    for(let b=1;b<=nb;b++) ack=await as(O,"select public.com_ingest('SC',$1::jsonb,$2::jsonb)::text r",[JSON.stringify({hash,file_name:'informe.xlsx',loaded_at:day,batch:b,batches:nb}),JSON.stringify(rows.slice((b-1)*2000,b*2000))]);
    const id=JSON.parse(ack).ingest_id;
    if(src){ const fid=(await q("insert into public.com_source_files(kind,version,sha256,size_bytes,original_name,mime,storage_path,uploaded_by) values('SC',1,$1,$2,'informe.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',$3,$4) returning id",[sha,buf.length,path,A]))[0].id;
      await q('update public.com_ingests set source_file_id=$1 where id=$2',[fid,id]); }
    return {id,ack:JSON.parse(ack)}; };
  const g1=await ingest('carga-anterior-1','2026-11-24',true);
  const antes=(await q("select count(*)::int n from public.com_sc_documents where cuit like 'DNI:%' or cuit=$1",[KEY.slice(4)]))[0].n;
  const cuitSnap=async()=>(await q("select md5(string_agg(doc_key||'|'||amount||'|'||coalesce(last_saldo::text,'-')||'|'||seen_count||'|'||last_ingest_id, ',' order by doc_key)) h, count(*)::int n, sum(amount)::text tot from public.com_sc_documents where cuit !~ '^DNI:'"))[0];
  const clavesAntes=(await q("select coalesce(string_agg(distinct cuit, ',' order by cuit),'') k from public.com_sc_documents where cuit like 'DNI:%'"))[0].k;
  res('RC-01 VERSIÓN ANTERIOR = PRODUCCIÓN (corrección del 19/11): solo cruzó DNI con cliente ÚNICO y ACTIVO en el padrón y DESCARTÓ el resto («sin_cuit»)',
      g1.ack.stats.sin_cuit>0 && clavesAntes===(REAL?CFG.clave_dni:'DNI:12345678,DNI:28777666'), {sin_cuit:g1.ack.stats.sin_cuit, claves_cruzadas:clavesAntes, documentos_dni:antes});
  // segunda carga histórica SIN respaldo (para el informe de «sin respaldo»)
  const g2=await ingest('carga-anterior-sin-respaldo','2026-11-25',false);
  const cuitAntes=await cuitSnap();   // estado de los clientes CUIT con TODAS las cargas anteriores, justo antes de la V2
  // ===== 2) SE APLICA LA V2 =====
  await c.query(readFileSync(V2,'utf8'));
  // ===== 3) RECUPERACIÓN desde el respaldo, DOS veces (la herramienta real; «descarga» = el original guardado) =====
  const store={[path]:buf};
  const ingests=(await q("select i.id, i.kind, i.status, f.storage_path, f.sha256 from public.com_ingests i left join public.com_source_files f on f.id=i.source_file_id order by i.id")).map(x=>({id:Number(x.id),kind:x.kind,status:x.status,source:x.storage_path?{storage_path:x.storage_path,sha256:x.sha256}:null}));
  const rpc=async(id,desde,rws)=>JSON.parse((await q('select public.com_recover_dni($1,$2,$3::jsonb)::text r',[id,desde,JSON.stringify(rws)]))[0].r);   // API V3: lote con posición
  const finish=async(id,total)=>JSON.parse((await q('select public.com_recover_dni_finish($1,$2)::text r',[id,total]))[0].r);
  const docsSnap=async()=>(await q("select md5(string_agg(doc_key||'|'||amount||'|'||coalesce(last_saldo::text,'-')||'|'||seen_count||'|'||last_ingest_id||'|'||status, ',' order by doc_key)) h, count(*)::int n from public.com_sc_documents"))[0];
  const r1=await recoverAll({ingests,apply:true,read,download:async p=>store[p],rpc,finish});
  const s1=await docsSnap();
  const r2=await recoverAll({ingests,apply:true,read,download:async p=>store[p],rpc,finish});
  const s2=await docsSnap();
  const t1=r1.resultados.find(x=>x.ingest_id===g1.id)||{}, t2=r2.resultados.find(x=>x.ingest_id===g1.id)||{};
  res('RC-02 RECUPERACIÓN desde el respaldo: agrega los comprobantes con DNI de la carga histórica (huella del original verificada) e informa la carga SIN RESPALDO',
      t1.agregados>0 && r1.sin_respaldo.some(x=>x.ingest_id===g2.id) && r1.errores.length===0, {primera:t1, sin_respaldo:r1.sin_respaldo});
  res('RC-03 SEGUNDA recuperación: NO agrega movimientos NI modifica saldos (todo «sin cambios»; los comprobantes, importes, saldos y conteos quedan IDÉNTICOS)',
      t2.agregados===0 && t2.repetidos===0 && t2.conflictos===0 && t2.ya_aplicados===t2.lotes && t2.lotes>0 && s1.h===s2.h && s1.n===s2.n, {segunda:t2, iguales:s1.h===s2.h});
  const cuitDesp=await cuitSnap();
  res('RC-04 clientes con CUIT: sus comprobantes, IMPORTES y saldos quedan EXACTAMENTE iguales tras la V2 y la recuperación', cuitAntes.h===cuitDesp.h && cuitAntes.tot===cuitDesp.tot, {antes:cuitAntes, despues:cuitDesp});
  // ===== conciliación del cliente DNI =====
  const cls=await q("select coalesce(class,'SIN_CLASE') clase, count(*)::int n, round(sum(amount),2)::text monto from public.com_sc_documents where cuit=$1 group by 1 order by 1",[KEY]);
  const meses=await q("select to_char(m,'YYYY-MM') mes, (public._com_month_sales($1, m::date))->>'amount' monto from generate_series('2026-05-01'::date,'2026-11-01','1 month') m",[KEY]);
  const MES=Object.fromEntries(meses.map(x=>[x.mes,Number(x.monto)]));
  const esperado=REAL?CFG.esperado
                      :{clases:'NOTA_CREDITO:1:-200.00 PAGO:1:800.00 SIN_CLASE:1:300.00 VENTA:3:2200.00',meses:{'2026-09':1300,'2026-10':700}};
  const clsTxt=cls.map(x=>x.clase+':'+x.n+':'+x.monto).join(' ');
  res('RC-05 CONCILIACIÓN del cliente DNI tras recuperar: comprobantes por clase y montos mensuales = cálculo independiente sobre la planilla',
      clsTxt===esperado.clases && Object.entries(esperado.meses).every(([k,v])=>Math.abs(MES[k]-v)<0.005), {clases:clsTxt, meses:MES});
  if(!REAL){
    // ===== 4) HALLAZGO 2 · recorrido COMPLETO: lector → ingesta V2 → consulta comercial =====
    const recs=parsed.records.filter(r=>/12.?.?345.?678|12X/.test(String(r.cuit_raw)));
    const g3=await ingest('carga-v2','2026-11-26',false);   // carga NUEVA con la V2 (lector con el texto original)
    const docs12=await q("select comp, amount::text from public.com_sc_documents where cuit='DNI:12345678' and status<>'CONFLICTO' order by comp");
    const dud12=await q("select comp, status, conflict from public.com_sc_documents where cuit='DNI:12345678' and conflict @> '[{\"motivo\":\"SIN_FILA_VALIDA_EN_RESPALDO\"}]'");
    res('RC-06 LECTOR → INGESTA: «12.345.678» se reconoce como DNI 12345678; «12X345678» se RECHAZA antes de quitar la letra; el 999 que la versión anterior le había atribuido queda MARCADO (CONFLICTO, fuera del KPI)',
        recs.map(r=>r.cuit_raw).sort().join()===['12.345.678','12X345678'].sort().join() && docs12.length===1 && Number(docs12[0].amount)===100 && /0001-00000020/.test(docs12[0].comp)
        && dud12.length===1 && /0001-00000021/.test(dud12[0].comp) && dud12[0].status==='CONFLICTO',
        {texto_original_del_lector:recs.map(r=>r.cuit_raw), validos_DNI_12345678:docs12, dudoso_de_la_version_anterior_marcado:dud12.map(x=>x.comp+':'+x.status)});
    await as(A,"select public.com_import_clients('padron.xlsx','sha-recup-v2',$1::jsonb)::text r",[JSON.stringify(PADRON)]);   // el padrón se vuelve a importar con la V2
    const busca=JSON.parse(await as(C1,"select public.com_search_clients('12.345.678',12)::text r")); const letra=JSON.parse(await as(C1,"select public.com_search_clients('PADRON CON LETRA',12)::text r"));
    const kpiPuntos=(await q("select public._com_client_doc_key(c) k from public.com_clients c where erp_id='F3'"))[0].k;
    res('RC-07 CONSULTA COMERCIAL: el cliente «12.345.678» se encuentra como DNI 12345678 y su clave cruza su historial; un padrón con «12X345670» queda EN REVISIÓN (no seleccionable, sin clave): nunca se limpia la letra',
        busca[0]?.doc_type==='DNI' && busca[0]?.doc_number==='12345678' && busca[0]?.selectable===true && kpiPuntos==='DNI:12345678'
        && letra[0]?.selectable===false && (await q("select public._com_client_doc_key(c) k from public.com_clients c where erp_id='F6'"))[0].k===null, {busqueda:busca[0]?.doc_number, padron_con_letra:{selectable:letra[0]?.selectable, motivos:letra[0]?.review_reasons}});
    const amb=await q("select erp_id, public._com_client_doc_key(c) k, (public._com_kpi_raw(id))->>'detail' kpi from public.com_clients c where erp_id in ('F4','F5') order by erp_id");
    res('RC-08 DNI COMPARTIDO (31222333 en dos clientes): queda SIN ATRIBUIR a ninguno, aunque su comprobante exista',
        amb.every(x=>x.k===null && /DNI compartido|ni DNI válido y único|no tiene CUIT\/CUIL/.test(x.kpi)) && (await q("select count(*)::int n from public.com_sc_documents where cuit='DNI:31222333'"))[0].n===1, amb);
  }
}catch(e){ res('RC-XX ERROR',false,String(e.message).slice(0,300)); }
finally{ try{await c.end();}catch{} await server.stop(); }
for(const r of R) console.log((r.ok?'PASS':'FAIL')+' | '+r.name+' | '+r.detail.slice(0,300));
console.log((REAL?'RECUPERACIÓN (EXCEL REAL, LOCAL)':'RECUPERACIÓN Y DOCUMENTO (FICTICIO)'),R.filter(r=>r.ok).length,'/',R.length); process.exitCode=R.every(r=>r.ok)?0:1;
