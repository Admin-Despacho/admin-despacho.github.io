import test from 'node:test';
import assert from 'node:assert/strict';
import {probarSandbox} from './comprobar-sandbox.mjs';
const testKey='sk_test_ficticia';
test('una clave live nunca genera solicitudes',async()=>{
  let calls=0;
  await assert.rejects(probarSandbox('sk_live_ficticia','crear',null,()=>{calls++;}),/clave test/);
  assert.equal(calls,0);
});
test('el identificador no puede modificar el destino',async()=>{
  await assert.rejects(probarSandbox(testKey,'estado','../otro'),/identificador/);
});
test('crear mantiene los centavos y solo devuelve los campos de control',async()=>{
  const result=await probarSandbox(testKey,'crear',null,async(url,req)=>{
    assert.equal(url,'https://api.gosimply.xyz/api/v1/merchant/charges');
    assert.equal(JSON.parse(req.body).amount,'1234.56');
    assert.equal(req.redirect,'error');
    return Response.json({id:'prueba1',status:'pending',amount:'1234.56',settlement_currency:'ARS',checkout_url:'https://example.invalid'});
  });
  assert.deepEqual(result,{id:'prueba1',estado:'pending',importe:'1234.56',moneda:'ARS',checkout_disponible:true});
});
test('un error de servicio no reintenta un cobro',async()=>{
  let calls=0;
  await assert.rejects(probarSandbox(testKey,'crear',null,async()=>{calls++;return new Response('',{status:503})}),/503/);
  assert.equal(calls,1);
});
