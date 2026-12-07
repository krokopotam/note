-- Zamykanie rozmowy: znika z listy u tego, kto ją zamknął — i tylko u niego.
--
-- Znacznik siedzi na członkostwie, nie na rozmowie. „Nie chcę jej widzieć" jest
-- zdaniem o jednej osobie, a nie o wątku: drugi człowiek nadal ma rozmowę, jej
-- historię i swoje nieprzeczytane. Kasowanie wiersza członkostwa byłoby czymś
-- innym (wypisanie się) i zgubiłoby czyjś `last_read_at`.
--
-- NULL znaczy „widoczna". Rozmowa wraca sama w dwóch momentach: kiedy ktoś w niej
-- napisze (`sendMessage`) i kiedy jej właściciel sam o nią poprosi
-- (`startConversation`) — patrz repo/chat.js.

ALTER TABLE conversation_members ADD COLUMN hidden_at TEXT;
