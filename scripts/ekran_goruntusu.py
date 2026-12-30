#!/usr/bin/env python3
"""Başçavuş kartının ya da yedek çiplerin gerçek terminal görüntüsünü PNG olarak çeker.

Claude Code'u sahte bir terminalde açar, bir istem yazar, ekrana gelen baytları xterm.js ile Chrome'da çizer.
Modelin yerine kart_denemesi.py içindeki yerel sahte sunucu konuşur: ağa çıkmaz, kota harcamaz. Geçici klasör
ve verilen PNG dışında bir yere yazmaz. Beklenen yazı ekrana gelmezse eski görsele
dokunmaz. Linux'ta denendi, macOS'ta denenmedi; Chrome ve @xterm/xterm paketi ister.
"""
import argparse
import base64
import fcntl
import html as html_paketi
import json
import os
import pty
import select
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kart_denemesi import sahte_model  # noqa: E402

# Aşağıdaki yazı boyunda bir hücrenin eni ve boyu ile görselin üst ve alt boşluğu.
SUTUN_PX, SATIR_PX, KENAR_PX = 9.05, 23, 16
ARAC = "mcp__bascavus__bascavus"
ORNEK = {
    "tr": {
        "istem": "Giriş hatasını düzelt",
        "metin": "Giriş hatasını düzelttim: süresi dolan oturum artık boş sayfa yerine giriş ekranına döner. "
                 "Değişiklik `auth.ts` dosyasında; testler henüz koşulmadı.",
        "soru": "Düzeltmeden sonra sırada ne var?",
        "secenekler": ["Testleri çalıştır", "Aynı düzeltmeyi mobilde yap", "Commit et"],
        "son": "Testleri çalıştırdım: 42 testin hepsi geçti.",
        "notlar": ["Bütün paket koşar, yaklaşık iki dakika sürer.", "Mobil uygulamada aynı hata var; iki dosya değişir.",
                   "Testler koşmadan atılır, sonra düzeltme gerekebilir."],
    },
    "en": {
        "istem": "Fix the login bug",
        "metin": "I fixed the login bug: an expired session now returns to the sign-in page instead of a blank one. "
                 "The change is in `auth.ts`; the tests have not been run yet.",
        "soru": "What comes after the fix?",
        "secenekler": ["Run the tests", "Apply the same fix on mobile", "Commit"],
        "son": "I ran the tests: all 42 passed.",
        "notlar": ["Runs the whole suite, about two minutes.", "Same bug there; two files change.",
                   "Commits before the tests have run, so a follow-up may be needed."],
    },
}


# Yazı göründükten sonra ekranın oturması için beklenen saniye.
OTURMA_SN = 2.0
# Her sahne: sırayla (beklenen yazı, o görününce basılacak tuşlar). Son yazı görününce kayıt biter.
ASAGI = b"\x1b[B"
# Sahnenin ekranda beklediği yazılar; hooks/labels.ts içindeki karşılıklarıyla aynı kalmalıdır.
YAZI = {
    "tr": {"cardTag": "(Önerilen)", "old": "Önceki", "fallback": "Yedek"},
    "en": {"cardTag": "(Recommended)", "old": "From the last", "fallback": "Fallback"},
}
SAHNELER = {
    "kart": [("cardTag", [])],
    "coklu": [("cardTag", [b" ", ASAGI, b" "])],
    "onceki": [("cardTag", [b"\r"]), ("old", [])],
    "yedek": [("fallback", [])],
}


def temiz_ortam(ev: str) -> dict:
    """Alt süreçlere yalnız gereken değişkenleri verir; anahtarlar ve gerçek ev klasörü geçmez."""
    gecen = {ad: os.environ[ad] for ad in ("PATH", "LANG", "LC_ALL", "TMPDIR") if ad in os.environ}
    return {**gecen, "HOME": ev, "XDG_CACHE_HOME": f"{ev}/.cache", "XDG_CONFIG_HOME": f"{ev}/.config",
            "NO_PROXY": "127.0.0.1"}


