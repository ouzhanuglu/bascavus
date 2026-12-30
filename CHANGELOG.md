# Değişiklikler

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
