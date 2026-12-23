// SOLO PARA GRABAR INSTRUCTIVOS (no viaja con la app). La demo no trae los «cambios de cuota» (reducción por factura, vencimiento y
// mercadería pendiente de entrega): esta emulación reproduce en el navegador las reglas de com_cuota_ajustar / com_cuota_ajustes_lista
// (migraciones 20261218000300, 20261218000400, 20261222150608 y 20261222151513) para que la pantalla REAL muestre los mismos estados.
// Datos ficticios; se guardan en la demo (localStorage) como el resto.
(() => {
  const A = window.OKD_ONLINE && window.OKD_ONLINE.api; if (!A || A.__ajustesDemo) return; A.__ajustesDemo = true;
  const err = m => Object.assign(new Error(m), { code: 'ERROR' });
  const H48 = 48 * 3600 * 1000, ahora = () => new Date().toISOString();
  const nombre = id => { const u = (A.db.users || []).find(x => x.id === id); return u ? u.full_name || u.name || u.email : null; };
  const base = () => { const c = A._cq(); c.cuotaAjustes = c.cuotaAjustes || []; return c; };
  A.comCuotaAjustes = async function () {
    const me = await A._comMe(), c = base(), adm = A._comAdmin(me), lim = Date.now() - 30 * 86400000;
    return c.cuotaAjustes.filter(a => { const i = c.cuotas.find(x => x.id === a.cuota); return i && (adm || ((a.autor === me.id || a.proxima_consulta) && A._cqAct(i, me))) &&
        (a.estado === 'PENDIENTE' || (a.proxima_consulta && i.status === 'PENDIENTE') || (a.resuelto && Date.parse(a.resuelto) > lim)); })
      .map(a => { const i = c.cuotas.find(x => x.id === a.cuota), r = c.requests.find(x => x.id === i.request_id);
        return Object.assign({}, a, { activa: !!a.proxima_consulta && i.status === 'PENDIENTE', pedido: r.order_ref, cliente: (r.client_snapshot || {}).razon_social, numero: r.number, n: i.n, total: i.of_n, vence: i.due, nombre: nombre(a.autor), decisor: a.admin_id ? nombre(a.admin_id) : null }); })
      .sort((x, y) => (y.fecha > x.fecha ? 1 : -1));
  };
  A.comCuotaAjustar = async function (p) {
    const me = await A._comMe(), c = base(), adm = A._comAdmin(me); let acc = p.p_accion;
    const espera = ['SOLICITAR_ENTREGA', 'APROBAR_ENTREGA', 'RECHAZAR_ENTREGA'].includes(acc); if (espera) acc = acc.replace('_ENTREGA', '');
    let cid, a = null;
    if (acc === 'SOLICITAR') cid = p.p_id; else if (['APROBAR', 'RECHAZAR', 'REANUDAR'].includes(acc) && adm) { a = c.cuotaAjustes.find(x => x.id === p.p_id); cid = a && a.cuota; } else throw err('FORBIDDEN');
    const i = c.cuotas.find(x => x.id === cid); if (!i || !A._cqAct(i, me)) throw err('FORBIDDEN');
    if (i.status !== 'PENDIENTE') throw err('La cuota ya no está pendiente.');
    if (acc === 'SOLICITAR') {
      if (i.version !== p.p_version) throw err('Actualizá la cuota antes de solicitar.');
      if (c.cuotaAjustes.some(x => x.cuota === cid && x.proxima_consulta)) throw err('La cuota está en espera de facturación.');
      let fac = p.p_factura, imp = p.p_importe, ven = p.p_vencimiento || null;
      if (espera) { fac = 'Pendiente de entrega'; imp = i.amount; ven = null; }
      else {
        if (!fac || !/[1-9]/.test(fac)) throw err('Ingresá el número de factura.');
        if (ven === i.due) ven = null; if (imp == null && ven) imp = i.amount;
        if (imp == null || imp <= i.paid || imp > i.amount || (imp === i.amount && !ven)) throw err('El nuevo importe debe superar lo abonado y ser menor al importe vigente.');
      }
      if (c.cuotaAjustes.some(x => x.cuota === cid && x.estado === 'PENDIENTE')) throw err('Ya hay una solicitud pendiente.');
      a = { id: 'aj-' + Math.random().toString(36).slice(2, 9), cuota: cid, autor: me.id, fecha: ahora(), factura: String(fac).trim(), anterior: i.amount, abonado: i.paid, nuevo: imp,
        vence_anterior: i.due, vence_nuevo: ven, espera_entrega: espera, estado: 'PENDIENTE', admin_id: null, resuelto: null, motivo: null, proxima_consulta: null, revision_entrega: null };
      c.cuotaAjustes.push(a);
      if (adm) { Object.assign(a, { estado: 'APROBADO', admin_id: me.id, resuelto: ahora(), motivo: 'Cambio directo de Administración' }); Object.assign(i, { amount: a.nuevo, due: a.vence_nuevo || i.due, version: i.version + 1 }); }
    } else if (acc === 'REANUDAR') {
      if (!a || !a.proxima_consulta) throw err('La espera terminó.');
      Object.assign(a, { proxima_consulta: null, revision_entrega: 'Reanudada por Administración' }); A._cqEv(i, 'ENTREGA_REANUDADA', me.id, {}); A._save(); return { estado: 'REANUDADA' };
    } else {
      if (!a || a.estado !== 'PENDIENTE') throw err('La solicitud ya fue resuelta.');
      if (!!a.espera_entrega !== espera) throw err('Actualizá la app para revisar esta solicitud.');
      if (acc === 'RECHAZAR' && !String(p.p_motivo || '').trim()) throw err('Indicá el motivo del rechazo.');
      Object.assign(a, { estado: acc === 'APROBAR' ? 'APROBADO' : 'RECHAZADO', admin_id: me.id, resuelto: ahora(), motivo: String(p.p_motivo || '').trim().slice(0, 500) || null });
      if (acc === 'APROBAR') Object.assign(i, { amount: a.nuevo, due: a.vence_nuevo || i.due, version: i.version + 1 });
    }
    if (espera && a.estado === 'APROBADO') Object.assign(a, { proxima_consulta: new Date(Date.now() + H48).toISOString(), revision_entrega: 'En espera de facturación' });
    A._cqEv(i, 'AJUSTE_' + a.estado, me.id, { importe: a.nuevo, motivo: a.motivo }); A._save();
    return { id: a.id, estado: a.estado };
  };
})();
