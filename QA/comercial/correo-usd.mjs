import {renderDecisionMail as mail} from '../../supabase/functions/_shared/commercial-decision-template.js';
import assert from 'node:assert/strict';
for (let kind of ['APROBADA','RECHAZADA','DEVUELTA_CON_MODIFICACIONES','APROBADA_CON_MODIFICACIONES','REVISION_APROBADA']) {
 const p={version:2,event:{kind,reason:'Prueba',terms_before:{amount:169500},terms_after:{amount:339000}},request:{kind:'FINANCIACION',original_terms:{amount:169500},usd_ars:1695}};
 for (let k of ['html','text']) {
 let v=mail(p)[k];assert(v.includes('USD 100,00')&&v.includes('$ 169.500,00')&&v.includes('1 USD = $ 1.695,00'),kind+k);
 if(kind.includes('MODIFICACIONES'))assert(v.includes('USD 200,00'));
 for(let request of [{...p.request,kind:'ECHEQ'},{...p.request,usd_ars:null}]) assert(!mail({...p,request})[k].includes('USD'));
 }
 console.log(kind,'OK');
}