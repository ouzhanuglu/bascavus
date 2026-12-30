# Değişiklikler

## 0.10.0 (2026-12-30)

- Eklentinin kendi yazıları artık Türkçe ve İngilizce. Dil, Claude'un seçenekleri yazdığı dilden yerel olarak bulunur:
  Türkçeyse Türkçe, değilse İngilizce. `language` ayarı `tr` ya da `en` ile sabitler.
- İstem ipuçları İngilizce istemlerdeki yaygın sözcükleri de tanır.

## 0.9.0 (2026-12-30)

- Yedek öneri eklendi (`include_fallback`, varsayılan kapalı): Claude kart açmadan bitirdiğinde öneriler ayrı bir
  model çağrısıyla üretilir ve istem kutusunun üstünde çip olarak çizilir. Çip metni taslak olarak yazar, göndermez.
- README İngilizce oldu, Türkçesi `README.tr.md` dosyasına taşındı. İkisine de gerçek terminalden görüntüler eklendi.
- `scripts/ekran_goruntusu.py` eklendi: kartın ve çiplerin görüntüsünü gerçek Claude Code terminalinden çeker.

## 0.8.1 (2026-12-30)

- README'ye adın askerî kökeni ve eklentinin bu rolle ilişkisi eklendi.
- Skill metnine başçavuşun duruşu eklendi: açık öneri ver, riski söyle, kararı kullanıcıya bırak.

## 0.8.0 (2026-12-29)

İlk dağıtım sürümü.

- Güvenlik: alt klasörlerdeki git depoları artık varsayılan olarak taranmaz. Tanınmayan bir deponun git ayarı
  `git status` sırasında komut çalıştırabiliyordu. Eski davranış `scan_nested` ayarıyla açılır.
- Çalışma kaydı klasörü `record_dir` ayarına taşındı. Varsayılanı boştur; göreli, mutlak ve `~` ile başlayan yol alır.
- Sürdürülen oturumda "eklenti sonradan katıldı" notu her seferinde yeniden eklenmez.
- Yalnız geliştiricinin makinesinde bulunan Telegram komutu skill metninden çıkarıldı.
- Lisans, simge, pazar yeri kaydı ve kurulum adımları eklendi.

## 0.7.0

- Öneriler uygulamanın kendi soru kartında açılır; çip satırı yalnız kart açılamazsa çizilir.
