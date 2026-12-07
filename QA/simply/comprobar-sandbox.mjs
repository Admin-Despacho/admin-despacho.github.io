// Prueba de contrato aislada. Solo admite claves test y datos ficticios.
import {pathToFileURL} from 'node:url';

const base = 'https://api.gosimply.xyz/api/v1/merchant/';

export async function probarSandbox(key, accion, id, fetcher = fetch) {
  if (!/^sk_test_[A-Za-z0-9_-]+$/.test(key || '')) throw Error('Configurá SIMPLY_TEST_SECRET_KEY con una clave test.');
  if (!['ping', 'crear', 'estado', 'simular'].includes(accion)) throw Error('Usá ping, crear, estado o simular.');
  const necesitaId = accion === 'estado' || accion === 'simular';
  if (necesitaId && !/^[A-Za-z0-9_-]{1,128}$/.test(id || '')) throw Error('Indicá el identificador del cobro de prueba.');
  let path = 'ping', body;
  if (accion === 'crear') {
    path = 'charges';
    body = {amount:'1234.56', country:'AR', settlement_currency:'ARS', description:'OK Despacho - prueba ficticia $1.234,56'};
  }
  if (necesitaId) path = 'charges/' + id;
  if (accion === 'simular') {
    path += '/simulate_payment';
    body = {payer:{name:'Cliente Prueba', document:'30111222'}};
  }
  const response = await fetcher(base + path, {
    method: body ? 'POST' : 'GET', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer ' + key, ...(body && {'Content-Type':'application/json'})},
    ...(body && {body:JSON.stringify(body)})
  });
  if (!response.ok) throw Error('Simply respondió HTTP ' + response.status + '. Verificá la operación en sandbox antes de repetirla.');
  if (accion === 'ping') return {conexion:'OK'};
  const data = await response.json();
  return {id:data.id ?? data.charge_id ?? id, estado:data.status, importe:data.amount, moneda:data.settlement_currency, checkout_disponible:typeof data.checkout_url==='string'};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(await probarSandbox(process.env.SIMPLY_TEST_SECRET_KEY, process.argv[2] || 'ping', process.argv[3])); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
