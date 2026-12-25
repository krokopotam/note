-- Orientacja szachownicy dla konkretnej partii/pozycji (white = białe u dołu).
-- Wpisy sprzed migracji zachowują białe u dołu.

ALTER TABLE games ADD COLUMN board_orientation TEXT NOT NULL DEFAULT 'white'
  CHECK (board_orientation IN ('white', 'black'));
