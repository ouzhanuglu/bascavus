#!/usr/bin/env python3
"""Başçavuş kartını masaüstü uygulaması yerine geçerek uçtan uca dener.

Claude Code'u uygulamanın kullandığı stream-json kipinde açar, modele aracı bir kez çağırtır,
gelen AskUserQuestion isteğini basar ve ilk seçenekle yanıtlar (ya da --kapat ile kapatır).
Modelin yerine yerel bir sahte sunucu konuşur: ağa çıkmaz, kota harcamaz, oturum kaydı bırakmaz.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

GIRDI = {
    "options": ["Testleri çalıştır", "Commit et", "Özeti yaz"],
    "subtitles": ["Bütün testler koşar.", "", "Kısa özet."],
    "question": "Sırada ne var?",
}

# Eklentinin yedek öneri isteğini öbür model çağrılarından ayıran cümle (hooks/fallback.ts).
YEDEK_SORUSU = "The turn ended without offering the user next steps"


def olaylar(bloklar: list, durma: str):
    """Tek model yanıtını Messages API'nin akış olaylarına çevirir."""
    yield {"type": "message_start", "message": {
        "id": "msg_sahte", "type": "message", "role": "assistant", "model": "sahte", "content": [],
        "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}}
    for sira, blok in enumerate(bloklar):
        if blok["type"] == "text":
            bas, fark = {"type": "text", "text": ""}, {"type": "text_delta", "text": blok["text"]}
        else:
            bas = {**blok, "input": {}}
            fark = {"type": "input_json_delta", "partial_json": json.dumps(blok["input"], ensure_ascii=False)}
        yield {"type": "content_block_start", "index": sira, "content_block": bas}
        yield {"type": "content_block_delta", "index": sira, "delta": fark}
        yield {"type": "content_block_stop", "index": sira}
    yield {"type": "message_delta", "delta": {"stop_reason": durma, "stop_sequence": None}, "usage": {"output_tokens": 1}}
    yield {"type": "message_stop"}


def sahte_model(arac: str, girdi: dict | None, metin: str = "RAPOR BİTTİ", yedek: str = "[]",
                son: str = "TUR KAPANDI") -> ThreadingHTTPServer:
    """Araç elindeyse onu bir kez çağıran, sonucu görünce turu bitiren yerel sunucu.

    `girdi` None ise aracı hiç çağırmaz, turu `metin` ile bitirir. Kart yanıtlandıktan sonra `son` yazar.
    Eklentinin yedek öneri sorusuna `yedek` döner.
    """

    class Istek(BaseHTTPRequestHandler):
        def log_message(self, *_):
            """Sunucu günlüğü çıktıyı kirletmesin."""

        def do_POST(self):
            govde = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
            adlar = [bir.get("name") for bir in govde.get("tools", [])]
            iletiler = govde.get("messages", [])
            sonuc_var = "tool_result" in json.dumps(iletiler)
            if YEDEK_SORUSU in json.dumps(iletiler[-1:]):
                akis = olaylar([{"type": "text", "text": yedek}], "end_turn")
            elif girdi is None:
                akis = olaylar([{"type": "text", "text": metin}], "end_turn")
            elif arac in adlar and not sonuc_var:
                cagri = {"type": "tool_use", "id": "toolu_sahte", "name": arac, "input": girdi}
                akis = olaylar([{"type": "text", "text": metin}, cagri], "tool_use")
            else:
                akis = olaylar([{"type": "text", "text": son}], "end_turn")
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            for olay in akis:
                self.wfile.write(f"event: {olay['type']}\ndata: {json.dumps(olay)}\n\n".encode())

    return ThreadingHTTPServer(("127.0.0.1", 0), Istek)


def yanit(istek: dict, kapat: bool, durdur: bool) -> dict:
    """Uygulamanın kart yanıtını üretir: ilk seçenek ya da kapatma."""
    girdi = istek["input"]
    if kapat or durdur:
        # Uygulama kartı kapatırken turu da durdurabilir; ikisi ayrı denenir.
        return {"behavior": "deny", "message": "The user dismissed the question.", "interrupt": durdur}
    secim = {
        soru["question"]: ", ".join(s["label"] for s in soru["options"][: 2 if soru["multiSelect"] else 1])
        for soru in girdi["questions"]
    }
    return {"behavior": "allow", "updatedInput": {**girdi, "answers": secim}}


def main() -> int:
    secenek = argparse.ArgumentParser(description=__doc__)
    secenek.add_argument("eklenti", type=os.path.abspath, help="Denenecek eklenti klasörü")
    secenek.add_argument("--arac", default="mcp__bascavus__bascavus")
    secenek.add_argument("--kapat", action="store_true", help="Kartı yanıtlamak yerine kapat")
    secenek.add_argument("--durdur", action="store_true", help="Kartı kapat ve turu durdur")
    secenek.add_argument("--coklu", action="store_true", help="Çoklu seçim iste")
    secenek.add_argument("--sure", type=int, default=75, help="En fazla saniye")
    arg = secenek.parse_args()

    komut = [
        "claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
        "--permission-prompt-tool", "stdio", "--model", "claude-haiku-4-5", "--no-session-persistence",
        "--strict-mcp-config", "--plugin-dir", arg.eklenti,
    ]
    sunucu = sahte_model(arg.arac, {**GIRDI, "multi": arg.coklu})
    threading.Thread(target=sunucu.serve_forever, daemon=True).start()
    # Üst oturumun kimliği ve ayarları taşınmaz: süreç yalnız sahte sunucuyla, boş bir ev klasöründe konuşur.
    ortam = {ad: deger for ad, deger in os.environ.items() if not ad.startswith(("ANTHROPIC", "CLAUDE"))}
    gecici = tempfile.TemporaryDirectory(prefix="kart-denemesi-")
    ortam = {
        **ortam,
        "CLAUDE_CODE_ENTRYPOINT": "claude-desktop",
        # Önbellek ve MCP günlükleri de geçici klasörde kalsın.
        "HOME": gecici.name,
        "XDG_CACHE_HOME": os.path.join(gecici.name, ".cache"),
        "CLAUDE_CONFIG_DIR": gecici.name,
        "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{sunucu.server_port}",
        "ANTHROPIC_API_KEY": "sahte",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
    }
    surec = subprocess.Popen(komut, cwd=gecici.name, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=ortam)
    bekci = threading.Timer(arg.sure, surec.kill)
    bekci.start()

    def yolla(ileti: dict) -> None:
        surec.stdin.write(json.dumps(ileti, ensure_ascii=False) + "\n")
        surec.stdin.flush()

    yolla({"type": "control_request", "request_id": "basla", "request": {"subtype": "initialize"}})
    yolla({"type": "user", "message": {"role": "user", "content": "başla"}})

    kart_geldi = aciklama_var = bitti = False
    for satir in surec.stdout:
        try:
            ileti = json.loads(satir)
        except json.JSONDecodeError:
            continue
        tur = ileti.get("type")
        if tur == "control_request" and ileti["request"].get("subtype") == "can_use_tool":
            istek = ileti["request"]
            soru_mu = istek["tool_name"] == "AskUserQuestion"
            kart_geldi = kart_geldi or soru_mu
            if soru_mu:
                gelen = [s.get("description") for s in istek["input"]["questions"][0]["options"]]
                aciklama_var = gelen == GIRDI["subtitles"]
            print("KART" if soru_mu else "İZİN", json.dumps(istek, ensure_ascii=False))
            cevap = yanit(istek, arg.kapat, arg.durdur) if soru_mu else {"behavior": "allow", "updatedInput": istek["input"]}
            yolla({"type": "control_response", "response": {
                "subtype": "success", "request_id": ileti["request_id"], "response": cevap}})
        elif tur in ("assistant", "user") and isinstance(ileti["message"]["content"], list):
            for blok in ileti["message"]["content"]:
                if blok["type"] in ("text", "tool_use", "tool_result"):
                    print(tur.upper(), json.dumps(blok, ensure_ascii=False)[:1500])
        elif tur == "result":
            bitti = True
            print("SONUÇ", ileti.get("subtype"), ileti.get("result"))
            break
    bekci.cancel()
    surec.stdin.close()
    surec.terminate()
    surec.wait()
    sunucu.shutdown()
    gecici.cleanup()
    print(f"kart_geldi={kart_geldi} aciklama_var={aciklama_var} tur_bitti={bitti}")
    return 0 if kart_geldi and aciklama_var and bitti else 1


if __name__ == "__main__":
    sys.exit(main())
