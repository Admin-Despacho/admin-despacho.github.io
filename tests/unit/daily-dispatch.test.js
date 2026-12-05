import {describe,it,expect,vi} from 'vitest';
import {summarizeDay,renderDailyDispatch} from '../../supabase/functions/_shared/daily-dispatch-report.js';
import {buildDailyMime} from '../../supabase/functions/_shared/daily-dispatch-mime.js';
import {sendDailyDispatch} from '../../supabase/functions/_shared/daily-dispatch-worker.js';
const route={number:'01-000001',version:1,carrier_name:'Prueba <script>',carrier_kind:'INTERNO',dispatch_mode:'APP',operational_status:'PUBLICADA',file_name:'Hoja_01-000001_v1.pdf',storage_path:'test.pdf',sheet_snapshot:{stops:[{stop_type:'PEDIDO',order_numbers:['P1','FLETE']},{stop_type:'UBICACION_INTERNA',internal_location_key:'S1'}],pdf_model:{items:[{type:'row',r:{id:1,mainOrder:'P1',monto:1250.50,bultos:2}},{type:'row',r:{id:2,stopType:'UBICACION_INTERNA',internalLocationKey:'S1',monto:999999,bultos:null,locationOrders:[{main:'T1'},{main:'T2'},{main:'T1'}]}}]}}};
const pdf=new TextEncoder().encode('%PDF-1.4\n%%EOF');
const args={key:'test-1',from:'fgutierrez@okaccesorios.com',to:['a@example.com'],cc:['b@example.com','a@example.com'],subject:'Informe',html:'<p>Informe</p>',text:'Informe',attachments:[{name:'Hoja_1.pdf',bytes:pdf},{name:'Hoja_2.pdf',bytes:pdf}],maxMimeBytes:100000};
describe('informe diario',()=>{
 it('separa pedidos de traslados y excluye monto espurio',()=>{const t=summarizeDay([route]).total;expect(t.orders).toBe(1);expect(t.transfers).toBe(2);expect(t.amount).toBe(125050);expect(t.packages).toBe(2);expect(t.missingPackages).toBe(1);});
 it('incluye la hoja no conciliada en Revisar y cuenta la hoja válida una sola vez',()=>{
   const broken=structuredClone(route);broken.number='02-000001';broken.sheet_snapshot.pdf_model.items.pop();
   const report=summarizeDay([broken,route,route]);
   expect(report.rows).toHaveLength(2);expect(report.total.amount).toBe(125050);
   const mail=renderDailyDispatch({day:'2026-12-04',time:'21:00',report});
   for(const body of [mail.html,mail.text]){expect(body).toContain('Revisar');expect(body).toContain('Total parcial');expect(body).not.toContain('undefined');}
 });
 it('informa una fila sin número por $2.000 en el mismo correo',()=>{
   const r=structuredClone(route);r.sheet_snapshot.pdf_model.items.push({type:'row',r:{id:3,monto:2000}});
   const report=summarizeDay([r]);expect(report.total.amount).toBe(325050);
   const mail=renderDailyDispatch({day:'2026-12-04',time:'21:00',report});
   for(const body of [mail.html,mail.text]){expect(body).toContain('Revisar');expect(body).toContain('Pedido sin número');}
 });
 it('escapa HTML y distingue el importe no cobrado',()=>{const body=renderDailyDispatch({day:'2026-11-18',time:'16:45',report:summarizeDay([route])});expect(body.html).toContain('&lt;script&gt;');expect(body.html).not.toContain('<script>');expect(body.html).toContain('No incluye traslados');});
 it('genera un MIME determinista con todos los PDF y CC sin duplicados',async()=>{const a=await buildDailyMime(args),b=await buildDailyMime(args);expect(a.fingerprint).toBe(b.fingerprint);expect(a.raw).toContain('Cc: <b@example.com>');expect(a.raw).not.toMatch(/^Bcc:/mi);expect(a.raw.match(/Content-Disposition: attachment/g)).toHaveLength(2);});
 it('bloquea adjuntos ausentes, inválidos o demasiado grandes',async()=>{await expect(buildDailyMime({...args,attachments:[]})).rejects.toThrow();await expect(buildDailyMime({...args,attachments:[{name:'a.pdf',bytes:new Uint8Array(10)}]})).rejects.toThrow('PDF_INVALIDO');await expect(buildDailyMime({...args,maxMimeBytes:10})).rejects.toThrow('LIMITE_ADJUNTOS_SUPERADO');});
 it('no envía si está desactivado',async()=>{const store={config:async()=>({active:false}),prepare:vi.fn()};const delivery={runtime:vi.fn()};expect((await sendDailyDispatch(null,{store,delivery})).stop).toBe('DISABLED');expect(store.prepare).not.toHaveBeenCalled();expect(delivery.runtime).not.toHaveBeenCalled();});
 it('reconcilia aceptación previa sin reenviar ni descargar PDF',async()=>{const job={state:'CLAIMED',id:'j',batch_id:'b',recipient:'a@example.com',token:'t'};const store={config:async()=>({active:true,max_mime_bytes:100000}),prepare:async()=>({state:'ALREADY_CREATED'}),claim:vi.fn().mockResolvedValueOnce(job).mockResolvedValueOnce({state:'NO_PENDING'}),finish:vi.fn(async()=>true),download:vi.fn()};const delivery={runtime:async()=>({provider:'SMTP',connected:true,email:args.from}),lookup:async()=>({state:'ACCEPTED',id:'ref'}),deliver:vi.fn()};expect((await sendDailyDispatch(null,{store,delivery})).sent).toBe(1);expect(delivery.deliver).not.toHaveBeenCalled();expect(store.download).not.toHaveBeenCalled();});
 it('retiene resultado incierto sin reenviar',async()=>{const job={state:'CLAIMED',id:'j',batch_id:'b',recipient:'a@example.com',token:'t'};const store={config:async()=>({active:true,max_mime_bytes:100000}),prepare:async()=>({state:'ALREADY_CREATED'}),claim:vi.fn().mockResolvedValueOnce(job).mockResolvedValueOnce({state:'NO_PENDING'}),finish:vi.fn(async()=>true)};const delivery={runtime:async()=>({provider:'SMTP',connected:true,email:args.from}),lookup:async()=>({state:'HELD'}),deliver:vi.fn()};expect((await sendDailyDispatch(null,{store,delivery})).held).toBe(1);expect(delivery.deliver).not.toHaveBeenCalled();});
});

describe('continuidad del informe al cierre',()=>{
 it.each([[],[{...route,storage_path:null,file_name:null}],[route,{...route,number:'02-000001',storage_path:null,file_name:null}]])('sella todos los movimientos con los adjuntos disponibles',async(...input)=>{
   const routes=input.filter(r=>r && typeof r==='object' && 'number' in r);
   const seal=vi.fn(async()=>true);
   const store={config:async()=>({active:true,max_mime_bytes:100000}),prepare:async()=>({state:'READY',id:'batch1',day:'2026-11-20',time:'17:30',recipients:args.to,routes}),download:async()=>pdf,seal,claim:async()=>({state:'NO_PENDING'})};
   await sendDailyDispatch(null,{store,delivery:{runtime:async()=>({provider:'SMTP',connected:true,email:args.from})}});
   const snapshot=seal.mock.calls[0][1];
   expect(snapshot.files.length).toBe(routes.filter(r=>r.storage_path).length);
   expect(snapshot.missing.length).toBe(routes.filter(r=>!r.storage_path).length);
   expect(snapshot.text).toContain(routes.length?'PDF pendientes':'no hubo hojas');
 });
});
