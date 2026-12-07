// Vista de ensayo. No llama al proveedor ni actualiza la cobranza de una parada.
import {cotizarSimply} from '../../QA/simply/cotizacion.mjs';

export function cobroDemo(mode, me, readOnly, route, stop) {
  if (mode !== 'demo' || readOnly || me?.role !== 'TRANSPORTISTA' ||
      route.responsable_id !== me.id || route.carrier_report_group !== 'CRISTIAN_TORRES' ||
      route.operational_status !== 'EN_CURSO' || stop.outcome !== 'PENDIENTE' ||
      stop.stop_type !== 'PEDIDO') return null;
  return cotizarSimply(stop, route.sheet_snapshot?.pdf_model);
}

const pesos = cents => (cents / 100).toLocaleString('es-AR', { style:'currency', currency:'ARS' });

export function mostrarCobroDemo(box, me, route, stop, quote) {
  if (!quote || quote.estado === 'SIN_IMPORTE_SIMPLY') return;
  const panel = document.createElement('div');
  box.querySelector('.drv-acts')?.before(panel);
  if (quote.estado !== 'DISPONIBLE') {
    panel.textContent = 'Prueba Simply · Revisar importe';
    return;
  }
  const key = JSON.stringify(['simply-demo', me.id, route.id, route.version, stop.id, quote.mercaderia_centavos, quote.envio_centavos]);
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn soft';
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  panel.append(button, status);
  function render(state) {
    button.hidden = state === 'acreditado';
    button.textContent = state === 'pendiente' ? 'Simular acreditación' : 'Probar cobro Simply · ' + pesos(quote.total_centavos);
    status.textContent = state === 'acreditado' ? 'Pago simulado acreditado · ' + pesos(quote.total_centavos) :
      state === 'pendiente' ? 'Cobro de prueba pendiente · Mercadería ' + pesos(quote.mercaderia_centavos) + ' · Envío ' + pesos(quote.envio_centavos) : '';
  }
  render(sessionStorage.getItem(key));
  button.onclick = () => {
    const previous = sessionStorage.getItem(key);
    if (previous === 'acreditado') return;
    const next = previous === 'pendiente' ? 'acreditado' : 'pendiente';
    sessionStorage.setItem(key, next);
    render(next);
  };
}