def terminal_kaydi(eklenti: str, ornek: dict, yazi: dict, sahne: str, boyut: tuple[int, int], sure: int) -> bytes:
    """Claude Code'u sahte terminalde çalıştırır ve sahnenin son yazısı çizilene kadarki baytları döndürür."""
    yedek_mi = sahne == "yedek"
    girdi = {"multi": sahne == "coklu", "options": ornek["secenekler"], "subtitles": ornek["notlar"], "question": ornek["soru"]}
    yedek = [{"label": e, "note": n} for e, n in zip(ornek["secenekler"], ornek["notlar"])]
    sunucu = sahte_model(ARAC, None if yedek_mi else girdi, ornek["metin"],
                         json.dumps(yedek, ensure_ascii=False), ornek["son"])
    threading.Thread(target=sunucu.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(prefix="bascavus-ekran-") as ev:
        proje = Path(ev, "proje")
        proje.mkdir()
        # Motor denediği eklentinin klasörüne tip dosyaları yazar; kaynak kirlenmesin diye kopyası denenir.
        kopya = Path(ev, "eklenti")
        shutil.copytree(eklenti, kopya, ignore=shutil.ignore_patterns(".git"))
        # Karşılama ve güven soruları kapalı gelir; yoksa istem onlara yazılırdı.
        Path(ev, ".claude.json").write_text(json.dumps({
            "hasCompletedOnboarding": True, "theme": "dark",
            "projects": {str(proje): {"hasTrustDialogAccepted": True, "hasCompletedProjectOnboarding": True}},
        }))
        Path(ev, "settings.json").write_text(json.dumps({
            "theme": "dark",
            "pluginConfigs": {"bascavus@inline": {"options": {"include_fallback": yedek_mi}}},
        }))
        ortam = {
            **temiz_ortam(ev), "CLAUDE_CONFIG_DIR": ev, "TERM": "xterm-256color",
            "COLORTERM": "truecolor", "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{sunucu.server_port}",
            "ANTHROPIC_AUTH_TOKEN": "sahte", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        }
        surec, uc = pty.fork()
        if surec == 0:
            os.chdir(proje)
            # Otomatik izin denetimi sahte sunucuya ulaşamaz; yalnız eklentinin kendi aracına baştan izin verilir.
            os.execvpe("claude", ["claude", "--plugin-dir", str(kopya), "--strict-mcp-config",
                                  "--permission-mode", "default", "--allowedTools", ARAC], ortam)
        fcntl.ioctl(uc, termios.TIOCSWINSZ, struct.pack("HHHH", boyut[1], boyut[0], 0, 0))
        try:
            return kaydet(uc, [("❯", [ornek["istem"].encode(), b"\r"]), *[(yazi[ad], tuslar) for ad, tuslar in SAHNELER[sahne]], ("", [])], sure)
        finally:
            os.kill(surec, signal.SIGKILL)
            os.waitpid(surec, 0)
            sunucu.shutdown()


def kaydet(uc: int, adimlar: list[tuple[str, list[bytes]]], sure: int) -> bytes:
    """Sıradaki adımın yazısı görününce tuşlarını basar; adımlar bitince kaydı döndürür."""
    kayit, sinir = b"", time.monotonic() + sure
    for beklenen, tuslar in adimlar:
        # Yazı önceki adımdan kalmış olmasın diye yalnız bu adımda gelen baytlara bakılır. Ekranın durması
        # beklenmez: kart açıkken çalışma işareti yanıp söner. Yazıdan sonraki bekleme çizimin bitmesi içindir.
        bas, gorundu = len(kayit), None
        while time.monotonic() < sinir and (gorundu is None or time.monotonic() - gorundu < OTURMA_SN):
            if select.select([uc], [], [], 0.2)[0]:
                kayit += os.read(uc, 65536)
            if gorundu is None and beklenen.encode() in kayit[bas:]:
                gorundu = time.monotonic()
        for tus in tuslar:
            os.write(uc, tus)
            time.sleep(0.4)
    return kayit


def chrome_yolu() -> str:
    """Kurulu Chrome ya da Chromium'u bulur; yoksa anlaşılır bir iletiyle durur."""
    mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    for ad in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", mac):
        if yol := shutil.which(ad):
            return yol
    sys.exit("Chrome bulunamadı: google-chrome ya da chromium kurulu olmalı.")


def ciz(kayit: bytes, xterm: Path, boyut: tuple[int, int], png: Path, ilk: str) -> str:
    """Baytları xterm.js ile çizer, `ilk` metnin satırından sonrasını PNG'ye yazar ve ekrandaki metni döndürür."""
    sayfa = f"""<!doctype html><meta charset=utf-8><link rel=stylesheet href="file://{xterm}/css/xterm.css">
<style>html,body{{margin:0;background:#1a1b26}}#t{{padding:0 22px;margin-top:KAYDIRpx;width:max-content}}.xterm-viewport{{overflow:hidden!important}}</style>
<div id=t></div><pre id=metin hidden></pre><script src="file://{xterm}/lib/xterm.js"></script><script>
const t=new Terminal({{cols:{boyut[0]},rows:{boyut[1]},fontSize:15,lineHeight:1.15,fontFamily:'"JetBrains Mono","DejaVu Sans Mono",monospace',
theme:{{background:'#1a1b26',foreground:'#d5d8e8',cursor:'#1a1b26'}},allowProposedApi:true}});t.open(document.getElementById('t'));
t.write(Uint8Array.from(atob('{base64.b64encode(kayit).decode()}'),c=>c.charCodeAt(0)),()=>{{
const b=t.buffer.active,s=[];for(let i=0;i<t.rows;i++)s.push(b.getLine(b.viewportY+i).translateToString(true));
document.getElementById('metin').textContent=s.join('\\n')}})</script>"""
    with tempfile.TemporaryDirectory(prefix="bascavus-cizim-") as kls:
        html = Path(kls, "ekran.html")
        html.write_text(sayfa.replace("KAYDIR", "0"), encoding="utf-8")
        ortak = [chrome_yolu(), "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={kls}/profil",
                 "--allow-file-access-from-files", "--hide-scrollbars", "--virtual-time-budget=4000"]
        dom = subprocess.run([*ortak, "--dump-dom", html.as_uri()], check=True, capture_output=True, text=True, timeout=40, env=temiz_ortam(kls))
        metin = html_paketi.unescape(dom.stdout.split('hidden="">')[-1].split("</pre>")[0])
        # Karşılama ekranı ve sondaki boş satırlar görsele girmez.
        dolu = [i for i, satir in enumerate(metin.split("\n")) if satir.strip()]
        bas = next((i for i in dolu if ilk in metin.split("\n")[i]), 0)
        en, boy = int(boyut[0] * SUTUN_PX + 50), (dolu[-1] - bas + 1) * SATIR_PX + 2 * KENAR_PX
        html.write_text(sayfa.replace("KAYDIR", str(KENAR_PX - bas * SATIR_PX)), encoding="utf-8")
        subprocess.run([*ortak, "--force-device-scale-factor=2", f"--window-size={en},{boy}", f"--screenshot={png}",
                        html.as_uri()], check=True, capture_output=True, timeout=40, env=temiz_ortam(kls))
    return metin


def main() -> int:
    secenek = argparse.ArgumentParser(description=__doc__)
    secenek.add_argument("eklenti", type=os.path.abspath, help="Denenecek eklenti klasörü")
    secenek.add_argument("png", type=Path, help="Yazılacak görüntü")
    secenek.add_argument("--xterm", type=Path, required=True, help="@xterm/xterm paketinin klasörü")
    secenek.add_argument("--dil", choices=ORNEK, default="tr", help="Örnek konuşmanın dili")
    secenek.add_argument("--sahne", choices=SAHNELER, default="kart", help="Çekilecek ekran")
    secenek.add_argument("--boyut", type=int, nargs=2, default=(100, 30), metavar=("SÜTUN", "SATIR"))
    secenek.add_argument("--sure", type=int, default=45, help="En fazla saniye")
    arg = secenek.parse_args()
    if not (arg.xterm / "lib/xterm.js").is_file():
        secenek.error(f"{arg.xterm} içinde lib/xterm.js yok; @xterm/xterm paketinin klasörünü verin")
    ornek = ORNEK[arg.dil]
    beklenen = YAZI[arg.dil][SAHNELER[arg.sahne][-1][0]]
    kayit = terminal_kaydi(arg.eklenti, ornek, YAZI[arg.dil], arg.sahne, tuple(arg.boyut), arg.sure)
    # Önce geçici dosyaya çizilir: eksik ekran, var olan görselin üstüne yazılmasın.
    with tempfile.TemporaryDirectory(prefix="bascavus-png-") as kls:
        gecici = Path(kls, "ekran.png")
        metin = ciz(kayit, arg.xterm.resolve(), tuple(arg.boyut), gecici, ornek["istem"])
        tamam = beklenen in metin
        if tamam:
            shutil.copyfile(gecici, arg.png)
    print(metin)
    print(f"beklenen_ekranda={tamam}")
    return 0 if tamam else 1


if __name__ == "__main__":
    sys.exit(main())
