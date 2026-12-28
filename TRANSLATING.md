# Translations

Ambient light for YouTube™ is available in multiple languages. The extension follows the language of your browser.

| Language | Folder |
|---|---|
| English (source) | `src/_locales/en` |
| Dutch | `src/_locales/nl` |
| German | `src/_locales/de` |
| Spanish | `src/_locales/es` |
| French | `src/_locales/fr` |
| Portuguese (Brazil) | `src/_locales/pt_BR` |
| Russian | `src/_locales/ru` |
| Japanese | `src/_locales/ja` |
| Korean | `src/_locales/ko` |
| Chinese (Simplified) | `src/_locales/zh_CN` |
| Chinese (Traditional) | `src/_locales/zh_TW` |
| Vietnamese | `src/_locales/vi` |
| Turkish | `src/_locales/tr` |
| Indonesian | `src/_locales/id` |
| Thai | `src/_locales/th` |

Portuguese (Portugal) uses a copy of the Brazilian Portuguese translation that is created at build time.

## The translations are drafts

Translations can contain wrong, awkward or inconsistent wording.
Found a problem? Please [create a translation issue](https://github.com/WesselKroos/youtube-ambilight/issues/new?template=translation_issue.yml) and mention:

- the language
- where the text appears (settings menu, warning, options page)
- the current text
- your suggested text

## How it works

- Every text lives in `src/_locales/<locale>/messages.json` as `"key": { "message": "…" }`.
- `src/_locales/en/messages.json` is the source. It also contains a `description` per message that explains where the text is shown. The other locales only contain `message` (and `placeholders`).
- A message that is missing in a locale is shown in English.
- `npm run build` runs `scripts/check-locales.js`, which fails on structural mistakes and warns about missing translations.

## Rules for translated messages

- Never change a key.
- Keep `$PLACEHOLDERS$` exactly as they are (`$COUNT$`, `$ERROR$`, …). They are replaced with a value. Their order in the sentence may change.
- Keep markers such as `<issue>…</issue>` and translate only the text inside them. They mark links or emphasized text.
- Keep line breaks (`\n`) and list layouts.
- Write a literal dollar sign as `$$`.
- `badge_new` and `badge_experimental` may not contain quotes or backslashes.
- `extension_description` may be at most 132 characters.
- When a message quotes the name of a setting or a button, use exactly the translation of that setting or button.
- Counts: the extension has no plural forms. Use the wording that fits larger numbers.

## Glossary

Do not translate:

- The name **Ambient light for YouTube™**
- **YouTube**, **WebGL**, **GPU**, **CPU**, **HDR**, **VR**, **DRM**, **LCD**, **OLED**, **MPO**, **NVidia RTX Virtual Super Resolution (VSR)**, **Chromium**, **DevTools**, **F12**
- Units: **fps**, **ms**, **Hz**, **%**
- Technical names: `html5-video-container`, `blur`, `blur2`, `/watch`

Translate consistently:

| English | Note |
|---|---|
| ambient light | The glow around the video. Outside of the extension name, use the natural term in your language and use it everywhere |
| black bars / sidebars | The black areas above/below (bars) and left/right (sidebars) of a video |
| theater mode, fullscreen, picture in picture, live chat, playlist, comments | Use the wording of the YouTube website in your language (see the table below) |
| hardware acceleration | Use the wording of the browser settings in your language |
| debanding, dithering, frame blending | Keep the English term when your language has no common equivalent |
| renderer | The part that draws the ambient light |
| setting / settings menu | Use one term everywhere |

### YouTube's own words

When a text names a feature of YouTube, use the word of the YouTube interface in that language, so that users recognize it. Checked against YouTube Help (support.google.com/youtube) in December 2026 (vi, tr, id and th from search excerpts of those pages; the Thai words for Appearance and watch page are not confirmed in the live interface):

| | Theater mode | Full screen | Picture-in-picture | Live chat | Appearance (theme) | Watch page |
|---|---|---|---|---|---|---|
| nl | Theatermodus | Volledig scherm | Scherm-in-scherm | Livechat | Weergave: Donker thema / Licht thema | weergavepagina |
| de | Kinomodus | Vollbild | Bild im Bild | Livechat | Darstellung: Dunkles Design / Helles Design | Wiedergabeseite |
| es | Modo cine | Pantalla completa | Imagen en imagen | Chat en vivo / en directo | Aspecto / Apariencia: Tema oscuro / Tema claro | página de visualización / de reproducción |
| fr | Mode Cinéma | Plein écran | Picture-in-picture | Chat en direct | Apparence : Thème sombre / Thème clair | page de lecture |
| pt_BR | Modo teatro | Tela cheia | Picture-in-picture | Chat ao vivo | Aparência: Tema escuro / Tema claro | página de exibição |
| ru | Широкий экран | Полноэкранный режим / Во весь экран | Картинка в картинке | Чат трансляции | Тема: Тёмная / Светлая | страница просмотра |
| ja | シアターモード | 全画面 | ピクチャー イン ピクチャー | チャット | デザイン: ダークモード / ライトモード | 動画再生ページ |
| ko | 영화관 모드 | 전체 화면 | PIP 모드 | 실시간 채팅 | 디자인: 어두운 테마 / 밝은 테마 | 보기 페이지 |
| zh_CN | 影院模式 | 全屏 | 画中画 | 实时聊天 | 外观: 深色主题 / 浅色主题 | 观看页面 |
| zh_TW | 劇院模式 | 全螢幕 | 子母畫面 | 聊天室 | 外觀: 深色主題 / 淺色主題 | 觀賞頁面 |
| vi | Chế độ rạp chiếu phim | Toàn màn hình | Hình trong hình | Trò chuyện trực tiếp | Giao diện: Giao diện tối / Giao diện sáng | trang xem |
| tr | Sinema modu | Tam ekran | Pencere içinde pencere | Canlı sohbet | Görünüm: Koyu tema / Açık tema | izleme sayfası |
| id | Mode Bioskop | Layar penuh | Picture-in-picture | Live chat | Tampilan: Tema gelap / Tema terang | halaman tonton |
| th | โหมดโรงภาพยนตร์ | เต็มหน้าจอ | การแสดงภาพซ้อนภาพ | แชทสด | ธีมของแอป: ธีมมืด / ธีมสว่าง | หน้าดูวิดีโอ |

"Small view" / "Small" is the extension's own name for the normal player. It is not a YouTube term: translate it as "small".

### Word order of the setting labels

The settings menu is a list that is read from top to bottom. Labels that belong together start with the same subject and end with the attribute, like the English "Shadows size", "Shadows opacity", "Spread fade start", "Spread fade curve":

- Dutch: "Schaduwen grootte", "Schaduwen ondoorzichtigheid" (not "Grootte schaduwen")
- Languages that normally put the attribute first use "Subject: attribute": "Sombras: Tamaño", "Ombres : taille", "Тени: размер", "Bayangan: Ukuran", "Bóng đổ: kích thước", "เงา: ขนาด"
- Languages that already put the subject first keep their natural form: "Schattengröße", "影のサイズ", "阴影大小", "Gölge boyutu"

Use one word per concept (one for size, one for opacity, one for shadow) in all labels.

Tone: short and neutral, like the YouTube and browser user interface in your language. Address the user informally where your language distinguishes it and YouTube does so too.

## Store descriptions

The long descriptions of the extension stores are in `assets/store-descriptions/<locale>.txt`. They are pasted manually into the store dashboards.
