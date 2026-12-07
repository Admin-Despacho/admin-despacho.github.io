"""Grabador de instructivos: recorre la app de DEMOSTRACIÓN (diseño real, datos ficticios), señala el campo o botón de cada paso y guarda
un cuadro por paso + el guion (título, texto en pantalla y texto para la voz). tools/instructivos/armar.py genera la voz (Piper · Daniela),
los subtítulos sincronizados y el video final."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tests', 'e2e'))
W, H = 1280, 800          # tamaño del cuadro final (como la maqueta aprobada)
VW, VH = 1440, 900        # se graba más ancho (entra la tabla) y se reduce
OCULTAR = '#demoBanner{display:none!important} .toast,#comToast .toast{transition:none!important}'
JS_HL = '''([el, ring]) => {
  document.querySelectorAll('[data-okd-hl]').forEach(x => x.remove());
  if (!el) return null;
  const r = el.getBoundingClientRect(), pad = 6;
  const box = document.createElement('div'); box.dataset.okdHl = '1';
  Object.assign(box.style, { position: 'fixed', left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px',
    border: '4px solid #05ccda', borderRadius: '12px', boxShadow: '0 0 0 9999px rgba(7,24,32,' + (ring ? .32 : 0) + '), 0 0 0 7px rgba(5,204,218,.35)', zIndex: 2147483646, pointerEvents: 'none' });
  const arrow = document.createElement('div'); arrow.dataset.okdHl = '1';
  const ax = Math.min(window.innerWidth - 60, r.right - 14), ay = Math.min(window.innerHeight - 66, r.bottom - 10);
  arrow.innerHTML = '<svg width="46" height="56" viewBox="0 0 46 56"><path d="M4 2 L4 44 L15 34 L23 53 L31 49 L23 31 L38 31 Z" fill="#ffffff" stroke="#071820" stroke-width="3" stroke-linejoin="round"/></svg>';
  Object.assign(arrow.style, { position: 'fixed', left: ax + 'px', top: ay + 'px', zIndex: 2147483647, pointerEvents: 'none', filter: 'drop-shadow(0 3px 4px rgba(0,0,0,.35))' });
  document.body.append(box, arrow);
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}'''
class Grabador:
    def __init__(self, pg, iid, titulo, out):
        self.pg, self.iid, self.titulo, self.out = pg, iid, titulo, os.path.join(out, iid)
        os.makedirs(self.out, exist_ok=True)
        for f in os.listdir(self.out):
            if f.endswith('.png'): os.remove(os.path.join(self.out, f))
        self.pasos, self.caps = [], []
    def capitulo(self, cid, titulo):
        self.caps.append({'id': cid, 'title': titulo}); self.cap = cid
    async def ocultar(self): await self.pg.add_style_tag(content=OCULTAR)
    async def señalar(self, sel, oscurecer=True, centrar=True):
        if sel is None: await self.pg.evaluate(JS_HL, [None, False]); return None
        loc = self.pg.locator(sel).first if isinstance(sel, str) else sel
        await loc.wait_for(state='visible', timeout=15000)
        if centrar: await loc.evaluate('e => e.scrollIntoView({block:"center", inline:"nearest"})'); await self.pg.wait_for_timeout(250)
        h = await loc.element_handle()
        return await self.pg.evaluate(JS_HL, [h, oscurecer])
    async def paso(self, titulo, texto, voz=None, sel=None, oscurecer=True, centrar=True, espera=350, pausa=1.1):
        """Un paso = un cuadro: la acción ya hecha (o por hacer) con el control señalado. pausa: segundos extra para encontrarlo."""
        await self.pg.wait_for_timeout(espera)
        caja = await self.señalar(sel, oscurecer, centrar) if sel else None
        if not sel: await self.señalar(None)
        n = len(self.pasos) + 1; f = os.path.join(self.out, f'{n:02d}.png')
        await self.pg.screenshot(path=f)
        await self.señalar(None)
        from PIL import Image
        Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS).save(f)
        self.pasos.append({'n': n, 'chapter': self.cap, 'title': titulo, 'text': texto, 'voice': voz or texto, 'frame': os.path.basename(f), 'box': caja, 'pause': pausa})
        print(f'  [{self.iid}] {n:02d} · {titulo}', flush=True)
    def paso_imagen(self, titulo, texto, png, voz=None, pausa=1.4):
        n = len(self.pasos) + 1; f = os.path.join(self.out, f'{n:02d}.png')
        os.replace(png, f) if os.path.dirname(png) == self.out else __import__('shutil').copy(png, f)
        self.pasos.append({'n': n, 'chapter': self.cap, 'title': titulo, 'text': texto, 'voice': voz or texto, 'frame': os.path.basename(f), 'box': None, 'pause': pausa})
        print(f'  [{self.iid}] {n:02d} · {titulo} (imagen)', flush=True)
    def guardar(self, roles, pantalla, ubicacion):
        json.dump({'id': self.iid, 'title': self.titulo, 'roles': roles, 'screen': pantalla, 'button': ubicacion, 'chapters': self.caps, 'steps': self.pasos},
                  open(os.path.join(self.out, 'guion.json'), 'w'), ensure_ascii=False, indent=1)
