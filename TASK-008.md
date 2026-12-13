# TASK-008: NOTE IcePanel — profesjonalne środowisko do modelowania architektury C4

**Complexity:** XL

## Business Goal & Scope

Nowa aplikacja **NOTE IcePanel** (inspirowana narzędziem IcePanel) do modelowania,
projektowania i dokumentowania architektury systemów IT zgodnie z modelem C4.
Zgodnie z briefem użytkownika: **mechanikę edycji** bierzemy z NOTE Architekta
(te same wzorce: projekty, udostępnianie owner/edit/read, log zmian zamiast
gniazd, autosave z kontrolą wersji, undo/redo, skróty), ale **modelem danych**
jest C4: JEDEN model architektury (elementy + relacje + hierarchia) i WIELE
widoków, które są różnymi sposobami patrzenia na ten sam model.

Najważniejsze założenia (z briefu):

1. **Jeden model — wiele widoków.** Zmiana nazwy komponentu w C3 jest widoczna
   w C2, C4 i w każdym innym widoku, bo wszystkie czytają ten sam obiekt.
   Pozycje i widoczność elementów są lokalne dla widoku (układ), definicje
   obiektów globalne (model).
2. **Płynne przechodzenie między poziomami C4** (C1 → C2 → C3 → C4 i z powrotem):
   dwuklik/klik w element zagłębia się w jego architekturę, okruszki pokazują
   ścieżkę, są przyciski „poziom wyżej" i „wróć", drzewo architektury
   (Architecture Explorer) i zapamiętywanie ostatniego widoku projektu.
3. **Relacje są pełnoprawnymi obiektami modelu** (typ, tryb sync/async,
   kierunek, technologia, protokół), widoczne dokładnie na tych poziomach,
   na których mają zastosowanie (reguła: widać relację tylko, gdy OBIE końce
   są w widoku).
4. **Architekt i reszta pulpitu nie tykają niczego swojego** — nowa aplikacja
   to nowe tabele, nowy router, nowe pliki; jedyne Changes w istniejących
   plikach są addytywne (manifest, schematy, rejestr, ikona, app.js, nginx).

## Allowed Files & Modules

Nowe:
- `frontend/src/apps/icepanel/**` (model C4, wywód widoku, store, API, canvas,
  eksplorator, inspektor, dialogi, szablony, dokumentacja, polecenia LLM + testy)
- `backend/src/repos/icepanel.js`, `backend/src/http/routes/icepanel.js`
- `backend/src/db/migrations/030_icepanel.sql`
- `backend/test/icepanel.api.test.js`

Adytywne zmiany w istniejących:
- `shared/manifest.js` (wpis APPS + stałe ICEPANEL_*), `shared/schemas.js`
- `backend/src/app.js` (router + parser dużych ciał), `backend/test/db.test.js`
  (listy migracji/tabel/doków — migracja legalnie dokłada ikonę)
- `frontend/src/api/types.ts`, `frontend/src/shell/registry.tsx`,
  `frontend/src/shell/icons.tsx`
- `deploy/nginx/note.wincyj.pl.conf` (location dla tras zapisu)
- `README.md`, `PROJECT_STATE.md`, `.agents/state/CHANGELOG.md`

| **Out of scope:** integracja z LLM (przygotowane API — `commands.ts`),
| presence/kursory innych osób w IcePanel (wzorzec jest w Architect, do
| dodania później), motyw jasny/sepia (IcePanel ma jeden motyw ciemny),
| eksport PNG/SVG płótna (dokumentacja Markdown/HTML/JSON jest).

## Acceptance Criteria

- [x] **AC-1** — Manifest zawiera aplikację `icepanel`; nowe konto dostaje ikonę
      z seedu, istniejące pulpity dostają ją migracją 030 (raz, bez duplikatów).
- [x] **AC-2** — Model C4: elementy 17 typów na 5 poziomach hierarchii
      (aktor/system/kontener/komponent/kod), hierarchia pilnowana regułami
      (dziecko o poziom niżej; typy grupujące tolerują ten sam poziom),
      kaskadowe usuwanie, relacje jako obiekty (typ, sync/async, kierunek).
- [x] **AC-3** — Jeden model, wiele widoków: widok to fokus + poziom + układ;
      `deriveView` wyciąga z modelu elementy i relacje widoczne na danym
      poziomie; przypięcia/ukrycia działają per widok; pozycje per widok.
- [x] **AC-4** — Nawigacja C1→C2→C3→C4 i z powrotem: `drillTarget`/`upTarget`
      (find-or-create widoku), okruszki, przycisk „poziom wyżej", stos „wróć",
      eksplorator z dwuklikiem, ostatni widok wspominany w localStorage.
