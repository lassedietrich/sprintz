# Sprintz – Arbeitsregeln für Claude

Sprintz ist eine Web-App (und ein Desktop-Programm für Mac und Windows) für Start- und Reaktionstraining sowie Technikauswertung in Schwimmen und Leichtathletik. Eigentümer: Lasse Dietrich (Konto `host289`). `freaky200` (Jan Tafreschi) entwickelt seit 11/2026 nicht mehr mit, behält aber Entwicklermodus und Zugriff auf die Testversion.

## Wer darf was

- **Nur Lasse (`host289`) veröffentlicht.** Der Zweig `main` ist die veröffentlichte Fassung (GitHub Pages und Desktop-Programm). Auf `main` wird nie direkt gepusht und nie gemergt, außer Lasse sagt es ausdrücklich in seiner eigenen Sitzung.
- Es gibt **einen Test-Zweig**: `test-host289`. Dort wird gearbeitet. (`test-freaky200` wurde 11/2026 geschlossen.)
- Vor jeder Arbeit: `git fetch origin` und den eigenen Test-Zweig auf den Stand von `origin/main` bringen (`git merge origin/main`), damit keine veröffentlichten Änderungen verloren gehen.
- Fertige Änderungen landen über einen **Pull Request vom eigenen Test-Zweig nach `main`**. Lasse prüft und übernimmt.

## Testen im Desktop-Programm

Im Desktop-Programm (ab Version 1.3.0, angemeldet als `host289` oder `freaky200`) gibt es oben das Menü **Entwicklung**:
- „Testversion (aktueller Stand, Zweig test-host289)“ – ab Desktop 1.5.0 für beide Entwicklerkonten
- „Normale Fassung (GitHub Pages)“

Ab Desktop 1.5.0 aktualisiert sich das Programm selbst („Hilfe → Nach Updates suchen“ bzw. Hinweis beim Start): Mac tauscht Sprintz.app aus, Windows startet den Installer. Die Web-App lädt ohnehin bei jedem Start den aktuellen Stand.

Nach jedem Push in den Test-Zweig: im Programm Cmd+R (Windows: Strg+R). Ein oranges Schild „TESTVERSION“ zeigt, welcher Stand läuft. Ein neuer Installer ist nur bei Änderungen im Ordner `desktop/` nötig; die baut GitHub erst, wenn sie auf `main` landen.

## Aufbau

