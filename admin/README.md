# Editor FMFI návodov

Na `/admin/` sa prihlás cez GitHub a vyber jazyk a návod. Kliknutím upravíš názov, opis, otázku alebo odpoveď.

## Písanie a úpravy

- **Odsek** v hornej lište prepína medzi bežným textom, šiestimi úrovňami nadpisov a blokom kódu. Enter vytvorí odsek, Shift+Enter vloží zalomenie riadka. Tlačidlo ¶ alebo Ctrl+Shift+Enter pridá odsek za celým blokom, aj za tabuľkou či kódom.
- V lište sú aj tučné písmo, kurzíva, prečiarknutie, kód v texte, citácia a zoznamy. Po vložení tabuľky môžeš priamo v bunkách písať a meniť počet riadkov a stĺpcov. Tab a Shift+Tab prepínajú bunky.
- **Odkaz** vložíš cez Ctrl+K. Kliknutím na existujúci odkaz zmeníš text a adresu alebo ho odstrániš. Ako cieľ vyber vlastnú adresu, spoločný odkaz alebo stránku návodov. Stránky sú zoradené podľa jazyka, pričom jazyk otvoreného návodu je prvý.
- **Pravé tlačidlo myši** v texte otvorí ponuku podľa označenia alebo prvku pod kurzorom. Môžeš meniť formátovanie, odkazy, obrázky, spoločné údaje a riadky či stĺpce tabuľky. Vystrihnutie, kopírovanie a prilepenie cez túto ponuku môžu vyžadovať prístup k schránke. Fungujú aj bežné klávesové skratky.
- **Shift+F10** otvorí ponuku z klávesnice. Položku vyber šípkami a potvrď Enterom. Escape ponuku zavrie. Na otvorenie pôvodnej ponuky prehliadača podrž Shift pri kliknutí pravým tlačidlom.
- **Tri bodky** pri otázke alebo texte umožňujú blok presunúť alebo zmazať, prípadne doplniť text či ďalšiu otázku. Na konci návodu sú tlačidlá na pridanie oboch typov blokov.
- **Upraviť zdroj** otvorí celý Markdown aj s hlavičkou alebo zdrojový YAML. Zmeny potvrď cez **Použiť zmeny**. Skontroluj výsledný rozdiel, najmä pri zložitejšom HTML, tabuľkách a vlastných značkách Huga.

## Nové sekcie a stránky

V bočnom menu vyber **Nová sekcia** alebo **Nová stránka**. Zadaj názov, jazyk a nadradenú sekciu. Ak chceš umiestniť obsah priamo na úvod webu, vyber **Hlavná stránka**. Editor navrhne adresu podľa názvu. Pred pokračovaním ju môžeš zmeniť.

Sekcii môžeš doplniť krátky opis a úvod. Zoznam podsekcií a stránok na webe vytvorí Hugo automaticky. Cez **Pridať stránku** pridáš prvý návod do novej sekcie. Ďalšie stránky a vnorené sekcie vytvoríš aj cez bočné menu.

Rozpracované stránky sú v menu označené bodkou. Môžeš medzi nimi prepínať a odoslať ich spoločne. Tlačidlom **Zahodiť** odstrániš aktuálnu novú stránku alebo novú sekciu aj s jej rozpracovanými podstránkami v danom jazyku.

Ikona **Vytvoriť preklad** otvorí kópiu stránky alebo sekcie v zvolenom jazyku. Preklad používa rovnakú cestu s inou jazykovou predponou. Text treba preložiť ručne.

## Spoločné údaje a odkazy

V časti **Spoločné údaje** vyber **Nový údaj**, zvoľ existujúcu skupinu alebo vytvor novú. Zadaj názov latinkou, pokojne aj s diakritikou. Editor vygeneruje kľúč a skontroluje, či už v skupine neexistuje. Pod údajom uvidíš návody, v ktorých sa používa.

Pri nepoužitom údaji môžeš kliknúť na **Odstrániť** a potvrdiť zmazanie. Ak ide o poslednú hodnotu v skupine, odstráni sa aj prázdna skupina. Pri odoslaní server znova skontroluje všetky jazykové verzie návodov.

