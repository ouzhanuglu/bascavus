# Başçavuş

[English](README.md) · **Türkçe**

Claude Code için tur kapanışı eklentisi. Claude yanıtını bitirince sıradaki adımları uygulamanın kendi soru
kartında, açıklamalarıyla sorar. Seçiminiz aynı turda sıradaki talimat olur. Seçenekler
sizin yazdığınız dilde gelir; eklentinin kendi yazıları da onlara uyar.

![Claude Code terminalinde Başçavuş kartı: yanıtın altında üç seçenek, her birinin altında açıklaması](docs/tr/card.png)

```mermaid
flowchart LR
  A[Claude yanıtını bitirir] --> B[Kart 2-4 seçenekle açılır]
  B -->|seçersiniz| C[Claude aynı turda işe başlar]
  C --> A
  B -->|kapatırsınız| D[Tur biter, hiçbir iş başlamaz]
```

Bu sayfadaki görüntüler gerçek Claude Code terminalinden, örnek bir konuşmayla alındı. Masaüstü uygulaması aynı soruyu
kendi kartında gösterir.

## Özellikler

### Tek öneri, karar sizin

Kart 2-4 seçenek taşır, ilki "(Önerilen)" olarak işaretlenir. Siz seçmeden hiçbir iş başlamaz; kendi yanıtınızı da
yazabilirsiniz. Birlikte yapılabilen işlerde birden çok seçenek işaretlenir:

![Birden çok seçeneğin işaretlendiği kart](docs/tr/multi-select.png)

### Seçmedikleriniz kaybolmaz

Seçilmeyen seçenekler istem kutusunun üstündeki kapalı "Önceki turdan" satırında bir tur daha bekler. Satıra basınca
liste açılır.

![Önceki karttan kalan iki seçeneğin kapalı satırı](docs/tr/leftovers.png)

### Claude kartı unutursa yedek öneri

Kart, Claude eklentinin aracını çağırdığında açılır. Claude turu aracı çağırmadan bitirirse hiçbir öneri görmezsiniz.
`include_fallback` açıkken eklenti böyle bir turda oturumun kendi modelinden 2-4 öneri ister ve bunları istem kutusunun
üstünde çip olarak çizer. Tur bunu beklemeden kapanır. Bir çipe basınca metni istem kutusuna taslak
olarak yazılır; siz Enter'a basmadan hiçbir şey gönderilmez.

![İstem kutusunun üstünde çip olarak çizilen yedek öneriler](docs/tr/fallback.png)

Varsayılan olarak kapalıdır, çünkü her böyle tur kullanım kotanızdan bir model çağrısı harcar; uzun konuşmada maliyeti
artar. Çağrı şu durumlarda yapılmaz:

- araç o turda zaten çağrıldıysa
- yanıt 80 karakterden kısaysa ya da soruyla bitiyorsa
- tur yarıda kesildiyse ya da arka planda veya zamanlanmış bekleyen iş varsa
- tur sürerken yeni bir istem gönderdiyseniz
- turu siz değil bir bildirim, zamanlanmış iş ya da başka oturum başlattıysa
- önceki turdan kalan seçenekler hâlâ görünüyorsa
- çipi çizecek bir yer yoksa

Model işin bittiğini düşünürse öneri çıkmaz.

### Yerel ipuçları

Gerektiğinde kurulu bir skill, işe uygun bir model ve kısa istemde eksik kalan parçalar önerilir. Bunlar model çağrısı
yapılmadan bilgisayarınızda hesaplanır.

Kart açılamazsa seçenekler çip olarak çizilir. Hiçbir yüzey yoksa (`claude -p`) Claude bunları numaralı liste olarak yazar.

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
| `include_fallback` | kapalı | Claude kart açmadan bitirdiğinde önerileri ayrı bir model çağrısıyla üretir. |
| `language` | `auto` | Eklentinin kendi yazılarının dili. `auto` seçeneklerin dilini izler: Türkçeyse Türkçe, değilse İngilizce. İstem ipucu ise isteminizin dilinde gelir. `tr` ya da `en` dili sabitler. |
| `max_skill_rows` | 3 | En fazla kaç skill önerileceği. |
| `record_dir` | boş | Çalışma notlarınızın klasörü. Göreli yol, mutlak yol ya da `~` alır. Boşsa kayıt aranmaz. |
| `scan_nested` | kapalı | Çalışma klasörü depo değilse iki düzey altındaki depoları da tarar. Aşağıdaki uyarıyı okuyun. |

Kurulumda vermek için komuta `--config record_dir=notlar` ekleyin.

## Neye erişir

- Eklenti kendisi ağa çıkmaz. `include_fallback` kapalıyken ayrı model çağrısı da yapmaz; bütün öneriler yerel
  hesaplanır. Açıkken konuşma, oturumunuzun zaten kullandığı modele bir kez daha gönderilir.
- Sistem istemine turun nasıl kapatılacağını anlatan bir kural ekler ve modele tek bir araç sunar.
- Öneri istendiğinde kurulu komut ve skill'lerin ad ve açıklamalarını okur. Masaüstü uygulamasını tanımak için
  `CLAUDE_CODE_ENTRYPOINT` değişkenine bakar.
- Oturuma sonradan katıldıysa bir kez, çalışma klasörü git deposuysa `git status` ve `git log -1` çalıştırır ve
  değişen dosyaların tarihine bakar. Değişiklik sayısını ve son commit başlığını modele bağlam olarak verir.
- `record_dir` doluysa o klasördeki dosya adlarına bakar ve son 3 günün en yeni `.md` dosyasının yolunu modele
  bildirir; içeriğini kendisi okumaz.
- Uygulamanın soru kartında yalnız kendi açtığı karta açıklama ekler.
- Önceki turdan kalan ya da kart açılamadığı için çizilen bir seçeneğe basarsanız metni sizin adınıza istem olarak
  gönderilir. Yedek öneri çipi ise metni yalnız istem kutusuna yazar.

**`scan_nested` uyarısı:** git, bir deponun kendi `.git/config` dosyasında yazan komutları `git status` sırasında
çalıştırabilir. Bu ayarı yalnız altındaki bütün depolara güvendiğiniz klasörlerde açın. Aynı risk, ayar kapalıyken de
çalışma klasörü olarak açtığınız deponun kendisi için geçerlidir: tanımadığınız bir arşivden çıkan depoyu açmadan
önce `.git/config` dosyasına bakın.

## Geliştirme

- `hooks/register.tsx`: araç, sistem istemi kuralı, yedek çip satırı
- `hooks/card.ts`: soru kartını açma, açıklamaları ekleme, seçilmeyenleri ayırma
- `hooks/fallback.ts`: kart açılmayan turda yedek öneri
- `hooks/labels.ts`: eklentinin Türkçe ve İngilizce yazıları, dil seçimi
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

Görüntüler `ekran_goruntusu.py` ile çekilir. Aynı sahte modeli gerçek bir terminalde çalıştırır; Chrome ve
`@xterm/xterm` paketi ister.

```bash
python3 scripts/ekran_goruntusu.py . docs/tr/card.png --sahne kart --xterm /yol/node_modules/@xterm/xterm
```

Sahneler: `kart`, `coklu` (çoklu seçim), `onceki` (önceki turdan kalanlar), `yedek` (yedek öneri).

## Katkıda bulunanlar

- [ouzhanuglu](https://github.com/ouzhanuglu): fikir, tasarım kararları ve bakım.
- [Claude](https://github.com/claude): kod, test ve belge yazımı.

## Lisans

MIT
