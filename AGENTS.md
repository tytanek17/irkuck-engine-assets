# Zasady projektu: Różowa Pantera — Ekspedycja Syberia

## 1. Architektura projektu
- Cała gra działa w jednym pliku **`index.html`** (HTML5 Canvas `1280x720` + Tailwind CSS + Web Audio API).
- Zasoby graficzne (`.jpg`, `.png`) oraz wideo (`.mp4`) znajdują się w tym samym repozytorium GitHub (`tytanek17/irkuck-engine-assets`).
- Gra jest publikowana przez **GitHub Pages** jako statyczna strona z gałęzi `main`.

## 2. Żelazne zasady stylu i mechaniki (NIE ZMIENIAĆ bez wyraźnej prośby)
1. **Stały strój Pantery:** Różowa Pantera chodzi cały czas w tym samym ciepłym, zimowym stroju (`pantera`) we wszystkich lokacjach, również w Pokoju.
2. **Spokojne zachowanie postaci pobocznych (NPC):**
  - Postacie poboczne stoją spokojnie w miejscu i wykonują powolną, skoordynowaną mikro-animację (drżenie z zimna, rozgrzewanie dłoni, tupanie) dopiero co **7–10 sekund**.
  - **Pies Husky w 2. Jakucku** stoi całkowicie nieruchomo w punkcie `(602, 656)` w mniejszym rozmiarze (`wysokość 76px`).
3. **Tempo scenek komediowych:**
  - Każda interakcja ma być czytelna, spokojna i zabawna (zasada trzech kroków, pauzy na reakcję i puentę, komizm w stylu *„Hokus-Pokus Różowa Pantera”* oraz *„Na kłopoty Pantera”*).
  - Docelowy kierunek nowych zagadek: namacalne, wieloetapowe interakcje (jak przybijanie kanapki gwoździem i młotkiem w *Hokus-Pokus*) oraz bezszwowe krótkie klipy MP4 dla kluczowych gagów.
4. **Dźwięk i muzyka:**
  - Zero irytujących efektów SFX (pisków, klikania przy pisaniu tekstu, gwizdów).
  - Tylko prosta, miękka, kulturowa muzyka w tle (styl MIDI w Web Audio API), dopasowana do klimatu każdej z 5 lokacji.

## 3. Dostępne narzędzia w repozytorium
- Podgląd gry: `npm start`
- Automatyczny test gry (Playwright + zrzuty 5 scen + wbudowany `runAutoTest()`): `npm test`
- Generowanie nowej grafiki PNG (Imagen): `npm run gen:image -- --prompt "opis po angielsku" --out nazwa.png`
- Generowanie krótkiego klipu wideo MP4 (Veo, także Image-to-Video): `npm run gen:video -- --prompt "opis po angielsku" --image start.png --out film.mp4`

## 4. Obowiązkowy test po każdej zmianie
Po każdej edycji `index.html`:
1. Uruchom `npm test` (lub otwórz grę przez `/browser`).
2. Upewnij się, że w konsoli jest **0 błędów JS** oraz wszystkie zasoby w `runAutoTest()` mają status `OK`.
3. Obejrzyj zrzuty ekranu w folderze `screenshots/`.
4. Dopiero potem wykonaj `git commit` i `git push` na gałąź `main`.