- **Text** použi napríklad pre miestnosť, sumu alebo IBAN.
- **Dátum** zadaj vo formáte `DD.MM.RRRR` alebo ho vyber v slovenskom kalendári. Kalendár otvoríš ikonou pri poli alebo skratkou Alt + šípka nadol. Šípkami vyber deň a potvrď ho klávesom Enter. Neznámu časť môžeš nahradiť otáznikmi, napríklad `??.9.2026` alebo `??.??.2026`. Ak poznáš mesiac a rok, kalendár sa otvorí rovno na danom mesiaci. Neúplný dátum zostane zachovaný, kým nevyberieš konkrétny deň.
- **Odkaz** obsahuje spoločnú webovú adresu. Jej zmena sa po zlúčení návrhu prejaví vo všetkých návodoch, ktoré ju používajú.

Pri písaní môžeš cez **Vložiť spoločný údaj** vybrať text alebo dátum a cez **Ctrl+K → Spoločný odkaz** vybrať adresu podľa skupiny a názvu. V oboch oknách môžeš vytvoriť aj nový údaj. Do návrhu sa pridajú len nové údaje použité v návode.

**Text odkazu** patrí ku konkrétnemu výskytu v návode. Označ ho ešte pred stlačením Ctrl+K alebo ho napíš priamo v okne. Editor ponúkne texty použité pre rovnaký spoločný odkaz v rovnakom jazyku. Slovenský „harmonogram“ a ukrajinský „розклад“ tak môžu smerovať na rovnaký dokument. Pri prekladaní uprav text odkazu v kópii návodu.

V `data/events.yaml` zostávajú hodnoty textové. Kľúče `datum` a `datum_…` označujú dátumy vo formáte `D.M.RRRR`, `link` a `link_…` webové adresy, ostatné kľúče bežný text.

## Obrázky

Obrázok vlož cez ikonu v lište, zo schránky alebo pretiahnutím do textu. Kliknutím na obrázok zmeníš súbor, adresu alebo alternatívny text. Pred potvrdením skontroluj výslednú veľkosť a rozmery.

- Editor prijíma PNG, JPEG, GIF a WebP do 24 MiB. Statické obrázky spracuje v prehliadači. Dlhšiu stranu obmedzí na 1920 px, zachová pomer strán a priehľadnosť a skúsi WebP s kvalitou 84 %. Ak netreba zmenšiť rozmery a pôvodný súbor je menší, ponechá ho aj s pôvodnými metadátami.
- GIF a animovaný WebP sa pri výbere odošlú službe editora na prevod do animovaného WebP. Limit je 300 snímok a 48 miliónov pixelov spolu. Animované PNG sa ponechá v pôvodnom formáte. Obrázky vložené cez URL zostávajú odkazmi.
- Jeden návrh môže obsahovať najviac 10 nahratých obrázkov s celkovou veľkosťou do 8 MiB po optimalizácii. Do rovnakého commitu ako návod sa uložia iba použité obrázky v `static/uploads/`.

## Odoslanie

Medzi návodmi, sekciami, prekladmi a spoločnými údajmi môžeš prepínať aj počas úprav. Editor označí zmenené položky bodkou. Zmeny spoločných údajov uvidíš aj v rozpísaných návodoch po ich otvorení.

Klikni na **Skontrolovať zmeny**. Uvidíš všetky zmenené súbory vrátane obrázkov. Kliknutím na cestu sa vrátiš k príslušnému textu. Tlačidlom **Zahodiť** vrátiš konkrétny súbor do pôvodného stavu. Uprav názov návrhu a vyber **Vytvoriť pull request**. GitHub vytvorí pod prihláseným účtom commit aj PR do `krtko1/prvaci` na vetvu `master`. Prispievateľ s právom zápisu dostane novú vetvu v tomto repozitári. Pre ostatných sa použije alebo vytvorí osobný fork. Verejný web sa aktualizuje až po zlúčení PR.

Všetky zmeny sa odošlú spoločne v jednom commite. Server pred zápisom skontroluje verzie všetkých upravených súborov. Ak sa niektorý zmenil, návrh zostane otvorený. Rozpracovaný obsah zostáva v pamäti karty prehliadača a po obnovení stránky sa stratí. Pred zatvorením ho môžeš stiahnuť šípkou v hornej lište. Ak návrh obsahuje viac súborov, dostaneš ZIP. Ak sa súbor medzitým zmenil, stiahni úpravy a prenes ich do čerstvej verzie. Ak sa podarí vytvoriť vetvu a zlyhá otvorenie PR, použi ponúknutý odkaz na GitHub.

