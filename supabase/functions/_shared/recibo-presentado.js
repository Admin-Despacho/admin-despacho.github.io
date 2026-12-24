import {PDFDocument,StandardFonts,rgb} from 'npm:pdf-lib@1.17.1';
import {LOGO_PNG_BASE64} from './ok-accesorios-logo.js';
import {money,fmtNum} from './recibo-mail.js';
const U9 = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const D9 = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const C9 = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
function menosDeMil(n, apocopar) {
  if (n === 0) return ''; if (n === 100) return 'cien';
  const c = Math.floor(n / 100), r = n % 100; let s = C9[c];
  if (r) { let t; if (r < 30) t = U9[r]; else { t = D9[Math.floor(r / 10)]; if (r % 10) t += ' y ' + U9[r % 10]; } s = (s ? s + ' ' : '') + t; }
  if (apocopar) s = s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  return s;
}
export function enLetrasEntero(n, apocopar = true) {
  if (n === 0) return 'cero';
  const parts = []; const mm = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), r = n % 1000;
  if (mm) parts.push(mm === 1 ? 'un millón' : enLetrasEntero(mm, true) + ' millones');
  if (mil) parts.push(mil === 1 ? 'mil' : menosDeMil(mil, true) + ' mil');
  if (r) parts.push(menosDeMil(r, apocopar));
  return parts.join(' ');
}
export function enLetras(cents, cur = 'ARS') {
  const e = Math.floor(cents / 100), c = cents % 100, w = enLetrasEntero(e, true);
  const mon = cur === 'USD' ? (e === 1 ? 'dólar estadounidense' : 'dólares estadounidenses') : (e === 1 ? 'peso' : 'pesos');
  return w + (/(millón|millones)$/.test(w) ? ' de ' : ' ') + mon + ' con ' + String(c).padStart(2, '0') + '/100';
}
export const MEDIOS = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque físico'], ['ECHEQ', 'E-CHEQ'], ['OTRO', 'Otro']];
export async function submissionPDF(r,signatures){
  const pdf=await PDFDocument.create(), regular=await pdf.embedFont(StandardFonts.Helvetica), bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo=await pdf.embedPng(LOGO_PNG_BASE64), navy=rgb(.04,.18,.26),blue=rgb(.04,.24,.57);
  const d=r.data, amount=c=>money(c,r.currency), num=fmtNum(r.number);
  const chars=new Set(regular.getCharacterSet());
  const clean=s=>Array.from(String(s??'').replace(/\s+/g,' '),c=>chars.has(c.codePointAt(0))?c:'?').join('');
  let page,y;
  const label=(s,x,h,size=11,font=regular,color=navy)=>page.drawText(clean(s),{x,y:h,size,font,color});
  function next(){
    page=pdf.addPage([595,842]);
    page.drawImage(logo,{x:38,y:767,width:216,height:216*logo.height/logo.width});
    label('RECIBO X   Nº '+num,343,778,17,bold,blue);
    label('Montecaseros 1523 · Mendoza, Argentina · CUIT 30711931909',38,746,9);
    label('Versión '+r.version+'   ·   Página '+pdf.getPageCount(),432,746,9);
    page.drawRectangle({x:36,y:699,width:523,height:31,color:rgb(1,.94,.78)});
    label('PENDIENTE DE VALIDACIÓN POR TESORERÍA',51,710,12,bold,rgb(.49,.29,0));
    label('OK Accesorios   ·   Recibo X Nº '+num+'   ·   Pendiente de validación',38,28,9);
    y=674;
  }
  function row(value,strong=false,size=11){
    const font=strong?bold:regular;
    let s=clean(value);
    do{
      if(y<60) next();
      let n=Math.min(s.length,140);
      while(n>1 && font.widthOfTextAtSize(s.slice(0,n),size)>512)n--;
      if(n<s.length && s.lastIndexOf(' ',n)>0)n=s.lastIndexOf(' ',n);
      label(s.slice(0,n),40,y,size,font,strong?blue:navy);y-=size+6;s=s.slice(n).trimStart();
    }while(s);
  }
  next();
  row(new Date(r.created_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})+'   ·   Sucursal '+String(r.branch).replaceAll('_',' '));
  row('Recibí de: '+d.entrega.nombre,true);row('Recibió: '+d.recibe.nombre);
  row('Concepto: '+d.concepto);y-=8;
  row('MEDIOS DE PAGO',true);
  for(const l of d.lineas)row([Object.fromEntries(MEDIOS)[l.medio]||l.medio,l.detalle,l.referencia,amount(l.importe_cents)].filter(Boolean).join('  ·  '));
  row('Total recibido   '+amount(r.total_cents),true,15);row(enLetras(r.total_cents,r.currency));y-=8;
  const items=d.imputaciones?.length?d.imputaciones:d.factura?[d.factura]:[];
  if(items.length)row('FACTURA O NDP A IMPUTAR',true);
  for(const f of items)row([f.tipo==='NDP'?'NDP':'Factura',f.numero,f.fecha,f.importe_cents?amount(f.importe_cents):null].filter(Boolean).join('  ·  '));
  if(d.observaciones)row('Observaciones: '+d.observaciones);
  if(y<205)next();
  if(r.signed && signatures.length!==2)throw Error('Firmas incompletas');
  for(const [i,role] of ['ENTREGA','RECIBE'].entries()){
    const sig=signatures.find(s=>s.role===role), x=40+i*270;
    if(sig){
      const bytes=Uint8Array.from(sig.png.slice(2).match(/../g),v=>parseInt(v,16));
      const img=await pdf.embedPng(bytes), box=img.scaleToFit(215,68);
      page.drawImage(img,{x,y:y-86,...box});
    }
    page.drawLine({start:{x,y:y-91},end:{x:x+225,y:y-91},thickness:1,color:blue});
    label('QUIEN '+role,x,y-107,10,bold);
    const name=clean(sig?.signer_name||'');
    if(name)label(name,x,y-122,Math.min(10,225/regular.widthOfTextAtSize(name,1)));
  }
  if(!r.signed)label('SIN FIRMAS · NO VÁLIDO COMO CONSTANCIA',40,y-145,10,bold);
  return pdf.save();
}
