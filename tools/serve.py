"""Static development server without HTTP caching (ES modules reload on every visit).
Usage: python3 tools/serve.py [port]   — serves the app folder on http://127.0.0.1:<port>/
SPDX-License-Identifier: MIT
"""
import http.server, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
class H(http.server.SimpleHTTPRequestHandler):
    # Fixed MIME types: on Windows Python reads them from the registry, where .js is sometimes
    # text/plain, and browsers then refuse to run ES modules.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
                      '.svg': 'image/svg+xml', '.json': 'application/json', '.html': 'text/html'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
print(f'http://127.0.0.1:{port}/')
http.server.ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
