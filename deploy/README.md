# Wdrożenie note.wincyj.pl

Serwer: `10.8.0.1` (`ssh ubuntu@10.8.0.1`), aplikacja w `/home/ubuntu/src/note`,
backend na `127.0.0.1:8120`, nginx + certyfikat letsencrypt.

**Konta pilnuje aplikacja**, nie nginx: każdy, kto wejdzie na `https://note.wincyj.pl`,
może założyć konto (login + hasło dwa razy). Podstawowe hasło nginx-a, które tu było
wcześniej (`test` / `milka`), zostało wyłączone — stałoby przed ekranem logowania i
odcinałoby nowych użytkowników od rejestracji. Plik `/etc/nginx/note.wincyj.pl.htpasswd`
pozostał na dysku, ale nic go już nie używa.

## Kiedy VPN stoi

`10.8.0.1` jest za WireGuardem. Ten sam serwer słucha SSH na publicznym adresie, więc
można podmienić hosta: `HOST_SSH=ubuntu@57.129.68.45 ./deploy/push.sh`.

## Wymagania po stronie serwera

Node **22.5+** (backend używa `better-sqlite3`, który dobiera sobie binarium pod wersję Node).
Jeśli go nie ma:

```bash
./deploy/install-node.sh      # oficjalna paczka do /usr/local, niczego nie nadpisuje
```

## Zależność: serwis tłumaczący

Aplikacja „Tłumacz" nie ma własnego backendu — pyta ten sam serwis, na który wskazuje
`trans.wincyj.pl` (`10.8.0.3:8111`, dom za WireGuardem). VPS dochodzi do niego bez basic authu
nginx-a, bo ten stoi tylko przed publicznym adresem. Adres jest w `/etc/default/note.wincyj.pl`
(`TRANSLATOR_URL`), a vhost ma osobne `location /api/translator/` z `proxy_buffering off` i timeoutem
300 s — model pisze dłużej niż 60 s, a bufor zabrałby sens strumieniowi.

Gdy serwisu nie ma (dom spał, tunel padł), okno mówi o tym wprost i reszta pulpitu działa dalej;
`GET /api/translator/status` przez nginx pokazuje to samo co log aplikacji.

```bash
# czy serwis z modelami żyje — z punktu widzenia VPS
ssh ubuntu@10.8.0.1 'curl -s -m 10 http://10.8.0.3:8111/status'
```

## Pierwszy raz

```bash
# na swoim komputerze (testy, build, wysyłka, instalacja serwisu i vhosta HTTP)
./deploy/push.sh

# na serwerze — certyfikat
sudo certbot certonly --webroot -w /var/www/html -d note.wincyj.pl -n

# na serwerze — HTTPS + vhost
/home/ubuntu/src/note/deploy/install-https.sh

# na serwerze — przejęcie danych, które powstały przed kontami
npm run cli -- set-password wincyj <hasło>
```

Migracja `002_users.sql` przy pierwszym starcie tworzy tabele `users` i `sessions` oraz
przypisuje wszystkie istniejące wcześniejsze dane do konta `wincyj` (zablokowanego, aż
ktoś ustawi mu hasło przez `npm run cli`). Nic nie jest usuwane ani przenoszone inaczej.

## Kolejne wersje

```bash
./deploy/push.sh                       # testy → lint → build → rsync → install.sh
ssh ubuntu@10.8.0.1 'sudo systemctl restart note.wincyj.pl.service'   # restart i migracje
```

Na serwerze, gdzie aplikacja już stoi, `install.sh` **celowo zatrzymuje się** na sprawdzeniu
portu: `8120` trzyma działający serwis, więc skrypt kończy pracę przed kopiowaniem plików
systemd i nginx. To nie jest błąd wdrożenia — pliki są wtedy wysłane, a wystarcza restart,
przy którym `openDb` nakłada migracje. Przed restartem, który niesie migrację ruszającą dane,
robi się kopia `VACUUM INTO` plus `PRAGMA integrity_check` (patrz niżej).

`rsync --delete` **nie** dotyka `data/` ani `node_modules` po stronie serwera — pliki
wykluczone są chronione przed usunięciem. Baza (`data/note.db`) przeżywa każde wdrożenie.

Kopię bazy robi się bez `sqlite3` na serwerie (go tam nie ma) — skrypt w drzewie aplikacji,
żeby `require('better-sqlite3')` zadziałał, i jako `.cjs`, bo pakiet jest `"type": "module"`:

```bash
cat > /tmp/kopia.js <<'JS'
const Database = require('better-sqlite3');
const db = new Database('data/note.db', { readonly: true });
db.prepare('VACUUM INTO ?').run(process.argv[2]);
db.close();
console.log(new Database(process.argv[2], { readonly: true })
  .prepare('PRAGMA integrity_check').get());
JS
scp /tmp/kopia.js ubuntu@10.8.0.1:/home/ubuntu/src/note/backend/kopia-tmp.cjs
ssh ubuntu@10.8.0.1 "cd /home/ubuntu/src/note && node backend/kopia-tmp.cjs /home/ubuntu/backups/note-\$(date +%FT%H-%M-%S).db; rm backend/kopia-tmp.cjs"
```

## Co jest gdzie

| Rzecz | Ścieżka |
|---|---|
| aplikacja | `/home/ubuntu/src/note` |
| baza SQLite | `/home/ubuntu/src/note/data/note.db` |
| serwis | `/etc/systemd/system/note.wincyj.pl.service` |
| zmienne środowiskowe | `/etc/default/note.wincyj.pl` |
| logi aplikacji | `/var/log/note/app.log` |
| vhost nginx | `/etc/nginx/sites-available/note.wincyj.pl` |
| konta i sesje | tabele `users` / `sessions` w `data/note.db` |

## Diagnostyka

```bash
ssh ubuntu@10.8.0.1
sudo systemctl status note.wincyj.pl.service
tail -50 /var/log/note/app.log
sudo tail -50 /var/log/nginx/note.error.log
curl -s http://127.0.0.1:8120/api/health     # pomijając nginx
sudo nginx -t

# w awaryjnym razie: konto do logowania
npm run cli -- list
npm run cli -- set-password ala <hasło>
npm run cli -- remove ala        # usunięcie konta razem z jego danymi
```

Test przez curl wymaga ciasteczka: `curl -c /tmp/jar -X POST -H 'Content-Type: application/json' -d '{"username":"ala","password":"..."}' https://note.wincyj.pl/api/auth/login`,
potem `curl -b /tmp/jar https://note.wincyj.pl/api/notes`.

## Kopia zapasowa bazy

Baza jest jednym plikiem, więc kopią jest jego skopiowanie. Żeby nie ściąć połowy
wpisów żyjących w WAL, zrzut robi się przez SQLite (CLI nie jest potrzebne — używamy
modułu, który i tak ma aplikacja):

```bash
ssh ubuntu@10.8.0.1 'cd /home/ubuntu/src/note && node -e "
  const db = require(\"better-sqlite3\")(\"data/note.db\");
  db.backup(\"/home/ubuntu/note-backup.db\").then(() => console.log(\"zrobione\"));
"'
```

## Co zmienia na serwerze

Wyłącznie własne pliki: nowa jednostka systemd, nowy `/etc/default/...`, nowy katalog logów,
nowy vhost. Wspólny `/etc/nginx/nginx.conf` ani cudze vhosty nie są ruszane.
`install.sh` dodatkowo sprawdza, czy port `8120` jest wolny, zanim cokolwiek zainstaluje —
na już postawionej maszynie ten warunek zatrzymuje skrypt i dokładnie o to chodzi (patrz
„Kolejne wersje").
