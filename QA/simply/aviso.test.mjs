import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {validarAviso, conciliar} from './aviso.mjs';

const raw = Buffer.from('{"type":"charge.paid", "data":{"charge_id":"test_1"}}');
const now = 1800000000000;
const secret = 'ficticio';
const digest = createHmac('sha256',secret).update('1800000000.').update(raw).digest('hex');
const header = 't=1800000000,v1=' + digest;

test('firma sobre bytes originales y ventana temporal', async () => {
  assert.equal(await validarAviso(raw,header,secret,now), 'test_1');
  await assert.rejects(validarAviso(Buffer.concat([raw,Buffer.from(' ')]),header,secret,now));
  await assert.rejects(validarAviso(raw,header,secret,now+301000));
  await assert.rejects(validarAviso(raw,header,'otro',now));
});

test('comparar con consulta independiente al centavo y detectar repetición', () => {
  const local = {id:'test_1',centavos:123456,estado:'pending'};
  const consulta = {id:'test_1',importe:'1234.56',moneda:'ARS',estado:'paid'};
  assert.equal(conciliar(local.id,local,consulta),'COINCIDE');
  for (const diff of [{importe:'1234.55'},{importe:'1234.57'},{moneda:'USD'},{estado:'pending'},{id:'otro'}])
    assert.equal(conciliar(local.id,local,{...consulta,...diff}),'REVISAR');
  assert.equal(conciliar(local.id,{...local,estado:'paid'},consulta),'DUPLICADO');
});
