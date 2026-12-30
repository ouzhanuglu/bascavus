# Başçavuş

Claude Code için tur kapanışı eklentisi. Claude yanıtını bitirince sıradaki adımları uygulamanın kendi soru
kartında, açıklamalarıyla sorar. Seçiminiz aynı turda sıradaki talimat olur. Arayüz metinleri Türkçedir;
seçenekler sizin yazdığınız dilde gelir.

- Kart 2-4 seçenek taşır. İlki "(Önerilen)" olarak işaretlenir, gerektiğinde birden çok seçenek seçilebilir.
- Seçmedikleriniz istem kutusunun üstündeki kapalı "Önceki turdan" satırında bir tur daha bekler.
- Kart açılamazsa istem kutusunun üstünde çipler çizilir. Hiçbir yüzey yoksa (`claude -p`) numaralı liste verilir.
- İstenirse kurulu skill, model ve istem iyileştirme önerisi ekler.

## Adı nereden geliyor

Kışla kültüründe başçavuşun bir resmî görevi, bir de herkesin bildiği gayriresmî rolü vardır. Subaylar birkaç yılda
bir yer değiştirir, başçavuş kalır. Bölüğün geçmişini, kimin hangi işten anladığını ve işin püf noktasını o bilir.
Yeni gelen teğmene yol gösterir, gerekirse "O iş öyle olmaz komutanım, şöyle yapılır" der. Kararı ise komutan verir.

Eklenti de bu rolü üstlenir. Komutan sizsiniz:

| Başçavuş | Eklenti |
| --- | --- |
| İş bitince tekmil verir, sıradaki emri bekler. | Yanıt bittikten sonra kartı açar ve seçiminizi bekler. |
| Görüşünü açıkça söyler, kararı komutana bırakır. | Bir seçeneği "(Önerilen)" diye işaretler, siz seçmeden hiçbirine başlamaz. |
| Yarım kalan işi unutmaz. | Seçmediklerinizi "Önceki turdan" satırında tutar, sonradan katıldığı oturumda yarım işi modele bildirir. |
| Hangi işi kimin yapacağını bilir. | İşe uygun skill'i ve modeli önerir. |
| Eksik emri sorar. | Kısa ya da belirsiz istemde neyin eksik olduğunu söyler. |

## Kurulum

Claude Code 2.1.358 ile Linux'ta denendi. Terminal oturumunun isteminde:

```
/plugin install bascavus --marketplace ouzhanuglu/bascavus
```

Kabuktan:

```bash
claude plugin install bascavus --marketplace ouzhanuglu/bascavus
```

Masaüstü uygulamasında istem kutusunun yanındaki + düğmesinden Plugins, Add marketplace (`ouzhanuglu/bascavus`),
ardından Add plugin.

Zip ile aldıysanız önce açın, sonra klasörün yolunu verin. Bu durumda klasörü silmeyin ya da taşımayın: klasörden
kurulan eklenti oradan okunur.

```bash
claude plugin install bascavus --marketplace /tam/yol/bascavus
```

Kaldırmak için: `claude plugin uninstall bascavus@bascavus`

## Ayarlar

| Ayar | Varsayılan | Ne yapar |
| --- | --- | --- |
| `include_skills` | açık | Kurulu skill'lerden işe en yakın olanları önerir. |
| `include_route` | açık | İşin hak ettiği modeli önerir; modeli değiştirmez. |
| `include_prompt` | açık | Kısa ya da belirsiz istemde eksik parçaları tek satırda söyler. |
| `max_skill_rows` | 3 | En fazla kaç skill önerileceği. |
| `record_dir` | boş | Çalışma notlarınızın klasörü. Göreli yol, mutlak yol ya da `~` alır. Boşsa kayıt aranmaz. |
| `scan_nested` | kapalı | Çalışma klasörü depo değilse iki düzey altındaki depoları da tarar. Aşağıdaki uyarıyı okuyun. |

Kurulumda vermek için komuta `--config record_dir=notlar` ekleyin.

## Neye erişir

- Ağa çıkmaz ve ayrı model çağrısı yapmaz; bütün öneriler yerel hesaplanır.
- Sistem istemine turun nasıl kapatılacağını anlatan bir kural ekler ve modele tek bir araç sunar.
- Öneri istendiğinde kurulu komut ve skill'lerin ad ve açıklamalarını okur. Masaüstü uygulamasını tanımak için
  `CLAUDE_CODE_ENTRYPOINT` değişkenine bakar.
- Oturuma sonradan katıldıysa bir kez, çalışma klasörü git deposuysa `git status` ve `git log -1` çalıştırır ve
  değişen dosyaların tarihine bakar. Değişiklik sayısını ve son commit başlığını modele bağlam olarak verir.
- `record_dir` doluysa o klasördeki dosya adlarına bakar ve son 3 günün en yeni `.md` dosyasının yolunu modele
  bildirir; içeriğini kendisi okumaz.
- Uygulamanın soru kartında yalnız kendi açtığı karta açıklama ekler.
- Yedek çip satırında bir çipe basarsanız metnini sizin adınıza istem olarak gönderir.

**`scan_nested` uyarısı:** git, bir deponun kendi `.git/config` dosyasında yazan komutları `git status` sırasında
çalıştırabilir. Bu ayarı yalnız altındaki bütün depolara güvendiğiniz klasörlerde açın. Aynı risk, ayar kapalıyken de
çalışma klasörü olarak açtığınız deponun kendisi için geçerlidir: tanımadığınız bir arşivden çıkan depoyu açmadan
önce `.git/config` dosyasına bakın.

## Geliştirme

- `hooks/register.tsx`: araç, sistem istemi kuralı, yedek çip satırı
- `hooks/card.ts`: soru kartını açma, açıklamaları ekleme, seçilmeyenleri ayırma
- `hooks/leftover.ts`: önceki turdan kalan önerileri taşıma
- `hooks/tips.ts`: istem, skill ve model önerileri
- `hooks/takeover.ts`: eklenti oturuma sonradan geldiyse yarım işi bağlama ekleme

```bash
claude plugin validate --strict --profile directory .
claude plugin test .
python3 -I scripts/kart_denemesi.py . [--coklu | --kapat | --durdur]
```

`kart_denemesi.py` masaüstü uygulamasının yerine geçip kartı uçtan uca dener. Yerel sahte modelle konuşur,
ağa çıkmaz ve geçici klasöründen başka yere yazmaz.

## Katkıda bulunanlar

- [ouzhanuglu](https://github.com/ouzhanuglu): fikir, tasarım kararları ve bakım.
- [Claude](https://github.com/claude): kod, test ve belge yazımı.

## Lisans

MIT
