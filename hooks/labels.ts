import type { Lang } from '../types'

/** Eklentinin kendi yazıları. Seçeneklerin metni burada değildir; onları Claude kullanıcının dilinde yazar. */
const TEXTS = {
  tr: {
    header: 'Sıradaki iş',
    question: 'Sırada ne var?',
    fallback: 'Yedek öneri: sırada ne var?',
    cardTag: ' (Önerilen)',
    chipTag: ' (önerilen)',
    old: 'Önceki turdan',
    one: 'tek seçim',
    many: 'çoklu seçim',
    other: 'Diğer',
    otherHint: 'Ekle ya da kendin yaz',
    send: 'Gönder',
    submit: 'gönder',
    close: 'Kapat',
    consent: 'Çiplerden gönderdi',
    notSent: 'Gönderilemedi',
    notDrafted: 'Taslak yazılamadı',
    boxClosed: 'istem kutusu kapalı',
    grill: 'planı uygulamadan önce bu skill ile sıkıştır (karar dalları, varsayım kalmayana kadar)',
    short: 'prompt: çok kısa, bağlamı ve kabul ölçütünü ekle',
    full: 'prompt: eksik görünen bir parça yok',
    gaps: 'prompt: eksikler',
    action: 'ne yapılacağı (eylem)',
    path: 'hangi dosya/modül',
    accept: 'bitişin nasıl doğrulanacağı',
    format: 'çıktı biçimi',
    limits: 'sınırlar (ne yapılmayacak)',
  },
  en: {
    header: 'Next up',
    question: "What's next?",
    fallback: "Fallback: what's next?",
    cardTag: ' (Recommended)',
    chipTag: ' (recommended)',
    old: 'From the last turn',
    one: 'pick one',
    many: 'pick several',
    other: 'Other',
    otherHint: 'Add to it or write your own',
    send: 'Send',
    submit: 'send',
    close: 'Close',
    consent: 'Sent from the chips',
    notSent: 'Could not send',
    notDrafted: 'Could not write the draft',
    boxClosed: 'the prompt box is closed',
    grill: 'stress-test the plan with this skill before acting on it (walk every decision until no assumption is left)',
    short: 'prompt: very short; add context and how to tell it is done',
    full: 'prompt: nothing looks missing',
    gaps: 'prompt: missing',
    action: 'what to do (an action)',
    path: 'which file or module',
    accept: 'how to check it is done',
    format: 'output format',
    limits: 'limits (what not to do)',
  },
} as const satisfies Record<Lang, Record<string, string>>

// Yalnız Türkçeyi ele veren harf ve sözcükler. ö, ü ve ç başka dillerde de geçtiği için tek başına sayılmaz.
// Kesme işaretinden sonrası sözcük değildir: "you've" içindeki "ve" Türkçe sanılırdı.
const TURKISH = /[ğşıİĞŞ]|(?<![\p{L}\p{N}_'’])(bir|ve|için|sonra|olarak|daha|yap|dene|değil|çok|düzelt|ekle|incele|göster|güncelle|gönder|listele|temizle|testleri|sil|devam|aç|kapat|commit at)(?![\p{L}\p{N}_])/iu
// "Commit et" gibi etiketler "et" ile biter; Fransızcadaki "et" ise iki sözcüğün arasındadır.
const ENDS_IN_ET = /\p{L} et\s*(?:[.,;:!?]|$)/imu

/** Metnin dili: Türkçe izi varsa Türkçe, yoksa İngilizce. Model çağrısı yapmaz. */
export const langOf = (text: string): Lang => (TURKISH.test(text) || ENDS_IN_ET.test(text) ? 'tr' : 'en')

/** Etiketlerin dili: ayar `tr` ya da `en` ise odur, değilse metinden bulunur. */
export const pickLang = (setting: unknown, text: string): Lang =>
  setting === 'tr' || setting === 'en' ? setting : langOf(text)

export const textsOf = (lang: Lang): Record<keyof typeof TEXTS.tr, string> => TEXTS[lang]
