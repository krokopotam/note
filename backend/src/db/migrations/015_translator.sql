-- Tłumacz: ustawienia konta i ikona na pulpity założone wcześniej.
--
-- Ustawienia to jedna wierszowa tabela 1:1 z kontem — para języków, para
-- „domyślna", kontekst i czy zdjęcie ma być tłumaczone od razu. Nazwa modelu jest
-- tu niepotrzebna: która maszyna żyje zmienia się w ciągu dnia, a o tym mówi
-- endpoint status, nie pamięć.
--
-- Ikona: pulpit jest jedynym wejściem do aplikacji, więc konto poukładane przed
-- tłumaczem nie miałoby czym otworzyć okna. Ten sam zabieg co dla „Czaty" (006) —
-- ikona pod ostatnią inną ikoną i slot na końcu obu pasków. Nowe konto dostaje
-- wszystko z repos/seed.js, które czyta APPS.
--
-- Konta bez własnych ikon są pomijane — te zakłada CLI i dostaje wszystko z seedu.

CREATE TABLE translator_settings (
  user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  source         TEXT NOT NULL DEFAULT 'auto',
  target         TEXT NOT NULL DEFAULT 'en',
  default_source TEXT NOT NULL DEFAULT 'pl',
  default_target TEXT NOT NULL DEFAULT 'en',
  context        TEXT NOT NULL DEFAULT '',
  ocr_auto       INTEGER NOT NULL DEFAULT 1 CHECK (ocr_auto IN (0, 1)),
  updated_at     TEXT NOT NULL
);

INSERT INTO desktop_items (user_id, kind, name, app_id, parent_id, x, y, created_at)
SELECT u.id, 'app', 'Tłumacz', 'translator', NULL, 0,
       (
         SELECT COALESCE(MAX(d.y), -1) + 1
           FROM desktop_items d
          WHERE d.user_id = u.id AND d.kind = 'app' AND d.parent_id IS NULL
       ),
       '2026-01-01T00:00:00.000Z'
  FROM users u
 WHERE NOT EXISTS (
         SELECT 1 FROM desktop_items d WHERE d.user_id = u.id AND d.app_id = 'translator'
       )
   AND EXISTS (SELECT 1 FROM desktop_items d WHERE d.user_id = u.id);

INSERT INTO favorites (user_id, slot, app_id, position)
SELECT u.id, bar.slot, 'translator',
       (
         SELECT COALESCE(MAX(f.position), -1) + 1
           FROM favorites f
          WHERE f.user_id = u.id AND f.slot = bar.slot
       )
  FROM users u
 CROSS JOIN (SELECT 'dock' AS slot UNION ALL SELECT 'launcher') AS bar
 WHERE EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = u.id AND f.slot = bar.slot)
   AND NOT EXISTS (
         SELECT 1 FROM favorites f
          WHERE f.user_id = u.id AND f.slot = bar.slot AND f.app_id = 'translator'
       );
