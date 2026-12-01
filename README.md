# Kotova – vuorosuunnittelun minidemo

Selaimessa toimiva minidemo siivousyrityksen työnjohdolle. Työnjohtaja sijoittaa tilaukset vuoroiksi kalenteriin, ja kun työntekijä sairastuu, sovellus näyttää, mitkä vuorot jäävät ilman tekijää, ja ehdottaa niihin vapaat korvaajat.

- **Demo:** https://kotovapp.github.io/
- **Lähdekoodi:** https://github.com/kotovapp/kotovapp.github.io
- **Tunnukset:** ei tarvita. Demo avautuu suoraan.

Kaikki tiedot ovat kuvitteellisia. Demo tallentaa tiedot vain käyttäjän omaan selaimeen, joten jokainen kokeilija saa oman ympäristönsä eikä kenenkään muutokset näy muille. Vasemman alakulman **↺ Palauta esimerkkidata** palauttaa demon alkutilaan.

---

## Kokeile näin (n. 3 minuuttia)

1. **Kalenteri.** Viikkonäkymässä on kuluvan ja seuraavan viikon esimerkkivuorot. Oranssi kortti on avoin vuoro, jolla ei ole tekijää. Sivupalkin Kalenteri-kohdan numero kertoo, montako tulevaa avointa vuoroa on.
2. **Tilauksesta vuoroksi.** Avaa *Tilaukset*, valitse *Sijoita kalenteriin*, valitse työntekijä ja tallenna. Työntekijävalikko kertoo jo valmiiksi, jos jollakulla on päällekkäinen vuoro.
3. **Raahaa ja venytä.** Siirrä vuoroa raahaamalla toiseen päivään tai kellonaikaan. Muuta kestoa vetämällä kortin ylä- tai alareunasta. Jos siirto tekisi työntekijälle päällekkäisen vuoron, sovellus estää sen.
4. **Poikkeustilanne: sairastuminen.** Avaa *Työntekijät* ja vaihda esimerkiksi Aino Lehtisen tilaksi *Sairas*.
   - Sovellus listaa hänen tulevat vuoronsa. Seuraavan 7 päivän vuorot on valittu valmiiksi.
   - *Avaa valitut ja etsi korvaajat* avaa vuorot ja näyttää korvaajaehdotukset vuoro kerrallaan (*Vuoro 1 / 3*). Ehdotuksissa on vain aktiivisia työntekijöitä, joilla ei ole päällekkäistä vuoroa, ja vähiten kuormitettu on ensimmäisenä.
   - Jos korvaajaa ei löydy, vuoro jää avoimeksi ja näkyy kalenterissa oranssina.
5. **Avoimen vuoron täyttäminen myöhemmin.** Klikkaa oranssia vuoroa kalenterissa ja valitse *Etsi korvaaja*. Jos ohitit poissaoloikkunan, sairaan työntekijän vuorot näkyvät kalenterissa punaisina, ja niiden tiedoista löytyy sama painike.
6. **Raportti.** *Vie viikko CSV* lataa näkyvän viikon vuorot tiedostona, joka avautuu suoraan Exceliin.

---

## Käynnistys omalla koneella

Sovellus on pelkkää HTML:ää, CSS:ää ja JavaScriptiä ilman riippuvuuksia tai käännösvaihetta. ES-moduulit vaativat kuitenkin paikallisen palvelimen, koska ne eivät toimi suoraan `file://`-osoitteesta.

```bash
git clone https://github.com/kotovapp/kotovapp.github.io.git
cd kotovapp.github.io

python3 -m http.server 8000      # tai: npx serve .
# avaa http://localhost:8000
```

### Testit

Vaatii Node.js 18 tai uudemman. Ulkoisia paketteja ei tarvita, koska testit käyttävät Noden sisäänrakennettua testiajuria.

```bash
npm test        # = node --test
```

---

## Ratkaistu ongelma