- [x] **AC-5** — Backend: projekty/widoki/model/members/favorites/revisions/
      events; role z bazy (cudzy projekt = 404); zapis z `base_rev` (409
      conflict); wersje modelu i widoków; log zmian ze `since`/`reset`.
- [x] **AC-6** — Frontend: autosave modelu i widoku (debounce 800 ms), polling
      2,5 s, konflikty jawnie (nadpisz/wczytaj), undo/redo (wspólny stos dla
      modelu i widoku), skróty (Ctrl+Z/Y/S/A, Delete, 0, +/-).
- [x] **AC-7** — 10 szablonów C4 tworzy prawdziwe obiekty modelu (każdy przechodzi
      walidację hierarchii); dokumentacja Markdown/HTML(druk/PDF)/JSON + import.
- [x] **AC-8** — Dependency Explorer (kto od kogo zależy, ścieżki BFS, sieroty),
      walidacja C4 (badge w pasku), wyszukiwarka architektury.
- [x] **AC-9** — Furtka LLM: `commands.ts` (applyCommand add/update/remove
      elementu i relacji + modelToText) — czyste funkcje, bez fikcyjnej integracji.
- [x] **AC-10** — Suite backend + frontend i lint zielone; Architekt nietknięty
      (jedyne zmiany w jego plikach: brak — zero).

## Test Scenarios

| Type | Scenario | Input | Expected Output |
|---|---|---|---|
| API | nowy projekt | POST /projects | 201, pusty model + 1 widok |
| API | zapis modelu zła wersja | base_rev ≠ rev | 409 conflict |
| API | Reader zapisuje | PUT /model | 403 not_editable |
| API | cudzy projekt | GET /projects/:id | 404 (nie 403) |
| API | udostępnianie | PUT /members read→edit→null | rola z bazy, po null 404 |
| API | wersje modelu | 2 zapisy + restore | historia 2, przywrócona treść |
| Model | hierarchia C4 | komponent do systemu | błąd; komponent do kontenera OK |
| Model | kaskada | usunięcie systemu | dzieci + relacje znikają |
| Derive | C2 fokusu | model z kontenerami | kontenery + sąsiedzi cap=1 |
| Derive | relacje | końce poza widokiem | relacja niewidoczna |
| Nawigacja | drill/up/crumbs | drillTarget/upTarget | find-or-create widoku |
| Store | poll modelu | cudza zmiana na czysto | model podmieniony, rev z logu |
| Store | poll na brudno | lokalne zmiany | cudzej zmiany NIE nakładamy |
| App | okruszki + badge | otwarty projekt | «Krajobraz / Sklep» + «Kontekst (C1)» |
| App | Viewer | rola read | brak eksploratora |

## Coverage Map (AC ↔ Test)

| AC | Criterion (short) | Test / command proving it |
|---|---|---|
| AC-1 | wpis + ikona | `db.test.js` (listy tabel/migracji/doków), `auth.api.test.js` (seed) |
| AC-2 | hierarchia i kaskady | `model.test.ts` (21 przypadków) |
| AC-3 | derive + przypięcia | `derive.test.ts` (14 przypadków) |
| AC-4 | nawigacja | `model.test.ts` (nawigacja), `icepanelStore.test.ts`, `IcePanelApp.test.tsx` |
| AC-5 | API | `icepanel.api.test.js` (20 przypadków) |
| AC-6 | store | `icepanelStore.test.ts` (19 przypadków) |
| AC-7 | szablony + docs | `templates.test.ts`, `documentation.test.ts` |
| AC-8 | dependencje | `model.test.ts` (dependencje), UI w `IcePanelApp.tsx` |
| AC-9 | commands | `documentation.test.ts` (sekcja commands) |
| AC-10 | zielone suite | `npm test`, `npm run lint`, `npm run build` |

## Implementation Hints

- `derive.ts` to sedno: `externalTierCap` (C1/C2→1, C3→2, C4→3) trzyma poziomy
  czyste — C2 nie brodzi w cudzych komponentach; jednoprzebiegowe odkrywanie
  sąsiadów (bez transitive closure) = „bezpośredni sąsiedzi".
- `icepanel_model` to jeden wiersz na projekt (1:1); `icepanel_views` mają
  `focus_id`/`level` jako KOLUMNY (nawigacja bez wczytywania układu), a dokument
  układu nosi je tylko jako lustro (PATCH synchronizuje oba).
- Wspólny stos Undo/Redo dla modelu i widoku: wpis historii pamięta `doc`.
- Szablony mają trwałe id elementów (`ecommerce_system`…), bo plany widoków
  odwołują się do nich fokusem.