- `src/template.html` – **die eigentliche Quelle** (HTML, CSS, JavaScript in einer Datei). Nur hier ändern.
- `index.html` – gebaute Fassung (Töne, Übersetzungen, Schriften eingebettet). Nie von Hand ändern, immer bauen.
- `src/i18n/tNN.json` – Übersetzungen, `src/i18n/table.json` wird daraus erzeugt.
- `src/snd/` – Startsignale (MP3), `src/pdf/fonts.json` – Schriften für das PDF.
- `desktop/` – Electron-Programm (FFmpeg-Arbeitskopie, Speichern, Testkanäle). Version in `desktop/package.json`.
- `src/exercises.json` – Grundbestand des Übungskatalogs, von Claude gepflegt: Liste von `{id:"r-…", sport, name, cat:[], level:[], desc, goal, errors, equip:[], equipOpt:[] (optionale Hilfsmittel, Teil von equip), equipOther, prog, src, link}`. Änderungen, die `host289` im Programm macht (✎ / „Bearbeiten“), liegen in Supabase (`exercises`) und gehen immer vor: `data.ref` ersetzt eine Übung aus dem Grundbestand, `data.deleted` blendet sie aus. Vor Änderungen an einer Übung im Grundbestand also nachfragen, ob sie im Programm schon überschrieben wurde.
- `BETA` (in `src/template.html`): Vereine, Rollen, Registrierung mit Verein und „Mein Bereich“ sind seit 12/2026 überall an (auch GitHub Pages); abschaltbar mit `localStorage["sprintz-beta"]="0"`. Die weiteren Sprachen hängen an `XLANG` und laufen nur in den Testversionen (`test-*.html`, `local.html`) oder mit `localStorage["sprintz-beta"]="1"`.
- **Ernährungsprotokoll** (Modus `nutri`): nur für `host289` und für Konten, die `host289` unter „Nutzer*innen“ freischaltet (`account_roles.features` enthält `nutrition`). Tage liegen auf dem Gerät (`sprintz-nutri-<Konto>`) und in `nutrition_logs`; lesen dürfen nur die Person selbst und die Trainer*innen des Vereins, mit dessen Athlet*in das Konto verbunden ist. PDF wie die Vorlage „Ernährungsprotokoll – Tagesseite“ (`nutPdfBuild`). **Medikamente** liegen getrennt davon nur auf dem Gerät (`MED`, `sprintz-nutri-med-<Konto>`), werden nie hochgeladen und kommen nur ins eigene PDF, wenn die Person sie dort anhakt.
- **Journaling** (Menüpunkt, Modus `nutri`): vorerst nur für `host289` (`jourOn`), andere freigeschaltete Konten sehen weiter nur das Ernährungsprotokoll. Startseite mit Kacheln (`JRT`, dort neue Bereiche ergänzen): Ernährungsprotokoll und **Befindlichkeit** (`MOOD`). Trainingseinheiten liegen nur einmal im Ernährungsprotokoll (`NUT`) und erscheinen in beiden Bereichen. Die Befindlichkeit folgt den sechs Bereichen des POMS mit eigenen Aussagen; der POMS ist lizenzpflichtig, also keine Original-Items übernehmen. Antworten sind Gesundheitsdaten und liegen nur auf dem Gerät (`sprintz-mood-<Konto>`). In Supabase (`mood_trends`) steht je Tag der Gesamtwert, den Trainer*innen des Vereins als Kurve sehen; Bereiche und Notizen nur, wenn die Person sie freigibt, und zwar je Trainer*in (`mood_settings`, Zahnrad oben rechts). Trainer*innen lesen nur über `sprintz_mood_for`, das je Konto filtert.
- `.github/workflows/desktop.yml` – baut das Programm bei Änderungen in `desktop/` auf `main`.

## Bauen

```bash
bash src/tools/build.sh   # prüft Übersetzungen, baut index.html, prüft die Syntax
```
Danach `index.html` und `src/` committen und in den eigenen Test-Zweig pushen.

## Regeln für Inhalte

- **Sprache:** Deutsch mit „du“, korrekte Fachbegriffe aus Schwimmen und Leichtathletik.
- **Alle Texte in fünf Sprachen:** DE, EN, TR, RU, NL. Im Code immer `L("Deutsch","English")`. Neue englische Texte bekommen in einer neuen Datei `src/i18n/tNN.json` (nächste freie Nummer) je eine Zeile `["English","Türkçe","Русский","Nederlands"]`. `node src/tools/i18n.js` meldet fehlende Texte. Keine Teilsätze in Platzhaltern zusammensetzen; im Russischen kein Betonungszeichen (U+0301), die PDF-Schrift kennt es nicht.
- **Weitere Sprachen** (fr, es, it, pl, cs, da, nb, sv, ro, hr, sr, sq, uk, ku, ar): erst übersetzen, wenn Lasse veröffentlichen lässt („übernehmen“). `node src/tools/i18n.js --neu` schreibt die fehlenden Texte nach `src/i18n/todo/<code>.json`; Übersetzungen kommen nach `src/i18n/lang/<code>.json` als `{"English": "Übersetzung"}`.
- **Fachliches:** nur mit wissenschaftlichen oder institutionellen Quellen begründen.
- **Datenschutz:** Sprintz speichert **keine Videos**, nur die Daten daraus. Nie Videos hochladen oder in den Online-Speicher legen. Einzige Ausnahme (von Lasse 11/2026 gewünscht): Bilder und kurze Beispielvideos, die jemand freiwillig zu einem **Übungsvorschlag** mitschickt, liegen privat im Supabase-Bereich `exercise-media` und gehen nur per Link an das Sprintz-Team.
- **Sicherheit:** Nur der öffentliche Supabase-Schlüssel (`sb_publishable_…`) darf im Code stehen. Nie nach `service_role`- oder geheimen Schlüsseln fragen oder sie annehmen. Keine Passwörter im Code.
- **Entwicklermodus** nur für `host289` und `freaky200`.
- Commit-Nachrichten auf Deutsch, kurz, was und warum.