Siivousyrityksen työnjohdon arjessa toistuu kaksi tilannetta:

1. **Uusi tilaus pitää saada kalenteriin** niin, ettei kenellekään tule päällekkäisiä vuoroja.
2. **Työntekijä ilmoittaa aamulla olevansa sairas.** Työnjohtajan pitää selvittää nopeasti, mitkä keikat jäävät ilman tekijää, kuka ehtii hoitaa ne ja ettei kukaan ylikuormitu.

Toinen tilanne on se, jossa virheitä syntyy helposti, koska se tehdään kiireessä ja usein puhelimessa. Demon pääpaino on siksi poikkeustilanteessa. Sovellus nostaa esiin kaikki tilanteeseen liittyvät vuorot, rajaa ehdokkaat automaattisesti ja käy vuorot läpi yksi kerrallaan, jotta mikään ei jää huomaamatta.

## Tärkeimmät valinnat

| Valinta | Perustelu |
|---|---|
| **Ei kehystä eikä käännösvaihetta** (vanilla JS, ES-moduulit) | Demo on pieni, ja koodi on luettavissa sellaisenaan. GitHub Pages julkaisee sen suoraan. |
| **Vuorologiikka erillään käyttöliittymästä** (`shifts.js`) | Päällekkäisyyksien tarkistus, korvaajien järjestys ja poissaolon vaikutus ovat puhtaita funktioita, joten ne voi testata ilman selainta. |
| **Tallennuskerros abstrahoitu** (`storage.js`) | Käyttöliittymä ei tiedä, tallennetaanko tiedot selaimeen vai Supabaseen. Oikeaan järjestelmään liittäminen koskisi vain tätä kerrosta. |
| **Demo oletuksena selaimen localStorageen** | Arvioijat eivät näe toistensa muutoksia, kukaan ei voi tyhjentää yhteistä tietokantaa, ja demon voi palauttaa alkutilaan yhdellä painalluksella. |
| **Esimerkkidata luodaan suhteessa kuluvaan päivään** | Kalenterissa on aina sisältöä, avasipa demon milloin tahansa. |
| **Poissaolo käsitellään työntekijän tilan kautta** | Sairastuminen koskee ihmistä eikä yksittäistä vuoroa. Kun tila muuttuu, kaikki hänen tulevat vuoronsa käydään läpi kerralla. |
| **Korvaajat järjestetään päivän kuormituksen mukaan** | Yksinkertainen ja ymmärrettävä sääntö: ensin se, jolla on sinä päivänä vähiten tunteja. |
| **Täysin suomenkielinen, päivämäärät pp.kk.vvvv** | Selaimen omat päivämäärä- ja kellonaikakentät näyttävät muodon selaimen kielen mukaan (esim. 11/30/2026, 9:00 AM). Tilalla on oma suomenkielinen päivämäärävalitsin ja 24 tunnin kellonajat. |
| **Kaikki käyttäjän syöte escapetaan ennen näyttämistä** | Estää HTML:n tai skriptien upottamisen esimerkiksi kohteen nimeen. |

## Rakenne

```
index.html          Näkymät ja modaali-ikkunat
css/style.css       Yleinen ulkoasu, lomakkeet, työntekijät, tilaukset
css/calendar.css    Kalenteri ja päivämäärävalitsin
js/app.js           Sovelluksen tila, tapahtumat ja työnkulut
js/calendar.js      Viikko- ja kuukausinäkymä, raahaus ja venytys
js/shifts.js        Vuorologiikka (puhtaat funktiot, testattu)
js/datepicker.js    Suomalainen päivämäärä- ja aikamuotoilu sekä valitsin
js/storage.js       Tallennuskerros (localStorage / Supabase)
js/api.js           Supabase REST -kutsut
js/demoData.js      Kuvitteellinen esimerkkidata
js/config.js        Tallennustilan valinta
tests/              Yksikkötestit (node --test)
```

## Supabase-tila (valinnainen)

