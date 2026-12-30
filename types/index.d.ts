export type ChipSet = {
  options: string[]
  subs: string[]
  multi: boolean
  question: string
  picked: number[]
  /** Diğer alanının son çizimdeki metni. */
  other: string
  /** Baştaki kaç seçenek bu turun önerisi; gerisi önceki turdan kalandır. */
  fresh?: number
  /** Önceki turdan kalanlar açık mı; verilmezse kapalıdır. */
  isOpen?: boolean
  /** Yedek öneri mi: basınca gönderilmez, istem kutusuna taslak yazılır; tuş kısayolu yoktur, sonraki tura taşınmaz. */
  isDraft?: boolean
  /** Gönderilen metinler. Doluysa çipler gizlidir, tur başlayınca kalanlar bundan bulunur. */
  sent?: string[]
}

/** Kullanıcının süren turu. `isSettled` ise yedek öneriye gerek yoktur. */
export type Turn = { id: string; isSettled: boolean }

declare module 'claude-code' {
  interface PluginState {
    bascavus: { chips: ChipSet | null; isJoined: boolean; draft: string; turn: Turn | null; isAsked: boolean }
  }
}