## Lokálna ukážka

V adresári `admin` použi Bun 1.3.11. Rovnakú verziu používa Docker. Závislosti sú uzamknuté v `bun.lock`.

```sh
bun install --frozen-lockfile
bun run demo
```

Otvor [lokálny editor](http://127.0.0.1:3000/admin/). Ukážka číta miestne súbory a nepovoľuje zápis na GitHub. Po zmene klienta ju spusti znova.

## Nasadenie

1. Pre FMFI návody je v `admin/.env.example` predvyplnené verejné Client ID. V [nastaveniach OAuth aplikácie](https://github.com/settings/developers) skontroluj Homepage URL `https://navody.sluzby.fmph.uniba.sk/admin/` a Redirect URI `https://navody.sluzby.fmph.uniba.sk/admin/auth/callback`.
2. Na serveri pri prvom nasadení skopíruj `admin/.env.example` do `admin/.env` a do `GITHUB_CLIENT_SECRET` doplň Client Secret tej istej aplikácie. Ak používaš vlastnú OAuth aplikáciu, zmeň aj `GITHUB_CLIENT_ID`. Pre inú doménu uprav obe adresy v GitHube aj `ADMIN_ORIGIN` v konfigurácii. Origin je adresa s protokolom bez cesty a koncovej lomky.
3. Spusti `docker compose up -d --build` z koreňa. Existujúci HTTPS proxy nasmeruj na `127.0.0.1:8080`. Verejný web obsluhuje Caddy, ktorý požiadavky pod `/admin/` posiela službe `admin:3000`. Zachovaj celú cestu, query parametre a hlavičku Origin. Pre OAuth callback neloguj query parametre.
4. Otvor `/admin/` a skontroluj prihlásenie. Zmena titulku a kontrola rozdielu nezapisujú nič na GitHub. Zápis nastane až po potvrdení odoslania.

Pri existujúcom webe stačí spustiť iba službu `admin` na spoločnej sieti a nastaviť v aktualizovanom Caddy kontajneri `ADMIN_UPSTREAM=admin:3000`. Bez tejto premennej zostane Caddy čisto statický. Pri samostatnej doméne nasmeruj `/admin/*` na službu a koreň domény presmeruj na `/admin/`. Samotné GitHub Pages nespustia OAuth službu. Existujúci workflow verejného webu ju nenasadzuje.

Mimo Dockeru spusti v `admin` postupne `bun install --frozen-lockfile`, `bun run build` a `bun run start`. Bun načíta konfiguráciu z `.env`. Predvolený port je 3000. Pre lokálny OAuth test použi osobitnú registráciu s originom `http://127.0.0.1:3000` a rovnakými cestami.

## Prístup a prevádzka

- [GitHub OAuth s PKCE](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) používa náhodný jednorazový stav. Server uchováva token v pamäti. Prehliadač dostane iba identifikátor relácie v HttpOnly cookie. Použi jednu inštanciu. Po ôsmich hodinách alebo reštarte sa treba znova prihlásiť.
- [Rozsah public_repo](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) dáva aplikácii oprávnenia aj k iným verejným repozitárom používateľa. Server má pevne určený cieľ, overuje cestu aj verziu súboru a vytvára iba nové vetvy. Prístup aplikácie možno odvolať v [nastaveniach účtu](https://github.com/settings/applications).
- Na spoločnej doméne je verejný obsah súčasťou rovnakej bezpečnostnej hranice ako editor. Hugo má povolené surové HTML. Pred zlúčením skontroluj najmä HTML, skripty a odkazy. Pre silnejšie oddelenie použi samostatnú doménu.
- Aplikácia nepoužíva databázu. Pri štarte načíta návody z GitHubu po prvom prihlásení a uchováva obsah súborov podľa SHA. Editor zachováva nezmenené časti súborov. V upravenej časti môže zjednotiť zápis formátovania či zoznamov.

## Overenie

V adresári `admin` po inštalácii závislostí spusti nasledujúce príkazy.

```sh
bun run test
bun x --bun playwright install chromium --only-shell
bun run test:ui
```

Bun spúšťa server aj Playwright. Testy používajú lokálne návody a simulované odpovede GitHubu. Nezakladajú skutočné vetvy ani PR.