Sovellus osaa tallentaa tiedot myös Supabaseen REST-rajapinnan kautta. Tila otetaan käyttöön lisäämällä osoitteeseen `?tila=supabase`, esimerkiksi `http://localhost:8000/?tila=supabase`. Projekti on erillinen demoympäristö, jossa ei ole oikeita tietoja. Jos palvelimeen ei saada yhteyttä, sovellus käyttää selaimeen tallennettua välimuistia.

Taulut:

```sql
create table employees (
  id text primary key,
  name text not null,
  initials text,
  active boolean default true
);

create table shifts (
  id text primary key,
  employee_id text references employees(id) on delete set null,
  site text not null,
  date date not null,
  start_time time not null,
  end_time time not null,
  type text not null,           -- home | office | move
  status text default 'scheduled' -- scheduled | open
);

create table orders (
  id text primary key,
  site text not null,
  preferred_date date not null,
  preferred_start time not null,
  preferred_end time not null,
  type text not null,
  note text
);
```

## Testaus

- **Yksikkötestit (13 kpl, `npm test`):** päällekkäisyyksien tunnistus (myös peräkkäiset vuorot, muokattava vuoro itse ja yön yli jatkuvat vuorot), vapaiden työntekijöiden rajaus, korvaajien järjestys, poissaolon vaikuttamien vuorojen haku, CSV-muoto sekä päivämäärien ja kellonaikojen tulkinta (esim. `1.12.26`, `930`, virheellinen `31.2.2026`).
- **Selaintestaus (Chrome, Playwright-skriptit):** ajettu koko poissaolotyönkulku, avoimen vuoron täyttäminen, tilauksen sijoittaminen, vuoron raahaus toiseen päivään ja kellonaikaan, keston venytys, päällekkäisen siirron estyminen, kuukausinäkymä, tietojen säilyminen sivun uudelleenlatauksessa, esimerkkidatan palautus, CSV-lataus ja HTML:n upotusyritys kohteen nimessä. Testattu myös englanninkielisillä selainasetuksilla, jotta päivämäärät ja kellonajat pysyvät suomalaisessa muodossa.
- **Ulkoasu:** tarkistettu kuvakaappauksista työpöytä- ja kapealla mobiilileveydellä.

## Keskeneräistä ja jatkokehitysideat

- **Ei kirjautumista eikä käyttöoikeuksia.** Supabase-tilassa kaikki käyttävät samaa tietokantaa julkisella avaimella. Oikeassa käytössä tarvittaisiin Supabase Auth ja rivitason käyttöoikeudet (RLS).
- **Supabase-tilassa työntekijän tila (sairas/poissa) tallentuu vain selaimeen**, koska taulussa on vain `active`-kenttä. Poissaolot kannattaisi mallintaa omana taulunaan (alku- ja loppupäivä), jolloin sovellus avaisi vain poissaolon aikaiset vuorot.
- **Samanaikaiset muokkaukset:** Supabase-tilassa viimeisin tallennus voittaa. Tähän tarvittaisiin versiointi tai reaaliaikainen päivitys (Supabase Realtime).
- **Korvaajaehdotukset** eivät huomioi matkoja kohteiden välillä, osaamista (esim. muuttosiivous), asiakkaan toivomaa tuttua siivoojaa eikä viikkotuntirajoja. Nämä olisivat seuraavat lisättävät säännöt.
- **Työntekijän ilmoittaminen** (tekstiviesti tai sähköposti korvaajalle) puuttuu. Se olisi luonteva integraatio- ja automaatiokohde.
- Raahaus ja venytys on tehty ensisijaisesti hiirelle. Niitä ei ole testattu kosketusnäytöllä.

## Tekoälytyökalujen käyttö

Kehityksessä käytettiin tekoälyavustajaa koodin kirjoittamisen ja siistimisen tukena. Logiikka on varmistettu yksikkötesteillä, ja työnkulut on käyty läpi selaimessa.
