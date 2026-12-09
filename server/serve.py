"""Start the game on loopback with no-cache headers. No dependencies beyond Python 3."""
import argparse, functools, http.server, mimetypes, threading, urllib.parse, webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
p = argparse.ArgumentParser()
p.add_argument('--host', default='127.0.0.1')
p.add_argument('--port', type=int, default=0)
p.add_argument('--no-browser', action='store_true')
a = p.parse_args()
mimetypes.add_type('text/javascript', '.mjs')
mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('audio/mpeg', '.mp3')


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = urllib.parse.urlsplit(path).path
        if clean in ('', '/', '/index.html'):
            return str(ROOT / 'html' / 'index.html')
        return super().translate_path(path)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()


class DualQueueServer(http.server.ThreadingHTTPServer):
    request_queue_size = 128


handler = functools.partial(NoCacheHandler, directory=str(ROOT))
with DualQueueServer((a.host, a.port), handler) as server:
    display_host = '127.0.0.1' if a.host == '0.0.0.0' else a.host
    url = 'http://%s:%s/' % (display_host, server.server_port)
    print('Shop-and-Route: ' + url + '  |  Close this window to stop.', flush=True)
    if not a.no_browser:
        threading.Timer(.25, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
