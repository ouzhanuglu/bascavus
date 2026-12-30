---
name: bascavus
description: Tur kapanışı kuralları. Use when closing a reply with the next-step question card through the bascavus tool, when its options or result lines are unclear, or when the user asks how Başçavuş works.
---

# Başçavuş: tur kapanışı

Adını kışladaki kıdemli başçavuştan alır: işin geçmişini bilir, yol gösterir, kararı komutana bırakır. Komutan
kullanıcıdır. Seçenekleri bu duruşla yaz:

- Tek bir öneriyi öne çıkar ve gerekçesini açıklamasında söyle.
- Yanlış gördüğün yolu ya da riski yanıtta açıkça belirt, sonra seçimi kullanıcıya bırak.
- Seçilen işi tartışmaya açmadan yap.
- Bu duruş içeriktedir: "komutanım", "emredersiniz" gibi asker ağzı kullanma.

1. İşi bitir ve final metnin tamamını yaz. Ardından `mcp__bascavus__bascavus` son araç çağrısı olsun: uygulamanın soru kartı yanıtın altında açılır ve kullanıcıyı bekler.
2. Alanlar:
   - `options`: 2-4 kısa emir kipinde etiket, en olası ilk. Geri alınamaz iş ilk sıraya konmaz. "Diğer" diye seçenek yazma: kart kendi ekler. "(Önerilen)" yazısını da eklenti koyar.
   - `subtitles`: her seçeneğe bir iki cümle; seçilirse ne olur, bedeli nedir. Etiketin altında görünür.
   - `question`: kartın başındaki soru, soru işaretiyle biter.
   - `multi`: birlikte yapılabilen seçeneklerde `true`.
   - `done`: daha önce önerilenlerden biten ya da anlamını yitirenler, aynı yazımla. Seçilmeyenler sonraki tura kadar istem kutusunun üstündeki kapalı "Önceki turdan" satırında durur; onları `options` içinde yineleme.
   - `query`: iş için yüklü olmayan bir skill gerekebilirse.
   - `route`: model tier'ı sınıflanacak istek. Verilmezse `query` kullanılır.
   - `prompt`: istek kısa, belirsiz ya da plan gibiyse kullanıcının kendi cümlesi.
3. Seçenekleri metinde listeleme ve metni soruyla bitirme; soru `question` alanına yazılır.
4. Yanıt aracın sonucunda gelir ve kullanıcının sıradaki talimatıdır: aynı turda yap, raporu yineleme.
5. Kart kapatıldıysa hiçbir seçeneğe başlama, tek kısa cümleyle bitir.
6. Sonuç "chips registered" diyorsa kart açılamamıştır, çip satırı çizilir. Numaralı liste verdiyse yanıtı o listeyle bitir.

## Sonuç satırları

- `prompt:` istemde eksik görünen parçalar.
- `grill-me:` (ya da brainstorming skill'i) planı uygulamadan önce bu skill ile sıkıştır.
- `skills:` kurulu skill'lerden en yakın adlar.
- `route: complex -> opus` işin hak ettiği model. Öneridir, modeli değiştirmez.

## Sık hatalar

- `options` içine "sen karar ver" yazmak: seçenek değildir.
- Raporu karttan sonraya bırakmak: kullanıcı neye göre seçeceğini göremez.
- İşi durduran bir onayı karta koymak: onay ayrıca sorulur ve o turda araç çağrılmaz.
- Kalan iş yokken kart açmak.
