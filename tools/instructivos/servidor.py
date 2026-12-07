"""Servidor estático con soporte de Range (206), como GitHub Pages: el video se puede adelantar a un capítulo sin bajarlo entero.
Uso: python3 tools/instructivos/servidor.py <carpeta> <puerto>   (también se importa: servir(carpeta, puerto) → hilo)"""
import os, re, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Accept-Ranges', 'bytes'); self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def send_head(self):
        rng = self.headers.get('Range'); path = self.translate_path(self.path)
        if not rng or not os.path.isfile(path): return super().send_head()
        m = re.match(r'bytes=(\d*)-(\d*)', rng); size = os.path.getsize(path)
        a = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2))); z = int(m.group(2)) if m.group(1) and m.group(2) else min(size - 1, a + (1 << 20) - 1)   # rango abierto: trozos de 1 MB (no retiene conexiones)
        z = min(z, size - 1)
        if a >= size: self.send_error(416); return None
        f = open(path, 'rb'); f.seek(a)
        self.send_response(206); self.send_header('Content-Type', self.guess_type(path)); self.send_header('Content-Range', f'bytes {a}-{z}/{size}')
        self.send_header('Content-Length', str(z - a + 1)); self.end_headers()
        self._resto = z - a + 1; return f
    def copyfile(self, src, dst):
        n = getattr(self, '_resto', None)
        if n is None: return super().copyfile(src, dst)
        while n > 0:
            b = src.read(min(65536, n))
            if not b: break
            dst.write(b); n -= len(b)
H.extensions_map.update({'.mp4': 'video/mp4', '.vtt': 'text/vtt', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'})

def servir(carpeta, puerto):
    s = ThreadingHTTPServer(('127.0.0.1', puerto), lambda *a, **k: H(*a, directory=carpeta, **k))
    t = threading.Thread(target=s.serve_forever, daemon=True); t.start(); return s

if __name__ == '__main__':
    servir(sys.argv[1], int(sys.argv[2])); print('sirviendo', sys.argv[1], 'en', sys.argv[2]); threading.Event().wait()
