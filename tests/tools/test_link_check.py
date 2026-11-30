"""tools/link_check.py (docs/phase6-spec.md, section 8): how one link is judged. Run from the repository root:
python3 -m unittest discover -s tests/tools -t .

A site that closes the connection without an answer (http.client.RemoteDisconnected) crashed the weekly Links run
46467546715. It must count as "blocked", like a timeout: many sites refuse automated requests, and a dead link is only
a 404, a 410 or a host name that does not resolve.
"""
import http.server
import socket
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import link_check  # noqa: E402


class DropServer:
    """Accepts each connection, reads the request and closes the socket without a reply."""
    def __init__(self):
        self.sock = socket.socket()
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen()
        self.port = self.sock.getsockname()[1]
        self.thread = threading.Thread(target=self.serve, daemon=True)
        self.thread.start()

    def serve(self):
        while True:
            try:
                conn, _ = self.sock.accept()
            except OSError:
                return
            conn.recv(4096)
            conn.close()

    def close(self):
        self.sock.close()


class Status(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.send_response(404 if self.path == "/gone" else 200)
        self.end_headers()
    do_GET = do_HEAD

    def log_message(self, *args):
        pass


class Probe(unittest.TestCase):
    def setUp(self):
        self.sleep, link_check.time.sleep = link_check.time.sleep, lambda s: None  # the retry pause of a dead link

    def tearDown(self):
        link_check.time.sleep = self.sleep

    def test_a_connection_closed_without_an_answer_is_blocked_not_a_crash(self):
        s = DropServer()
        self.addCleanup(s.close)
        status, detail = link_check.probe(f"http://127.0.0.1:{s.port}/page")
        self.assertEqual(status, "blocked", detail)

    def test_control_a_404_is_dead_and_a_200_is_ok(self):
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Status)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        port = srv.server_address[1]
        self.assertEqual(link_check.probe(f"http://127.0.0.1:{port}/gone")[0], "dead")
        self.assertEqual(link_check.probe(f"http://127.0.0.1:{port}/fine")[0], "ok")


if __name__ == "__main__":
    unittest.main()
