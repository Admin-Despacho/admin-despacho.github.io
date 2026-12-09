// Servidor de prueba. El registro local ya debe estar vinculado al cobro creado.
export async function validarAviso(raw, signature, secret, now = Date.now()) {
  const match = /^t=(\d{10}),\s*v1=([a-f0-9]{64})$/i.exec(signature || '');
  if (!secret || !match || Math.abs(now / 1000 - Number(match[1])) > 300)
    throw Error('Firma ausente o vencida');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    {name:'HMAC', hash:'SHA-256'}, false, ['verify']);
  const prefix = encoder.encode(match[1] + '.');
  const message = new Uint8Array(prefix.length + raw.length);
  message.set(prefix);
  message.set(raw, prefix.length);
  const digest = Uint8Array.from(match[2].match(/../g), pair => parseInt(pair, 16));
  if (!await crypto.subtle.verify('HMAC', key, digest, message)) throw Error('Firma inválida');
  const event = JSON.parse(new TextDecoder().decode(raw));
  if (event.type !== 'charge.paid') return null;
  const id = event.data?.charge_id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw Error('ID inválido');
  return id;
}

export function conciliar(id, local, consulta) {
  if (!id || local?.id !== id || consulta?.id !== id || consulta.estado !== 'paid' ||
      consulta.moneda !== 'ARS' || !Number.isSafeInteger(local.centavos) || local.centavos <= 0)
    return 'REVISAR';
  const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(consulta.importe));
  if (!parts || BigInt(parts[1]) * 100n + BigInt((parts[2] || '').padEnd(2,'0')) !== BigInt(local.centavos))
    return 'REVISAR';
  if (local.estado === 'paid') return 'DUPLICADO';
  return local.estado === 'pending' ? 'COINCIDE' : 'REVISAR';
}
