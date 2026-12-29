# Bongo Cat Monitor V3 – Bloody Edition

Kot na biurko, który pisze razem z Tobą. Mała płytka ESP32 z ekranem 2,4" pokazuje kota stukającego w klawiaturę, gdy
piszesz, a do tego zegar, tempo pisania i obciążenie komputera. Dane podaje mu aplikacja na komputerze.

To fanowska edycja zbudowana na [Bongo Cat Monitor V2 od Vostok Labs](https://github.com/vostoklabs/bongo_cat_monitorV2).
Sprzęt, pomysł, kot i oryginalne stroje są ich; tam znajdziesz płytkę, obudowę do wydruku i historię projektu.
Ta edycja przerabia aplikację i program kota.

English: [README.md](README.md)

![Aplikacja](docs/screenshots/app-pl.png)

## Co nowego w tej edycji

**Ekran kota**

- Na górze zegar, tempo pisania i rekord dnia, niżej paski procesora, karty graficznej i pamięci z temperaturami.
- Motyw ciemny i jasny. Ciemny został dobrany kamerą skierowaną na prawdziwy ekran: te ekraniki zamieniają prawie
  każdy kolor z domieszką niebieskiego w ten sam jasny błękit, dlatego ściana jest czysto czarna.
- Własne kolory ściany i biurka, z listy albo dowolne.

![Co rysuje program kota](docs/screenshots/cat-screens.png)

**Zwierzaki i stroje**

- Kot w czterech futrach i 22 strojach: oryginalnych i jedenastu nowych.
- Własne stroje: wrzucasz obrazek, dopasowujesz go na kocie i zapisujesz.
- Dwa zwierzaki, które mogą zastąpić kota: smoczek w pięciu kolorach i łoś.

**Pisanie**

- Łapki stukają razem z Twoimi klawiszami. Po pięciu sekundach równego pisania lecą iskry, po dziesięciu kot się uśmiecha.
- Gdy pobijesz swój rekord dnia, kot podskakuje.
- Statystyki: średnie tempo, klawisze, minuty, poprawki, seria dni, rekord wszech czasów i ostatnie siedem dni.
  Aplikacja liczy tylko naciśnięcia i czas. Nigdy nie zapisuje, co piszesz.
- Po wybranym czasie kot chowa łapki, zamyka oczy i chrapie, a ekran może się przyciemnić.

**Aplikacja**

- Nowe okno z żywym podglądem ekranu kota: to, co w nim widzisz, pokazuje kot.
- Temperatury procesora i karty graficznej.
- Program kota aktualizuje się z aplikacji: najpierw powstaje kopia starego, a po wgraniu sprawdzany jest każdy bajt.
  Kota z fabrycznym programem też da się przygotować z aplikacji.
- Sama znajduje kota po podłączeniu, może startować z Windowsem, siedzi przy zegarze.
- Polski i angielski. Język idzie za systemem i da się go zmienić w ustawieniach.

## Jak zacząć

1. Pobierz `Bongo Cat Setup x.y.z.exe` z zakładki Releases tego repozytorium i uruchom.
2. Podłącz kota. Aplikacja go znajdzie.
3. Jeśli aplikacja napisze, że kot ma starszy program, kliknij **Zaktualizuj kota** i idź za oknem. Gdy poprosi,
   przytrzymaj na płytce **BOOT**, krótko naciśnij **RESET** i puść BOOT.

Instalator nie jest podpisany, więc Windows zapyta, czy go uruchomić. Aplikacja prosi o uprawnienia administratora:
bez nich Windows nie daje jej ani temperatur, ani klawiszy naciskanych w innych programach.

**Temperatura procesora** wymaga jednej z dwóch rzeczy: sterownika [PawnIO](https://pawnio.eu) albo działającego
[HWiNFO](https://www.hwinfo.com) z włączoną pamięcią współdzieloną. Aplikacja ma w sobie oficjalny instalator PawnIO:
gdy brakuje właśnie sterownika, „Więcej ustawień" mówi o tym, a kliknięcie **Zainstaluj sterownik** go uruchamia.
Bez tego kliknięcia nic się nie instaluje, a kot i tak pokazuje całą resztę. Karta graficzna nie potrzebuje niczego
dodatkowego. Od wersji 1.40.0 aplikacja nie ładuje już starego sterownika WinRing0, który ma znaną lukę
bezpieczeństwa (CVE-2020-14979).

Klawiszy słucha sama aplikacja, bez osobnego programu pomocniczego. Gdyby mimo to przeszkodził antywirus, kot
przestaje stukać, a okno aplikacji mówi o tym i daje przycisk do ponownego sprawdzenia.

Rozwijane i sprawdzane tylko na Windows 10 i 11. Ustawienia budowania dla macOS i Linuksa zostały z oryginalnego
projektu i nie były próbowane z tą edycją.

## Budowanie samemu

Opis po angielsku jest w [README.md](README.md#building-it-yourself).

## Licencja i podziękowania

MIT, jak oryginał: [LICENSE.txt](LICENSE.txt). Co pochodzi od innych i na jakich warunkach, opisuje
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Dziękuję Vostok Labs za projekt, na którym to stoi, i temu, kto pierwszy narysował kota bijącego w bongosy.
