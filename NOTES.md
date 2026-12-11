# Note de proiect — decizii, status, context tehnic

Acest fișier e memorie externă pentru proiect: decizii importante, ce s-a construit
deja, și de ce s-au ales anumite soluții. Scopul e ca informația să supraviețuiască
chiar dacă o conversație cu Claude se pierde sau se rezumă. Se actualizează pe măsură
ce apar decizii noi — nu e nevoie să reconstruim contextul din memorie de fiecare dată.

Ultima actualizare: 2026-09-30.

---

## 1. Status general

Aplicația e construită și în producție:
- Cod sursă: repo pe GitHub (legat la contul GitHub al lui Radu).
- Găzduire/deploy: Vercel (plan Hobby), auto-deploy la fiecare push pe branch-ul `main`.
- URL live: https://rulouridegazon.vercel.app/
- Bază de date + autentificare + storage: Supabase (proiect `oyxnjyvproazqhyfgyet`).

Fluxul de cod: se editează local → `git add` / `git commit` / `git push` (din Terminal,
pe Mac-ul lui Radu, nu din sandbox-ul Claude) → GitHub primește codul → Vercel detectează
push-ul și rebuild-uiește automat site-ul live. Variabilele de mediu (cheile Supabase)
sunt setate direct în Vercel → Settings → Environment Variables, nu în cod.

## 2. Module implementate (toate cele 17 task-uri inițiale — completate)

- Login clasic + logout; redirect automat: admin_ferma → direct pe tarlaua fermei lui;
  admin_central → dashboard cu toate fermele.
- Hartă interactivă per fermă: **satelit real (Leaflet + Esri World Imagery)**, parcele
  desenate ca poligoane cu coordonate GPS reale, click-abile direct pe hartă (vezi
  secțiunea 5b — schimbat 2026-08-22, înlocuiește imaginea statică încărcată manual).
- Panou parcelă: descriere (nume, tip gazon, suprafață — editabile doar de admin central),
  istoric operațiuni, formular de înregistrare operațiune nouă.
- 6 tipuri de operațiuni: Udat, Tuns, Aspirat, Tratamente foliare, Fertilizare solidă,
  Recoltare. Ore de lucru: număr întreg, 0–8. La Tratamente foliare și Fertilizare
  solidă se înregistrează substanțe + cantități, iar stocul scade automat.
- Ecran `/substante`: stoc curent per substanță.
- Ecran `/utilizatori` (admin central): creare conturi noi (email, parolă, rol, fermă)
  direct din aplicație, fără SQL manual — printr-o Edge Function securizată.
- Restricții de editare (hartă, poligoane, descriere parcelă) impuse **la nivel de bază
  de date** (trigger + RLS), nu doar ascunse în interfață — deci nu pot fi ocolite din
  afara aplicației.
- Aplicație responsive pe mobil pentru fluxul de teren (login → tarla → parcelă →
  operațiune), gândită să fie utilizabilă de pe telefon, dintr-un utilaj agricol în
  mișcare: butoane mari, un singur ecran, fără zoom accidental pe iOS.
- Link „Tracking" în meniu (doar admin central) → deschide serverul Traccar extern
  într-un tab nou (http://135.181.45.175/). Nu e integrat ca iframe — problemă de
  cookie-uri/sesiune cross-origin, decizie: link extern e suficient pentru acum.

## 3. Convenții de denumire — atenție, eticheta din interfață ≠ valoarea din bază de date

Ca să nu trebuiască migrare de date la fiecare schimbare de denumire, valorile din
baza de date au rămas neschimbate, doar eticheta afișată în interfață s-a schimbat:

| Valoare în bază de date   | Etichetă afișată în aplicație |
|---------------------------|-------------------------------|
| `Suprainsamantare`        | **Tratamente foliare**        |
| `Fertilizare/Tratamente`  | **Fertilizare solidă**        |

Definite în `lib/operatiuniTypes.ts` (`LABEL_OPERATIUNE`). Dacă se mai cere o
redenumire, se schimbă doar acolo — nu în baza de date.

## 4. Decizii cheie de arhitectură

- **De ce toate paginile sunt „client components" (`'use client'`)**: paginile citesc
  date din Supabase folosind sesiunea browserului (utilizatorul logat). Dacă am fi
  folosit Server Components, cererile ar fi mers fără sesiunea utilizatorului și
  regulile de securitate (RLS) ar fi blocat accesul la date. Deci fetch-ul de date se
  face din browser, nu pe server.
- **Coordonate poligoane parcele**: stocate ca fracții 0–1 (nu pixeli), independente de
  rezoluția imaginii. Așa funcționează corect indiferent cât de mare/mică e imaginea
  hărții încărcate.
- **Securitate la nivel de bază de date**: orice restricție importantă (cine poate edita
  harta, poligoanele, descrierea parcelei) e impusă prin trigger-e SQL / RLS în Supabase,
  nu doar ascunsă în interfață. Cerință explicită: chiar dacă cineva ocolește aplicația
  și lovește direct API-ul Supabase, restricțiile tot se aplică.

## 5. Hardware GPS / combustibil — decizii

### Pilot monitorizare combustibil (utilaje agricole) — LIVE (2026-08-18)
- **Tracker GPS**: Teltonika FMC125 (LTE, dual-SIM, RS232 **și** RS485, fuel monitoring,
  acumulator back-up inclus în cutie).
- **Senzor combustibil (pilot)**: Technoton DUT-E 232 (senzor digital RS232, capacitiv, 1%
  precizie). Link produs: https://e-shop.jv-technoton.com/product/dut-e-232/
- **Interfață configurare senzor**: SK DUT-E (nu S6 SK — acela e pentru altă linie de
  produse, cu conector SC). Link: https://e-shop.jv-technoton.com/product/sk-dut-e/
  Necesită Service DUT-E software v6+ (v3.26 nu se conectează la unitățile noastre).
- Pilot montat pe utilajul din Săbăreni (IMEI 862272083141426), funcțional end-to-end:
  FMC125 (RS232 → mod LLS, Operand Monitoring) → Traccar → atribut **`io201`** →
  Edge Function `sync-traccar-fuel` (cron la 15 min) → tabela `combustibil_citiri`.
  Confirmat cu date reale în producție.
- Server Traccar (self-hosted): http://135.181.45.175/. Dispozitivele se identifică în
  Traccar după IMEI (câmpul „Identifier").
- **Important**: `io201` e valoarea BRUTĂ a senzorului („kvants"), nu litri. Devine litri
  reali abia după calibrarea DUT-E pe rezervorul real (Service DUT-E → tabel de tarare +
  „Output message” = „Volume of fuel (L)”). În aplicație, coloana „Combustibil” din
  `/utilaje` trece automat de la afișare brută la litri reali în momentul în care se
  completează `utilaje.tanc_capacitate_litri` pentru utilajul respectiv — fără cod nou.
- Conector fizic: unitatea DUT-E fizică are conector rotund cu 5 pini (generație mai
  veche); cablurile din kitul SK DUT-E pentru 232/485/KLIN au conector oval cu 6 pini
  (generație nouă) — nu se potrivesc mecanic. Doar cablul „CAN” are conector rotund, dar
  cablajul lui intern nu duce semnalele 232R/232T. Soluție folosită: cablare directă pe
  firele libere ale senzorului (portocaliu/maro/albastru/alb/negru), conform fișei tehnice
  oficiale a senzorului (nu manualul generic, care are o eroare de culoare pe firul TX).

### Extindere la toată flota (36 de utilaje, recensământ 2026-08-18)
- 36 de utilaje în total, din care **8 cu rezervor dublu** (rezervoare interconectate
  între ele — vase comunicante; doar unul are acces de umplere, celălalt e complet închis)
  și 28 cu un singur rezervor.
- **Decizie: 1 sondă per utilaj, chiar și la cele cu rezervor dublu — dar de revizuit
  dacă apar anomalii.** Rezervoarele interconectate se echilibrează suficient de repede
  încât o sondă montată în rezervorul cu acces la umplere (singurul unde se poate fizic
  introduce proba) ar trebui să reflecte corect nivelul total al sistemului —
  consumul/furtul din oricare parte scade nivelul combinat, nu doar local. Rămâne un risc
  mecanic (înfundarea/blocarea tubului de interconectare, nedetectabilă direct din
  citire). **Decizia nu e definitivă**: după montaj, dacă citirile de la utilajele cu
  rezervor dublu arată anomalii (salturi neexplicate, valori care nu se potrivesc cu
  alimentările/consumul real), se decide separat, per caz, instalarea unei a doua sonde.
  FMC125 are deja portul RS485 necesar pentru asta (suportă multi-drop, până la 5 sonde),
  deci upgrade-ul ulterior nu necesită schimbarea trackerului.
- **Standardizare senzor: DUT-E 485** (nu 232) pentru toate instalările noi — decizie
  luată din considerente de **consecvență** (nu de necesitate imediată — cu 1 sondă/utilaj
  nu e nevoie de multi-drop acum), pentru că nu există diferență de preț față de 232, iar
  RS485 e mai rezistent la interferențe electrice (semnal diferențial, relevant lângă
  motor/alternator). Link: https://e-shop.jv-technoton.com/product/dut-e-485/. Pilotul
  (Săbăreni) rămâne pe DUT-E 232 — deja montat și funcțional, nu se schimbă.
- FMC125 are oricum ambele porturi, RS232 și RS485 — alegerea senzorului 232 vs. 485 e
  independentă de tracker, doar de tipul de cablare/interfață dorit.
- **Listă de comandă rămasă** (pilotul, 1x FMC125 + 1x DUT-E 232, e deja acoperit):
  - 35x Teltonika FMC125.
  - 35x DUT-E 485 (1 per utilaj, inclusiv cele cu rezervor dublu).
  - SK DUT-E (kitul de configurare) deja deținut, reutilizabil pentru toate sondele — de
    luat în calcul un al doilea kit doar dacă se configurează sonde în paralel, în locații
    diferite.
- Pas rămas: pe măsură ce vine hardware-ul, se montează și se populează
  `utilaje.traccar_device_id` (IMEI) pentru fiecare utilaj în tabela `utilaje`.

### Rezervor central pe fermă (2026-08-21)
Cerință: fiecare fermă are un rezervor mare de motorină; admin central introduce în
aplicație capacitatea rezervorului și cantitatea la fiecare realimentare de la furnizor;
aplicația scade automat consumul zilnic al utilajelor fermei și afișează cât a mai rămas.

- **Schema** (`supabase/schema-rezervor-central.sql`, aplicată): `ferme` capătă
  `rezervor_capacitate_litri`, `rezervor_nivel_initial_litri`, `rezervor_nivel_initial_data`.
  Tabel nou `rezervor_alimentari` (ferma_id, data_ora, cantitate_litri, note, user_id),
  RLS: admin_central vede/adaugă/șterge tot, admin_ferma vede doar fermei sale.
- **Model de calcul** (simplificare asumată, de validat cu date reale — vezi comentarii în
  cod): `nivel_curent = nivel_initial + Σ(alimentări rezervor central) − Σ(consum utilaje
  calibrate ale fermei, din combustibil_citiri, toate scăderile inclusiv cele „suspecte”)`,
  calculat de la `nivel_initial_data` încoace. Se scade CONSUMUL (arderea de motor), nu
  evenimentele de realimentare individuală a utilajelor — presupunerea e că pe termen
  mediu se echilibrează. Dacă valorile nu se potrivesc cu realitatea pe teren, de
  reconsiderat modelul.
- **Edge Function** `get-rezervor-central` (deployată, verify_jwt: true, admin_central
  only) — calculează situația per fermă.
- **Pagină** `/rezervor-central` (admin_central only, link în nav „Rezervor central”):
  tabel cu capacitate/nivel curent/%/ultima alimentare, avertizare vizuală când nivelul
  scade sub 15%, formular de configurare inițială per fermă (capacitate + nivel curent
  acum → scrie direct în `ferme` via RLS), formular de înregistrare alimentare nouă (scrie
  direct în `rezervor_alimentari` via RLS), istoric alimentări expandabil per fermă.
- Fără Edge Function pentru scriere — `ferme` are deja politică UPDATE pentru admin_central,
  iar `rezervor_alimentari` are politică INSERT pentru admin_central, deci scrierile merg
  direct din frontend (`supabase-js`), protejate de RLS.
- **Pas rămas**: admin central trebuie să configureze inițial fiecare fermă (capacitate +
  nivel curent la o dată de referință) din pagina `/rezervor-central` înainte ca datele să
  apară calculate.

### 5b. Hartă parcele: trecere de la imagine statică la satelit real (2026-08-22)
Motiv: pentru a putea în viitor asocia traseul GPS al utilajelor cu parcela pe care se
aflau (point-in-polygon, vezi mai jos), poligoanele parcelelor trebuie coordonate GPS
reale, nu coordonate relative la o imagine încărcată manual.

- `components/FarmMap.tsx` rescris: hartă Leaflet cu toggle Stradă/Satelit (Esri World
  Imagery, la fel ca `/utilaje`), desenare poligoane prin click direct pe hartă
  (coordonate GPS reale, stocate tot ca GeoJSON Polygon în `parcele.poligon_harta`, dar
  acum `[lon, lat]` în loc de fracții 0..1 pe imagine).
- `ferme` are coloane noi: `centru_lat`, `centru_lon`, `centru_zoom` — centrul implicit
  al hărții per fermă. Admin central navighează o singură dată pe satelit până la fermă
  și apasă „📍 Setează ca centru implicit"; fără el, harta se deschide pe centrul
  aproximativ al României la zoom mic.
- `lib/parcelaTypes.ts`: `polygonLatLngs()` filtrează automat orice poligon cu coordonate
  în afara bounding-box-ului României — protecție împotriva poligoanelor vechi (format
  pixeli 0..1) afișate greșit ca GPS.
- Săbăreni (F5, ferma pilot) are acum 9 parcele (A1-A9) în `parcele`, gata de desenat pe
  satelit — A1-A3 aveau deja tip_gazon/suprafață din datele vechi, A4-A9 sunt goale (de
  completat din „Editează descrierea" după desenare). Pilotul FMC125 e deja pe această
  fermă (`utilaje.ferma_id` corect din instalarea inițială).

### 5c. Imagine suprapusă calibrată (2026-08-22)
Motiv: satelitul de bază (Esri) și Mapbox Satellite au fost verificate manual de Radu pe
zona Săbăreni — ambele cu imagine veche. Google Earth are imagine mult mai recentă
(sub 1 an) pe multe zone, dar nu poate fi folosit ca strat de tile-uri (necesită cont
Google Cloud cu card + API separat, vezi discuția de mai sus) — soluție aleasă: upload
manual al unui screenshot din Google Earth, suprapus și ancorat pe harta reală.

- `components/RotatedImageOverlay.tsx` (nou): poziționează o imagine peste harta Leaflet
  printr-o transformare afină calculată din 3 puncte GPS (colț stânga-sus, dreapta-sus,
  stânga-jos) — nu e un plugin extern, e calculat direct (matrice CSS `matrix(a,b,c,d,e,f)`
  aplicată pe element, recalculată la fiecare pan/zoom via `map.latLngToLayerPoint`).
- `ferme` are coloane noi: `imagine_colt_ss_lat/lon`, `imagine_colt_ds_lat/lon`,
  `imagine_colt_sj_lat/lon`. URL-ul imaginii refolosește `ferme.harta_url` (coloana veche,
  reactivată cu sens nou).
- Flux în `FarmMap.tsx` (admin central): „Adaugă imagine suprapusă" → upload în bucket-ul
  existent `harti-ferme` → mod calibrare (3 click-uri pe hartă, unul per colț, cu imaginea
  afișată alături ca referință vizuală) → „Salvează calibrarea" scrie URL + 3 puncte
  împreună într-un singur update (evită stări intermediare cu imagine nouă + colțuri
  vechi). „Recalibrează" și „Șterge imaginea" disponibile oricând.
- Control pentru toți utilizatorii (nu doar admin central) odată calibrată: transparență
  (slider) + arată/ascunde — util să compari overlay-ul cu satelitul de bază. Nu se
  persistă (revine la valorile implicite la reîncărcare — nu am considerat necesar mai
  mult pentru MVP).
- Poligoanele parcelelor rămân desenate independent, în coordonate GPS reale pe harta de
  bază — imaginea suprapusă e doar referință vizuală, nu afectează stocarea parcelelor.
- **Decizie**: nu s-a mai integrat tokenul Mapbox (Radu a verificat manual — imagine la
  fel de veche ca Esri pe zona fermelor) — rămas neutilizat, poate fi reconsiderat dacă
  Mapbox actualizează imagine pe altă zonă în viitor.

### 5d. Parcele circulare (pivot de irigații) — mod „Cerc" la desenare (2026-08-22)
Parcela 7 de la Săbăreni e perfect rotundă, cu un pivot de irigații în centru. Desenarea
punct-cu-punct pe un poligon neregulat ar fi imprecisă pentru o formă perfect circulară.

- `lib/geo.ts` (nou): `distantaMetri()` (haversine), `destinationPoint()` (punct la
  distanță+azimut dat), `generateCirclePolygon()` (generează un poligon regulat cu 64 de
  colțuri care aproximează un cerc).
- `FarmMap.tsx`: la desenarea unei parcele, toggle „Poligon" / „Cerc (pivot)". În mod
  Cerc: primul click = centru (locul pivotului), al doilea = un punct pe margine (stabilește
  raza, afișată live în metri; click-urile ulterioare ajustează raza). La salvare, cercul e
  convertit într-un poligon obișnuit cu 64 de puncte și scris în `poligon_harta` — **exact
  același format ca poligoanele desenate manual**, deci nimic altceva din aplicație (afișare,
  viitorul point-in-polygon utilaj↔parcelă) nu trebuie să știe că a fost un cerc.
- **Pas manual rămas** (blocat de un clasificator automat de siguranță — operațiune de
  golire în masă a datelor, necesită rulare directă în Supabase, nu prin Claude): rulează
  în Supabase Dashboard → SQL Editor:
  ```sql
  ALTER TABLE public.parcele DISABLE TRIGGER protejeaza_poligon_harta_trigger;
  UPDATE public.parcele SET poligon_harta = NULL WHERE poligon_harta IS NOT NULL;
  ALTER TABLE public.parcele ENABLE TRIGGER protejeaza_poligon_harta_trigger;
  ```
  Golește poligoanele vechi (coordonate pixeli, deja filtrate/ignorate de aplicație, dar
  tot merită curățate din DB). Fără acest pas, aplicația funcționează corect oricum
  (poligoanele vechi sunt ignorate automat), dar parcelele apar ca „fără contur" până se
  redesenează pe satelit — ceea ce oricum trebuie făcut din nou pentru toate parcelele.
- **Idee viitoare (nu implementată încă)**: odată parcelele redesenate pe satelit, se
  poate construi un raport care asociază traseul GPS al fiecărui utilaj (din
  `combustibil_citiri.latitudine/longitudine`, sincronizat la 15 min) cu parcela pe care
  s-a aflat (point-in-polygon) și durata — pentru pre-completare automată a parcelei +
  orelor de lucru la înregistrarea unei operațiuni.

### 5e. Gestiune liberă a parcelelor + zoom limitat la rezoluția imaginii (2026-08-22)
- `FarmMap.tsx`: buton „➕ Adaugă parcelă nouă" (admin central) — formular nume (obligatoriu)
  + tip gazon/suprafață (opționale), scrie direct în `parcele` (INSERT, RLS deja permite
  admin_central). Numărul și denumirile parcelelor nu mai sunt fixate din seed/SQL — se
  definesc liber din interfață.
- `ParcelaPanel.tsx`: buton „Șterge parcela" (admin central) cu confirmare inline. Nou:
  politică RLS DELETE pentru admin_central pe `parcele` (nu exista înainte). FK-urile spre
  `operatiuni`/`recoltari` sunt `NO ACTION` — ștergerea unei parcele cu istoric eșuează
  automat la nivel de bază de date; interfața prinde eroarea (cod Postgres `23503`) și
  arată un mesaj clar în loc de eroarea brută SQL.
- Redenumirea rămâne prin „Editează descrierea" (funcționalitate existentă, neschimbată).
- **Zoom maxim = rezoluția reală a imaginii suprapuse**: `lib/geo.ts` →
  `zoomForResolution()`. La încărcarea imaginii calibrate, se calculează metri/pixel din
  distanța reală dintre colțurile calibrate (`distantaMetri`) împărțită la dimensiunea
  naturală a fișierului, apoi zoom-ul Web Mercator corespunzător (clamped 14-22). Aplicat
  cu `map.setMaxZoom()` — peste acel nivel, nici imaginea suprapusă, nici satelitul de bază
  nu mai arată detalii reale, doar pixeli măriți, deci zoom-ul e blocat acolo.

### 5f. Tipuri de gazon editabile din interfață (2026-08-22)
Lista de tipuri de gazon (înainte hardcodată în cod: rustic/sport/în pregătire) e acum un
tabel gestionabil din aplicație, nu mai necesită modificare de cod pentru extindere.

- Tabel nou `tipuri_gazon` (id, nume unic) — `supabase/schema-tipuri-gazon.sql`. Seedat cu
  cele 3 valori vechi, ca să nu se schimbe nimic pentru parcelele existente.
- RLS: oricine autentificat vede lista (necesar pentru dropdown-uri), doar admin_central
  adaugă/actualizează/șterge.
- **Notă importantă**: `parcele.tip_gazon` rămâne coloană de text liber, NU foreign key
  către `tipuri_gazon` — lista alimentează doar dropdown-urile, nu impune o constrângere
  strictă. Ștergerea unui tip din listă nu afectează parcelele care îl folosesc deja
  (rămân cu eticheta text, doar nu mai apare ca opțiune la parcele noi).
- UI: buton „⚙️ Gestionează tipurile de gazon" în `FarmMap.tsx` (admin central) — listă cu
  ✕ de ștergere per tip + câmp „Tip nou" + Adaugă. Ambele select-uri care foloseau lista
  hardcodată (form „Adaugă parcelă" din `FarmMap.tsx` și „Editează descrierea" din
  `ParcelaPanel.tsx`) acum citesc din `tipuriGazon`, primit ca prop de la
  `FermaTarlaScreen.tsx` (fetch din `tipuri_gazon`, cu funcție de reload dedicată apelată
  după orice adăugare/ștergere).

### 5g. Etichetă cu numele parcelei pe hartă (2026-08-22)
`FarmMap.tsx`: fiecare poligon de parcelă are acum numele afișat în centrul lui pe hartă
(text alb cu contur negru, lizibil peste orice fundal), ca admin-ul fermei să știe ce
selectează înainte să dea click. Implementat cu `L.divIcon` + `Marker` non-interactiv
(`interactive={false}`), poziționat la centroidul geometric al poligonului
(`centroidLatLng()` din `lib/parcelaTypes.ts`, media aritmetică a punctelor — suficient de
precisă pentru forme convexe/aproape convexe ca parcelele noastre, inclusiv cercurile).
Click-ul trece prin etichetă direct la poligonul de dedesubt.

### 5h. Istoric ore de funcționare pe parcele, per utilaj (2026-08-27)
Din același traseu GPS folosit pentru harta live, se calculează acum câte ore a
funcționat fiecare utilaj (motor pornit — atribut Traccar `ignition`) și pe ce parcele,
pe zile. Cerere: „click pe utilaj → istoric pe zile, ore + parcele, tabel".

- `combustibil_citiri` (redenumire conceptuală, nu de tabel — vezi mai jos) capturează
  acum o citire pentru **orice** utilaj cu poziție GPS validă, indiferent dacă are sau nu
  senzor de combustibil calibrat — altfel utilajele fără DUT-E n-ar avea deloc traseu
  salvat. Coloană nouă `contact` (boolean, din `attributes.ignition` Traccar).
  `nivel_litri` a devenit nullable (rânduri doar-poziție nu au valoare de combustibil).
- **Efect colateral corectat**: `nivel_litri` nullable ar fi stricat calculul deltelor de
  consum (`Number(null) = 0` → salturi false) în `get-combustibil-report`,
  `get-rezervor-central` și `get-utilaje-positions` — toate trei au primit
  `.not('nivel_litri', 'is', null)` pe interogările relevante, redeployate.
- Edge Function nouă `supabase/functions/get-utilaj-istoric-parcele/` (admin_central only,
  param `utilaj_id` + `zile`, implicit 14): parcurge traseul cronologic al utilajului,
  pentru fiecare interval între două citiri consecutive — dacă la începutul intervalului
  contactul era pornit și golul dintre citiri ≤ 1h (peste, presupunem device offline, nu
  funcționare continuă) — adaugă durata la total ore/zi; dacă poziția de la începutul
  intervalului cade în interiorul unui poligon de parcelă (ray-casting, aceeași logică
  RO-bounding-box de validare ca în `lib/parcelaTypes.ts`), adaugă și la ore/parcelă/zi.
  Zilele sunt calculate în fus orar România (`Europe/Bucharest`), nu UTC.
- UI: `app/utilaje/UtilajeScreen.tsx` — click pe orice rând din tabelul de utilaje extinde
  un rând cu istoricul (dropdown 7/14/30 zile), tabel Dată / Ore pe parcele / Total ore
  funcționare. Dacă ferma nu are parcele desenate, se arată doar totalul de ore.
- Suma orelor pe parcele poate fi < totalul de funcționare — diferența e timp cu motorul
  pornit în afara oricărei parcele (deplasare, drum).
- **2026-08-27, aceeași zi**: interval de sincronizare Traccar redus de la 15 la 5 minute
  (`supabase/schema-cron-sync-traccar.sql`) — cerere explicită pentru precizie mai bună.
- **2026-08-27, îmbunătățire majoră de precizie**: verificat direct în Traccar (Reports ->
  Positions) — cât timp utilajul se mișcă, FMC125 raportează o poziție nouă la fiecare
  2-15 secunde; cât timp stă pe loc, doar o dată pe oră (heartbeat). `sync-traccar-fuel` a
  fost rescris să ceară din Traccar **tot istoricul de poziții** de la ultima citire
  salvată până acum (`GET /api/positions?deviceId=X&from=...&to=...`), nu doar "poziția
  curentă" ca înainte — altfel rezoluția reală era limitată la intervalul de cron (5 min),
  pierzând aproape toate pozițiile intermediare cât timp utilajul lucra. Acum se prinde
  fiecare poziție reală raportată de device. Protecție: dacă ultima citire salvată e mai
  veche de 3 ore (`MAX_LOOKBACK_ORE`), nu se recuperează tot golul dintr-o singură rulare
  (ar cere de la Traccar prea multe puncte deodată) — rămâne un gol în istoric în acel caz.

### 5h-bis. Bug: total ore/zi variabil după fereastra 7/14/30 zile (2026-09-02)
Raportat: pentru aceleași zile (27-28 august), „Istoric ore pe parcele" arăta totaluri
diferite după ce interval era ales din dropdown (30/14/7 zile) — 28 august: 5.2h / 5.3h /
6h. Cauză: consecință directă a preciziei descrise mai sus (5h, poziție la fiecare 2-15s
cât timp utilajul se mișcă) — `combustibil_citiri` are 2246 rânduri doar pe ultimele 30 de
zile pentru un singur utilaj activ, peste limita implicită Supabase/PostgREST de 1000 de
rânduri per `.select()`. Fără paginare explicită, query-ul din
`get-utilaj-istoric-parcele` se trunchia silențios (fără eroare) la primele 1000 rânduri
cronologice — cu o fereastră mai largă (30 zile), mai multe citiri vechi/irelevante
consumau bugetul de 1000 înainte să ajungă la ziua recentă, lăsând mai puține date pentru
28 august (total mai mic); cu fereastră îngustă (7 zile), aproape tot bugetul rămânea
disponibil pentru zilele recente (total mai mare, mai aproape de realitate).
- **Fix**: helper `fetchToateRandurile()` (paginare explicită prin `.range()` până se
  golește rezultatul) adăugat și folosit în cele trei Edge Functions cu același risc —
  toate agregă `combustibil_citiri` pe intervale lungi fără limit: `get-utilaj-istoric-
  parcele`, `get-combustibil-report`, `get-rezervor-central`. Redeployate.
- **Risc similar neadresat, semnalat**: `get-utilaje-positions` citește "ultima citire de
  combustibil" per utilaj dintr-un `.select()` fără fereastră de dată, ordonat descrescător
  — cum truncarea la 1000 păstrează cele mai recente rânduri, riscul e mult mai mic (ar
  afecta doar un utilaj care n-a raportat de mult timp, într-un context cu multe alte
  utilaje foarte active), dar merită același tratament dacă apare vreodată o discrepanță.

### 5i. Harta /utilaje: aceeași hartă cu parcelele + overlay (2026-08-27)
`UtilajeMapView.tsx` afișa doar markere de utilaje pe o hartă simplă (stradă/satelit),
fără parcele — cerere: să se vadă exact pe ce parcelă e fiecare utilaj.

- Rescris să primească și `ferme` (cu `harta_url` + cele 3 colțuri calibrate) și `parcele`
  (toate fermele, nu doar una) ca props, în plus față de pozițiile utilajelor.
- Randează pe **aceeași** hartă satelit: `RotatedImageOverlay` pentru fiecare fermă care
  are imagine calibrată (aceeași componentă ca pe `/ferme/[fermaId]`), plus poligoanele +
  etichetele tuturor parcelelor (`polygonLatLngs`, `centroidLatLng`, `PARCELA_COLORS` din
  `lib/parcelaTypes.ts`) — apoi markerele utilajelor deasupra.
- Funcționează pe o singură hartă combinată (nu una per fermă) pentru că overlay-urile
  sunt calibrate cu coordonate GPS reale — se poziționează automat corect indiferent câte
  ferme sunt afișate simultan, fără conflicte.
- `UtilajeScreen.tsx`: la reîncărcare, pe lângă `get-utilaje-positions`, se aduc direct din
  Supabase (RLS admin_central) toate rândurile din `ferme` (coloanele hărții) și `parcele`.
- Read-only — fără instrumentele de desenare/editare din `FarmMap.tsx` (acelea rămân doar
  pe `/ferme/[fermaId]`).

### 5j. Poză per utilaj + fix scalare io201 combustibil (2026-09-09)

**Poză utilaj**: `utilaje.poza_url` (text) + bucket storage nou `poze-utilaje` (public,
RLS: SELECT public, INSERT/UPDATE/DELETE doar admin_central) — aceeași rețetă ca bucket-ul
`harti-ferme` existent. `/utilaje`: coloană nouă cu thumbnail clickabil → upload direct din
tabel (`UtilajeScreen.tsx`, funcția `incarcaPoza`). Harta utilajelor (`UtilajeMapView.tsx`)
arată poza în popup-ul markerului, dacă există. `get-utilaje-positions` întoarce și
`poza_url`.

**Fix scalare combustibil (bug real, nu doar UI)**: Radu a calibrat senzorul DUT-E să
trimită direct „Volume of fuel (L)" (nu mai valoare brută/„kvants") — pe ecranul propriu al
sondei apare 37.5 l, dar Traccar (`io201`) citea 375. Cauză: elementul I/O `io201` e
configurat pe FMC125 cu o zecimală codificată ca număr întreg (multiplier 0.1) — scalarea
x10 vine din configurarea FMC125, nu din DUT-E, deci se aplică indiferent dacă senzorul
trimite kvants sau litri reali. Fix: `sync-traccar-fuel/index.ts` → `extractFuelLiters()`
împarte la 10 specific pentru cheia `io201` (nu și pentru fallback-urile `fuel1`/`fuel`/
`fuelLevel`, care n-au acest offset confirmat). Redeployat (v8).

Notă: fix-ul se aplică doar citirilor NOI, de acum încolo — istoricul deja salvat în
`combustibil_citiri` (peste 4300 rânduri pe pilotul Săbăreni) rămâne cu valorile vechi
(x10, sau „kvants" brute dinainte de calibrarea DUT-E) — nu am făcut backfill, de
reconsiderat dacă Radu are nevoie de rapoarte istorice corecte în litri.

Observat în trecere, nerezolvat: `max(nivel_litri)` pe pilot = 65532 — arată a valoare
santinelă/eroare Teltonika (tipic pentru un câmp pe 16 biți fără semn, „fără date"), nu o
citire reală de combustibil. De filtrat explicit dacă apare des (ar strica deltele de
consum din `get-combustibil-report`/`get-rezervor-central`).

Pilotul (`Pilot Săbăreni`) tot n-are `utilaje.tanc_capacitate_litri` completat — cât timp
rămâne necompletat, aplicația îl tratează în continuare ca „necalibrat" (exclus din
rapoartele de consum) chiar dacă senzorul fizic e acum calibrat corect. De completat în
`/utilaje` quando Radu confirmă valoarea reală a rezervorului.

**Update 2026-09-10**: adăugată editare inline a `tanc_capacitate_litri` direct din
`/utilaje` (icon ✎ lângă valoarea de combustibil) — nu mai e nevoie de acces direct la
baza de date pentru asta.

**Update 2026-09-10 — backfill valori combustibil**: Radu a calibrat senzorul DUT-E să
trimită direct litri („Volume of fuel (L)"), dar Traccar tot citea x10 (375 în loc de
37.5) — cauza: elementul I/O `io201` e configurat pe FMC125 cu multiplier 0.1 (o
zecimală codificată ca întreg), independent de ce trimite DUT-E intern. Fix aplicat în
`sync-traccar-fuel` (împarte la 10 specific pentru `io201`) ȘI backfill retroactiv al
celor 4367 rânduri deja existente în `combustibil_citiri`
(`update combustibil_citiri set nivel_litri = nivel_litri / 10.0 where nivel_litri is
not null`) — istoricul complet e acum corect scalat, nu doar citirile noi.

### 5k. Bug real (nu doar flaky platformă): fetchToateRandurile generic → 503 persistent (2026-09-10)

Bug-ul „eroare de rețea" raportat pe 5h-bis (503 + CORS chiar pe OPTIONS preflight) NU
s-a rezolvat de la sine cum s-a presupus inițial — a persistat identic peste o
săptămână, pe toate cele 3 funcții care foloseau helper-ul `fetchToateRandurile<T>()`
introdus atunci (`get-utilaj-istoric-parcele`, `get-combustibil-report`,
`get-rezervor-central`), în timp ce `get-utilaje-positions` (fără acest helper,
redeployată separat în aceeași perioadă) a funcționat mereu corect.

Factorul comun clar: funcția generică async `fetchToateRandurile<T>(...)`. Fix aplicat —
**degenerizare**: fiecare din cele 3 funcții are acum propriul `fetchToateRandurile()`
netipizat generic, cu tipul de rând concret (`Citire`) hardcodat direct în semnătură, în
loc de `<T>`. Redeployate toate trei (versiuni noi). Cauza exactă tot nedemonstrată cert
(instrumentele de logs pentru acest proiect tot nu funcționează — orice interogare
răspunde „tabela nu există", pe orice nume de tabelă din Logs Explorer, inclusiv
`edge_logs`/`function_edge_logs` — pare o problemă separată la nivel de proiect
Supabase), dar corelația cu exact codul modificat + persistența de peste o săptămână
face improbabilă teoria inițială de „blip tranzitoriu de platformă". **Confirmat de
Radu pe 2026-09-10: „acum merge" — fix-ul a rezolvat problema.**

### 5l. Fix real pe „scăderi suspecte" false-pozitive — citiri peste capacitate + comprimare extreme (2026-09-10)

Radu a semnalat scăderi suspecte care nu au corespondent real (rezervor 90 l, umplut
full la calibrare, consum zilnic normal, o singură realimentare reală) — "de ce sunt
aceste scaderi suspecte? trebuie sa reglam asta".

Investigare pe datele brute din `combustibil_citiri` pentru utilajul reclamat (Pilot
Săbăreni) a arătat cauza exactă, nu doar o presupunere:
- Înainte de calibrarea în teren a senzorului DUT-E (momentul exact: 2026-09-09
  13:42:15, local 16:42), citirile erau valori brute necalibrate ("kvants"), în
  intervalul ~106-190 — peste capacitatea reală a rezervorului (90 l). Aceste valori
  au trecut nedetectate prin fix-ul anterior (împărțirea la 10 a lui `io201`, vezi 5j)
  fiindcă acela corectează multiplicatorul FMC125, nu calibrarea internă a senzorului.
- Fiecare "scădere suspectă" din raport corespundea fie unui asemenea artefact brut
  (zgomot de senzor în intervalul necalibrat, ex. -15.3 l pe 04.09, -20.1/-26.7 l pe
  07.09), fie exact saltului de discontinuitate de la recalibrare (-68.8 l pe 09.09
  16:42:15 — trecerea instantanee de la ~106 [brut] la 37.5 [litri reali calibrați]).
  Niciuna nu era consum sau furt real.
- În plus, o realimentare turnată treptat (citiri RS232 succesive în timp ce se toarnă
  motorina) era tăiată în pași sub pragul minim de 15 l și o parte din cantitate
  "dispărea" din total — realimentarea reală de 55.29 l din 10.09 apărea în raport ca
  doar 42.6 l.

Fix aplicat în `get-combustibil-report` și `get-rezervor-central` (aceeași logică de
calcul, deci aceeași vulnerabilitate în amândouă):
1. `filtreazaCitiriPlauzibile()` — elimină orice citire peste capacitatea declarată a
   rezervorului (`tanc_capacitate_litri` × 1.05 toleranță) sau negativă, înainte de
   orice calcul de deltă. O citire fizic imposibilă nu mai poate fi folosită ca reper.
2. (doar `get-combustibil-report`) `extrageExtreme()` — comprimă citirile valide în
   punctele lor de întoarcere (extreme locale), ca o realimentare/scurgere surprinsă
   în mai mulți pași RS232 succesivi să fie tratată ca UN eveniment, nu tăiată artificial.

Verificat prin simulare pe datele reale (Pilot Săbăreni, 09-10.09): cu fix-ul, toate
cele 5 scăderi suspecte false dispar (citirile care le generau sunt filtrate), iar
realimentarea din 10.09 e recunoscută corect ca ~54.6 l (față de 42.6 l înainte) —
foarte aproape de cei 55.29 l reali declarați de Radu. Deploy: `get-combustibil-report`
v5, `get-rezervor-central` v5.


### 5m. Reorganizare meniu — grupare pe secțiuni (2026-09-10)

La cererea lui Radu, meniul din `components/LayoutShell.tsx` e reorganizat pe
secțiuni vizuale (etichetă gri, mică, necliclabilă — navigarea rămâne tot un
singur click, nu s-a introdus acordeon/pliere):

- **(negrupat, sus)** — Acasă, Dashboard, Ferme, Substanțe — folosite zilnic de
  ambele roluri admin.
- **Flotă auto** — Mașini, Curse (admin_central + admin_ferma); Foi de parcurs,
  Alerte (doar admin_central).
- **Utilaje** — Utilaje, Combustibil, Rezervor central (doar admin_central);
  Alimentări utilaje (admin_central + admin_ferma).
- **Administrare** (doar admin_central) — Utilizatori, Zone (geofences),
  Tracking (link extern către serverul Traccar brut — mutat aici din grupul
  Flotă auto, fiindcă e un instrument tehnic comun ambelor flote de GPS-uri,
  nu specific mașinilor).

Vizibilitatea per rol e neschimbată față de înainte — doar gruparea vizuală
e nouă (aceleași condiții de rol, doar rearanjate sub etichete).

Observație în trecere: paginile `/livrari` și `/recoltari` există în cod dar
sunt doar stub-uri necompletate ("Înregistrare livrări și sold paleți" /
"Înregistrare recoltări și rapoarte", fără logică reală) și nu sunt legate
din nicio pagină — nu au fost adăugate în meniu ca să nu creeze impresia unei
funcționalități complete. `/tracking` (ruta internă, diferită de link-ul extern
Tracking) e cod mort — face doar redirect instant către `/dashboard`.

### 5n. Bug: device-uri/utilaje noi din Traccar invizibile pe hartă și fără sincronizare (2026-09-11)

Radu a legat 3 utilaje noi din Traccar, dar nu apăreau pe harta din
`/utilaje`. Aceeași cauză descoperită la 5l/list-traccar-devices (Traccar
`GET /api/devices` și `GET /api/positions` FĂRĂ `all=true` întorc implicit
doar device-urile alocate explicit contului TRACCAR_USER) era prezentă și în
alte 4 Edge Functions care nu fuseseră atinse când s-a reparat doar
`list-traccar-devices`:

- `get-utilaje-positions` — hartă live `/utilaje` (devices + positions).
- `get-masini-positions` — hartă live `/masini` (devices + positions).
- `sync-traccar-fuel` — cron sincronizare combustibil (doar devices; apelurile
  per-device la `/api/positions?deviceId=...` sunt deja filtrate explicit,
  nu au nevoie de `all=true`).
- `sync-traccar-masini` — cron sincronizare poziții/curse mașini (idem, doar
  devices).

Impact real: nu doar hărțile nu arătau utilajele/mașinile noi — combustibilul
(sync-traccar-fuel) și pozițiile/cursele (sync-traccar-masini) pentru orice
device nou legat din Traccar nu se sincronizau deloc, fiindcă maparea inițială
IMEI → id intern Traccar (din `/api/devices`) rata device-urile nealocate
explicit contului aplicației.

**Fix pasul 1**: adăugat `?all=true` la toate cele 4 apeluri de mai sus (după
modelul din `list-traccar-devices`, vezi comentariul de acolo). Deployed:
`get-utilaje-positions` v8, `get-masini-positions` v3, `sync-traccar-fuel` v9,
`sync-traccar-masini` v2.

**Fix pasul 2 (2026-09-11, root cause real pentru hărți)**: după fix-ul de mai
sus, utilajele noi apăreau în listă dar tot nu apăreau pe hartă. Diagnostic cu
log-uri temporare în `get-utilaje-positions`: apelul bulk
`GET /api/positions?all=true` întorcea doar 2 poziții din 5 device-uri Traccar
— deși toate 5 aveau poziție vizibilă în Traccar (web/app mobil). Cauză:
`all=true` pe `/api/positions` întoarce „ultima poziție" per device conform
unui pointer intern (`device.positionId`), care nu se actualizează la fel de
fiabil ca istoricul real de poziții din Traccar (probabil doar la poziții
„valide" după criteriile lui Traccar, nu la orice update de rețea).

**Fix**: în `get-utilaje-positions` și `get-masini-positions`, pentru orice
device găsit dar fără poziție în apelul bulk, se face un apel individual pe
istoricul din ultimele 30 de zile (`/api/positions?deviceId=X&from=...&to=...`
— aceeași metodă folosită deja cu succes de `sync-traccar-fuel`/
`sync-traccar-masini`, care nu are nevoie de acest fallback fiindcă apelează
deja per-device de la bun început) și se ia cea mai recentă poziție din listă.
Confirmat de Radu 2026-09-11: „apar toate" — toate 4 utilaje apar acum pe
hartă. Deployed: `get-utilaje-positions` v11, `get-masini-positions` v4.

### 5o. Pagina /substante — alimentare gestiuni ferme + nomenclator + preț de intrare (2026-09-15)
Cerință Radu: admin general trebuie să poată alimenta gestiunea fiecărei
ferme cu substanțe (denumire din nomenclator + cantitate), cu prețul de
intrare, ca să se poată calcula ulterior exact costul de producție. Aceasta
e exact modulul „achiziții/furnizori pentru substanțe" lăsat pentru faza 2 în
spec-ul inițial (secțiunea 7 mai jos) — acum implementat parțial (fără
furnizori ca entitate separată, doar câmp text opțional).

**Schimbare de model important**: până acum `substante` avea și politici
RLS care permiteau lui admin_ferma să insereze/actualizeze direct rândurile
fermei sale (fără preț de intrare, fără istoric). Cerința lui Radu ("o
persoană cu drepturi de admin general trebuie să poată alimenta...") a fost
citită ca restrângere intenționată — alimentarea (creșterea stocului +
prețul de intrare) se face acum DOAR de admin_central, printr-un flux
auditat. admin_ferma păstrează acces de citire (stoc curent + istoric
intrări pentru ferma proprie), dar nu mai poate insera/actualiza direct
`substante`. Dacă asta nu e ce își dorea Radu (ex. dacă admin_ferma chiar
trebuie să poată opera stocuri fără preț), trebuie revizitat.

**Schema nouă (migrare `substante_nomenclator_si_intrari`, aplicată
2026-09-15)**:
- `substante_nomenclator` — catalog global (nume unic + unitate_masura),
  vizibil tuturor utilizatorilor autentificați, editabil doar de
  admin_central. Separat de `substante` (care rămâne „stocul per fermă")
  ca să nu se reintroducă denumiri diferite pentru aceeași substanță la
  ferme diferite.
- `substante.nomenclator_id` — coloană nouă, FK către nomenclator, cu
  constrângere unică `(ferma_id, nomenclator_id)` — o singură linie de stoc
  per (fermă, substanță din nomenclator).
- `substante_intrari` — jurnal/audit al fiecărei alimentări: cantitate,
  preț de intrare unitar, dată, furnizor (text liber, opțional), notă,
  cine a introdus (`introdus_de`). SELECT permis și lui admin_ferma pentru
  intrările fermei sale; INSERT/UPDATE/DELETE doar admin_central (de fapt
  scrise doar prin funcția RPC de mai jos, nu direct din UI).
- Funcția `alimenteaza_substanta(p_ferma_id, p_nomenclator_id, p_cantitate,
  p_pret_intrare_unitar, p_data, p_furnizor, p_nota)` — SECURITY DEFINER,
  verifică `is_admin_central()` intern, face upsert atomic pe `substante`
  (creează linia dacă nu există, altfel adună cantitatea la stoc) și
  recalculează `pret_unitar` ca **medie ponderată** cu stocul deja existent:
  `((stoc_vechi*pret_vechi) + (cantitate_nouă*preț_intrare)) /
  (stoc_vechi+cantitate_nouă)` — același `pret_unitar` deja citit de
  `app/dashboard/cost-productie/page.tsx` pentru calculul costului de
  producție, deci raportul de cost beneficiază automat, fără alte
  modificări. Apoi inserează rândul de audit în `substante_intrari`.

**Frontend** (`app/substante/SubstanteScreen.tsx`, înlocuiește stub-ul
inițial din `page.tsx`):
- admin_central vede: managementul nomenclatorului (adaugă denumire +
  U.M.), formularul „Alimentare gestiune fermă" (fermă + substanță din
  nomenclator + cantitate + preț intrare + dată + furnizor/notă opționale,
  apelează RPC-ul de mai sus, arată costul total calculat live), tabelul de
  stoc curent pe toate fermele (cu valoare stoc = stoc × preț mediu) și
  istoricul ultimelor 50 de alimentări (toate fermele).
- admin_ferma vede: doar stocul curent și istoricul alimentărilor pentru
  ferma proprie (RLS filtrează automat), fără formular de alimentare — text
  explicit că alimentarea se face de admin general.
- Nu ating `components/ParcelaPanel.tsx` (consumul de substanțe la
  operațiuni pe parcelă) — verificat înainte că citește `substante` cu
  `substanta_id`/`nume`/`unitate_masura`, formă neschimbată de migrare.

### 5p. Cost de producție — stare completă + bug fix cheltuieli indirecte (2026-09-15)
Radu a descris planul complet pentru calculul prețului de producție al
rulourilor: costuri directe (motorină pe baza citirilor de sondă, substanțe
pe baza rapoartelor zilnice ale șefilor de fermă) + costuri indirecte
(facturi utilități, salarii, chirii, reparații etc., introduse de admin
general). Verificare: `/cheltuieli-indirecte` (admin_central only) și
`app/dashboard/cost-productie/page.tsx` EXISTAU DEJA, construite anterior
(nu în această sesiune) — nu erau documentate în NOTES.md.

Stare curentă a `dashboard/cost-productie`: combină per fermă+lună — cost
manoperă (`operatiuni.ore_lucru × ferme.cost_ora_lucru`), cost materiale
(`operatiuni_substante.cantitate × substante.pret_unitar` — beneficiază
automat de prețul de intrare introdus prin noul flux din 5o) și cheltuieli
indirecte (`cheltuieli_indirecte`, grupate pe lună calendaristică din
`data`). **Lipsă confirmată**: costul combustibilului NU e inclus încă —
`combustibil_citiri`/`alimentari_utilaje` înregistrează doar litri, nu preț
per litru; nicio structură din bază nu are momentan preț motorină. De
adăugat quando Radu decide sursa prețului (preț per alimentare manuală,
sau un preț curent setat periodic) — vezi mesajul trimis lui Radu.

**Bug fix**: `cheltuieli_indirecte` avea politici RLS pentru admin_central
doar pe SELECT/INSERT/UPDATE, nu și DELETE — butonul „Șterge" din UI eșua
silențios (Supabase nu aruncă eroare la DELETE fără rânduri afectate din
cauza RLS, doar șterge 0 rânduri), iar UI arăta mesaj fals de succes.
Adăugată politica DELETE lipsă (migrare `cheltuieli_indirecte_delete_policy`).

### 5q. Preț motorină la fiecare alimentare a rezervorului central (2026-09-15)
Continuare la 5p: Radu a confirmat că prețul motorinei se introduce la
FIECARE alimentare a rezervorului central al unei ferme (`/rezervor-central`),
nu ca preț curent unic — motorina variază constant de la o livrare la alta.

- `rezervor_alimentari.pret_litru` — coloană nouă, `not null check (>= 0)`
  (tabela nu avea rânduri existente, deci fără nevoie de backfill). Formularul
  „Înregistrează o alimentare" cere acum și prețul, alături de cantitate.
- `get-rezervor-central` (v6): selectează și `pret_litru`, calculează
  `pret_litru_mediu` = medie ponderată cu cantitatea pe toate alimentările
  din fereastra urmărită (de la `rezervor_nivel_initial_data`), afișat pe
  ecran per fermă; istoricul de alimentări arată prețul fiecărei livrări.
- **Rămâne de făcut**: integrarea în `dashboard/cost-productie` — costul
  lunar de combustibil per fermă = consum lunar (din `combustibil_citiri`,
  aceeași metodă ca `total_consumat_litri` de mai sus, dar pe luni, nu
  cumulat) × prețul mediu al motorinei valabil în acea lună. Necesită
  extinderea calculului de consum la bucket-uri lunare (momentan
  `get-rezervor-central` dă doar un total cumulat de la data configurării,
  nu o defalcare pe lună) — de făcut într-o sesiune viitoare.

### 5r. Cost de producție complet, pe lună, cu combustibil inclus (2026-09-15)
Continuare la 5p/5q — Radu a confirmat să integrăm și combustibilul. Pagina
`/dashboard/cost-productie` a fost RECONSTRUITĂ, nu doar completată:

**Bug grav găsit și reparat**: pagina veche era un Server Component Next.js
care interoga Supabase direct cu clientul anonim (`lib/supabaseClient.ts`,
fără sesiunea utilizatorului). RLS pe `ferme`/`parcele`/`operatiuni`/
`operatiuni_substante`/`cheltuieli_indirecte` cere `auth.role() =
'authenticated'` — deci acele query-uri întorceau mereu 0 rânduri. Raportul
era gol încă de la construire, indiferent de datele din bază. Al doilea bug
găsit în același loc: costul de manoperă+materiale era calculat ca TOTAL
all-time (ignorând `operatiuni.data`), apoi adunat la fiecare lună găsită în
cheltuielile indirecte — dacă existau cheltuieli indirecte în 3 luni diferite,
manopera+materialele erau numărate de 3 ori în totalul general.

**Fix**: rescris ca pagină client (`CostProductieScreen.tsx`, 'use client',
gate admin_central prin `useUserRole` ca restul aplicației) care apelează o
edge function nouă, `get-cost-productie` (service role, urmează exact
tiparul `get-rezervor-central`/`get-combustibil-report`: paginare explicită
pe `combustibil_citiri`, filtrare citiri implauzibile peste capacitate).
Funcția grupează TOATE cele patru costuri pe aceeași cheie (fermă, lună
calendaristică din `operatiuni.data` / `cheltuieli_indirecte.data` /
`combustibil_citiri.data_ora`), deci nu se mai poate dubla nimic:
- manoperă: `operatiuni.ore_lucru × ferme.cost_ora_lucru`
- substanțe: `operatiuni_substante.cantitate × substante.pret_unitar`
- indirecte: `cheltuieli_indirecte.valoare`
- **combustibil (nou)**: consum lunar deducut din scăderile de nivel din
  `combustibil_citiri` ale utilajelor calibrate ale fermei (aceeași metodă
  ca `get-rezervor-central`, dar pe bucket-uri lunare, nu cumulat) ×
  prețul mediu ponderat al motorinei cumpărate de acea fermă PÂNĂ la
  sfârșitul lunii respective (din `rezervor_alimentari.pret_litru`, cumulativ
  cronologic — vezi 5q). Lunile dinaintea primei alimentări cu preț
  înregistrat arată litrii consumați, dar cu cost „necunoscut" (nu 0 —
  ca să nu subestimeze silențios costul real).

Deployed: `get-cost-productie` v1 (funcție nouă). `dashboard/cost-productie`
rămâne accesibilă din `/dashboard` (nu e în meniul principal, la fel ca
`/cheltuieli-indirecte` — ambele doar prin pagina Dashboard).

### 5s. Jurnal de activitate (audit log) — secțiunea Administrare (2026-09-15)
Cerere Radu: să știe exact ce utilizator a modificat ce date, admin de fermă
sau admin general deopotrivă. Implementat la nivel de bază de date, nu de
frontend, ca să prindă orice modificare indiferent pe unde intră (formular,
RPC, chiar și o editare directă din SQL) și să nu rămână în urmă pe măsură
ce aplicația evoluează.

- `jurnal_activitate` — tabelă de log append-only (id bigint identity,
  tabel, operatie INSERT/UPDATE/DELETE, rand_id, utilizator_id +
  utilizator_nume/rol denormalizate la momentul faptei — rămân corecte
  chiar dacă userul e redenumit/șters ulterior, date_vechi/date_noi ca
  jsonb, creat_la). SELECT doar pentru admin_central.
- `inregistreaza_activitate()` — funcție generică de trigger (SECURITY
  DEFINER, `set row_security = off` ca la `is_admin_central()`), folosește
  `TG_TABLE_NAME`/`TG_OP`/`auth.uid()` — un singur cod pentru toate
  tabelele, fără duplicare.
- Atașată pe 13 tabele „umane": `ferme`, `parcele`, `operatiuni`,
  `operatiuni_substante`, `substante`, `substante_nomenclator`, `utilaje`,
  `masini`, `alimentari_utilaje`, `rezervor_alimentari`,
  `cheltuieli_indirecte`, `curse`, `geofences`, `utilizatori`. EXCLUSE
  intenționat: tabelele populate automat de sincronizări/senzori (ex.
  `combustibil_citiri`, poziții Traccar) — volum mare, fără utilizator uman
  în spate, nu ce își dorea Radu aici. `substante_intrari` de asemenea
  exclusă — e deja propriul ei jurnal (are `introdus_de`).
- Frontend: `/jurnal-activitate` (admin_central only, link în meniu la
  Administrare) — filtrare pe tabel/utilizator/interval de date, paginare
  (50/pagină, „Încarcă mai multe"), fiecare rând expandabil arată diferența
  câmp cu câmp (valoare veche → nouă la UPDATE, sau valorile la
  INSERT/DELETE), nu doar JSON brut.

### 5t. Nomenclator substanțe într-un modal + corectare alimentări din istoric (2026-09-15)
Cerere Radu: lista de nomenclator (~35 substanțe) ocupa tot ecranul afișată
mereu; și-a dorit ascunsă după un buton, formatată frumos. Și la „Istoric
alimentări" a vrut posibilitatea să corecteze o alimentare introdusă greșit
(exemplul lui: Furnizor necompletat), nu doar furnizorul, ci orice câmp.

- **Nomenclator, în modal**: butonul „Vezi nomenclator (N)" deschide un
  panou peste pagină, cu câmp de căutare (filtrare live pe denumire) și
  tabel scrollabil Denumire / U.M. Lista mare nu mai aglomerează pagina
  principală.
- **Corectare alimentări** — buton „Corectează" pe fiecare rând din
  „Istoric alimentări" (doar admin general), deschide un formular inline cu
  Cantitate / Preț intrare / Dată / Furnizor / Notă. Fermă și substanța nu
  se pot schimba dintr-o corecție (ar însemna practic altă operațiune).
  - RPC nouă `editeaza_alimentare_substanta(...)` (admin_central only):
    actualizează rândul din `substante_intrari`, apoi cheamă
    `recalculeaza_stoc_substanta(substanta_id)`.
  - `recalculeaza_stoc_substanta` **reface stocul și prețul mediu de la
    zero**, reluând cronologic TOATE intrările + consumurile acelei
    substanțe (nu doar patch-uiește rândul corectat). Motiv: prețul mediu
    ponderat e dependent de ordinea exactă intrare/consum din timp (constatat
    din `scade_stoc_substanta_trigger`, care scade cantitatea la fiecare
    consum dar nu ajustează separat prețul) — o corecție a unei alimentări
    vechi trebuie să recalculeze tot ce a urmat, nu doar rândul respectiv,
    altfel prețul mediu curent ar rămâne greșit.
  - După orice corecție, stocul curent și prețul mediu afișate în pagină
    sunt exact ca și cum alimentarea ar fi fost introdusă corect de la
    început.

### 5u. Dropdown substanțe la operațiuni — doar stoc real al fermei, nu tot nomenclatorul (2026-09-15)
Cerere Radu: la înregistrarea unei operațiuni pe parcelă (ce a lucrat + ce
substanțe a folosit), adminul de fermă nu trebuie să poată alege din tot
nomenclatorul (36 de substanțe posibile), ci doar din ce există efectiv, cu
stoc > 0, pe gestiunea fermei lui.

- `components/ParcelaPanel.tsx`, `loadSubstante()`: interogarea pe tabela
  `substante` a fost restrânsă de la `ferma_id.eq.X SAU ferma_id.is.null`
  (clauza „is null" nu se mai potrivea oricum cu nimic în practică — fiecare
  rând din `substante` are ferma_id completat) la `ferma_id.eq.X ȘI
  stoc_curent > 0`. Rezultat: dropdown-ul din formularul de operațiuni arată
  strict substanțele din gestiunea fermei curente care mai au stoc fizic —
  nu tot nomenclatorul, și nici substanțele epuizate ale fermei.

### 5v. Comparație alimentări manuale (operator) vs realimentări detectate de sondă (2026-09-16)
Cerere Radu: pornind de la întrebarea „e nevoie ca operatoarea să înregistreze
manual alimentarea utilajelor, sau ne bazăm doar pe sonde?" — răspuns: mai
bine amândouă, comparate. Verificare făcută înainte de implementare:
`alimentari_utilaje` (înregistrarea manuală) exista deja ca tabelă + ecran
(`/alimentari-utilaje`), dar nu era folosită nicăieri în calculul rezervorului
central sau al costului de producție — practic aplicația funcționa deja doar
pe sonde, iar tabela manuală era aproape neutilizată (2 rânduri în total).
Separat, `get-combustibil-report` deja detecta realimentări din sondă (salturi
pozitive de nivel peste un prag, cu compresie în puncte de întoarcere ca să nu
"disperseze" o realimentare turnată treptat în mai mulți pași RS232) — deci
partea „automată" era deja construită, lipsea doar comparația cu manualul.

- `supabase/functions/get-combustibil-report/index.ts` (v6): pentru fiecare
  utilaj calibrat, se adaugă acum `manual_litri`/`manual_nr` (suma și numărul
  alimentărilor din `alimentari_utilaje` pentru acel utilaj, în aceeași
  perioadă selectată — 7/14/30 zile) și `diferenta_litri` = realimentat
  (sondă) − manual, plus `diferenta_semnificativa` (peste 15 l, același prag
  folosit și la detectarea evenimentelor). Utilajele necalibrate (fără sondă
  în litri) primesc și ele `manual_litri`/`manual_nr`, ca operatoarea să poată
  înregistra oricum, chiar dacă nu există sondă de comparat.
- `app/combustibil/CombustibilScreen.tsx`: două coloane noi în raport —
  „Manual (operator)" și „Diferență" (roșu + ⚠️ dacă diferența e
  semnificativă), cu o notă explicativă: diferență pozitivă = sonda a
  detectat mai multă motorină alimentată decât s-a raportat manual (posibil
  o alimentare uitată), negativă = manual > sondă (posibil cantitate greșită,
  sau — foarte rar, ~2% din cazuri pe fermele lui Radu — o alimentare dintr-o
  altă sursă decât rezervorul central).
- Nu s-a schimbat nimic la ecranul de înregistrare manuală (`/alimentari-utilaje`)
  — operatoarea continuă să introducă acolo ca până acum; comparația se vede
  doar în `/combustibil`, unde privește admin general.

*(Verificat ulterior, 2026-09-19: `tsc` compilează curat.)*

### 5w. Scăderi suspecte — prag calculat pe ore de FUNCȚIONARE, nu ore calendaristice (2026-09-19)
Cerere Radu: pragul vechi de „scădere suspectă" folosea orele calendaristice
dintre două citiri, ceea ce era greșit — un utilaj parcat 10 ore calendaristice
n-a ars nimic în tot intervalul ăla, dar modelul vechi îi „permitea" totuși să
piardă până la 150 l (10h × 15 l/h) fără să fie marcat suspect. Regulă corectă,
dată de Radu: dacă utilajul a stat staționat și nivelul a scăzut cât a stat
staționat, e clar suspect, indiferent de cât timp calendaristic a trecut —
pragul trebuie calculat pe orele în care a funcționat efectiv.

- `supabase/functions/get-combustibil-report/index.ts` (v7): pentru fiecare
  interval dintre două puncte de întoarcere (extreme), se calculează acum
  orele de funcționare din citirile BRUTE ale intervalului, cu aceeași
  convenție ca `get-utilaj-istoric-parcele` — pentru fiecare pas între două
  citiri consecutive, dacă citirea de la începutul pasului avea contact
  (ignition) pornit, pasul contează ca funcționare (plafonat la 1h per pas,
  ca un gol în date/device offline să nu fie citit greșit).
  - Pragul de scădere plauzibilă devine `max(15 l, 15 l/h × ore_funcționare)`
    — dacă orele de funcționare din interval sunt 0 (a stat parcat tot
    timpul), pragul se reduce la simplul prag minim de zgomot (15 l): orice
    scădere peste asta, cât timp a stat parcat, e suspectă.
  - Fallback: dacă utilajul n-are deloc semnal de contact înregistrat în
    interval (device mai vechi, fără ignition raportat din Traccar), se
    revine la orele calendaristice (comportamentul vechi), ca să nu marcăm
    totul suspect din lipsă de date.
- `app/combustibil/CombustibilScreen.tsx`: fiecare scădere suspectă din lista
  expandabilă arată acum și motivul — „utilaj staționat tot intervalul",
  „a funcționat Xh în interval", sau „fără date de contact — calculat pe timp
  calendaristic" — ca Radu să vadă direct de ce a fost marcată, nu doar cifra.
- Pragul de 15 l/h de consum „plauzibil" rămâne o valoare de pornire, nu
  calibrată pe consumul real al utilajelor lui Radu (care variază cu operația
  efectuată — încă necunoscut). De ajustat empiric pe măsură ce apar date.

### 5x. Activități pe parcele detectate automat din GPS — înlocuiește selecția manuală de parcelă (2026-09-19)
Cerere Radu: după discuția cu admin-ul fermei F1 Medgidia, adminii de fermă nu
mai trebuie să specifice manual în ce parcele au lucrat într-o zi — aplicația
știe deja asta din traseul GPS al utilajelor. Decizie explicită a lui Radu:
"munca fără utilaj nu există", deci coada de sesiuni detectate ÎNLOCUIEȘTE
complet pasul de selecție a parcelei (ParcelaPanel rămâne neschimbat, dar
folosit acum doar pentru istoric pe parcelă și corectări punctuale, nu ca flux
zilnic principal).

**Migrare** (`operatiuni_sesiune_detectata`): coloane noi, nullable, pe
`operatiuni` — `utilaj_id`, `sesiune_inceput`, `sesiune_sfarsit` — leagă o
operațiune de sesiunea GPS care a generat-o, pentru deduplicare la interogări
viitoare. Operațiunile vechi/manuale rămân cu aceste coloane null.

**`supabase/functions/get-sesiuni-detectate/`** (nou, deployed v1): pentru
fiecare utilaj activ al fermei, parcurge traseul brut din `combustibil_citiri`
(aceeași sursă ca `get-utilaj-istoric-parcele`/`get-combustibil-report`) și
formează segmente CONTINUE cu:
- motorul pornit (`contact = true`) pe toată durata — STRICT: dacă motorul se
  oprește în mijlocul unei prezențe pe parcelă, sesiunea se încheie exact
  acolo; o reluare ulterioară pe aceeași parcelă e o sesiune nouă, separată
  (decizia lui Radu — un utilaj parcat cu motorul oprit în câmp nu trebuie
  raportat ca "operațiune");
- poziția (point-in-polygon, aceeași logică de ray-casting ca
  `get-utilaj-istoric-parcele`) în interiorul UNEI SINGURE parcele;
- durată peste 10 minute (pragul cerut de Radu, ca să excludem simpla
  deplasare a utilajului traversând o parcelă).

O sesiune încă „în desfășurare" (nu s-a încheiat printr-o schimbare reală de
parcelă/contact până la ultima citire disponibilă) NU e raportată — evită
confirmarea unei sesiuni incomplete și o suprapunere parțială incorectă la
deduplicare. Sesiunile deja confirmate (transformate în `operatiuni` cu
`utilaj_id`+`sesiune_inceput`/`sesiune_sfarsit`) sunt excluse din rezultat.
Acces: admin_ferma vede automat doar sesiunile fermei lui (ferma_id dedus din
profil); admin_central trebuie să aleagă ferma explicit.

**`app/activitati-parcele/`** (nou): coadă de sesiuni neconfirmate, câte un
card per sesiune (utilaj, parcelă, interval orar, durată). Adminul alege doar
tipul de operațiune (dropdown, `TIPURI_OPERATIUNE`) și, dacă tipul e din
`TIPURI_CU_SUBSTANTE` (Suprainsamantare / Fertilizare-Tratamente), substanțele
folosite — dropdown filtrat pe stocul real al fermei (`stoc_curent > 0`),
exact același tipar ca `ParcelaPanel.loadSubstante` (secțiunea 5u). Orele de
lucru se precompletează din durata sesiunii (rotunjită la oră întreagă,
0-8h — constrângerea existentă pe `operatiuni.ore_lucru`), editabile de admin.
La „Confirmă": insert în `operatiuni` (cu `utilaj_id`/`sesiune_inceput`/
`sesiune_sfarsit` completate) + `operatiuni_substante`, exact ca la
înregistrarea manuală din ParcelaPanel — nicio funcție privilegiată nouă
pentru scriere, se bazează pe aceleași politici RLS care oricum permiteau deja
admin_ferma/admin_central să insereze operațiuni.
`components/LayoutShell.tsx`: link nou „Activități parcele" în meniu, vizibil
pentru admin_central + admin_ferma.

**Limitare cunoscută**: pragul de `ore_lucru` rămâne întreg (0-8), ca la
înregistrarea manuală — o sesiune de, de exemplu, 22 de minute rotunjește la
0h lucrate (dar tot apare în coadă, pentru vizibilitate; Radu poate ajusta
manual din formular înainte de confirmare). Dacă apare nevoia unei precizii
mai fine, `sesiune_inceput`/`sesiune_sfarsit` păstrează intervalul exact și
pot fi refolosite pentru un calcul mai precis mai târziu, fără migrare nouă.

**Notă pentru F1 Medgidia**: funcționează doar pentru ferme cu parcele care au
deja conturul desenat pe hartă (`poligon_harta`) — Radu a menționat că mai are
de configurat parcelele acolo; până atunci, `/activitati-parcele` arată un
mesaj explicit ("fermă fără parcele desenate"), nu o listă goală ambiguă.

### 5y. Consum zilnic per utilaj + red flag pe consum nejustificat de orele lucrate (2026-09-22)
Cerere Radu: vrea să vadă, per utilaj, cât a consumat în fiecare zi, și un
steag roșu automat când consumul nu e justificat de orele de funcționare din
ziua respectivă.

`supabase/functions/get-combustibil-report/index.ts` (v8): pe lângă
evenimentele izolate deja calculate (realimentări / scăderi suspecte), acum
se calculează și, per utilaj, un total de consum PE ZI (ziua locală România)
+ orele de funcționare din aceeași zi:
- `consumZilnicSiRedFlag()` reface, din aceleași citiri deja încărcate pentru
  utilajul respectiv (fără query suplimentar), două sume pe zi: litrii
  consumați (din intervalele dintre extreme, doar scăderile) și orele de
  funcționare (din citirile brute consecutive cu `contact=true`, aceeași
  convenție ca `get-utilaj-istoric-parcele` / secțiunea 5w).
- Fiecare interval se atribuie zilei locale a ÎNCEPUTULUI lui — o
  simplificare asumată: un interval care traversează miezul nopții se
  atribuie integral zilei de start, nu împărțit proporțional (aceeași
  simplificare ca la orele/zi din `get-utilaj-istoric-parcele`).
- Steag „nejustificat" pe zi, reutilizând EXACT pragurile deja stabilite cu
  Radu (secțiunea 5w), acum la nivel de zi întreagă, nu doar per eveniment:
  - ore funcționare = 0 ȘI consum > 15 L (prag de zgomot) → utilajul n-a
    funcționat deloc în ziua aia, dar nivelul a scăzut;
  - ore funcționare > 0 ȘI consum/oră > 15 L/h (prag plauzibil) → consumul nu
    se justifică prin cât a lucrat.
- E complementar cu „scăderi suspecte", nu duplicat: acolo se prinde un salt
  BRUSC izolat; aici se prinde și cazul unor scăderi mici, distribuite pe
  parcursul zilei, care per eveniment nu trec pragul, dar însumate pe zi
  depășesc consumul plauzibil pentru orele lucrate.
- Răspunsul per utilaj capătă `consum_zilnic: [{data, consum_litri,
  ore_functionare, consum_pe_ora, nejustificat}]` (sortat descrescător) și
  `zile_nejustificate` (număr, pentru sumar rapid).

`app/combustibil/CombustibilScreen.tsx`: coloană nouă „Consum zilnic
nejustificat" (numărul de zile flagged, roșu dacă > 0) în tabelul principal;
„Detalii" per utilaj arată acum și un tabel zi-cu-zi (zi, ore funcționare,
consum, consum/oră), cu rândurile nejustificate evidențiate roșu și motivul
afișat inline.

### 5z. Filtru dropout senzor combustibil — raport Steyr 4105 "de speriat" era fals (2026-09-22)
Radu a trimis screenshot cu raportul `/combustibil` pentru Steyr 4105 (Săbăreni):
2206.9L realimentat în 21 realimentări, 1930.3L "scăderi suspecte" în 18
evenimente, 5 zile marcate "nejustificat" cu rate de consum fizic imposibile
(până la 4739 L/h — un rezervor de 153L nu poate face asta). Întrebare: "verifică
dacă este adevărat".

**Verificare pe datele brute din `combustibil_citiri`** (utilaj_id
`8717c223-79ca-4a96-8ff9-e6a48e07d62e`, tanc 153L): senzorul DUT-E are
dropout-uri tranzitorii în care raportează 0L timp de câteva citiri consecutive
(secunde), apoi revine singur la nivelul dinainte. Exemplu găsit, care se
potrivește exact cu un eveniment din screenshot (21.09.2026, ora 10:36):
```
10:36:15  105.1L  contact=false
10:36:42    0.0L  contact=true   <- rafală de 6 citiri la 0L, 15 secunde
10:36:57    0.0L  contact=true
10:37:11  104.1L  contact=true   <- revine singur, 56s mai târziu
```
`extrageExtreme()` (algoritmul care comprimă citirile în puncte de întoarcere)
citea fiecare asemenea puseu ca o pereche reală "scădere suspectă" +
"realimentare", de zeci-sute de litri fictivi.

**NU e specific acestui utilaj.** Verificare pe toată flota (ultimele 10 zile,
citiri = 0L): John Deere 5403 — 5218/5378 (97%!), Belarus 1523.3 — 4323/13723
(31%), Steyr 4105 — 2411/15233 (16%), Steyr 4100 Kompakt — 465/4341 (11%), și
alte câteva utilaje cu procente mai mici. E o problemă sistemică de telemetrie
(senzor DUT-E și/sau lanțul Traccar → `sync-traccar-fuel`), nu un caz izolat.

**Fix (`get-combustibil-report` v9)**: funcție nouă `eliminaDropoutTranzitoriu`,
aplicată pe citiri ÎNAINTE de `extrageExtreme()`. Regulă: o rafală de citiri
≤5L se elimină complet din calcul DOAR dacă citirea de dinainte și prima
citire de după rafală sunt apropiate (diferență ≤15L) și la mai puțin de 5
minute distanță ("revine la fel", deci dropout, nu rezervor gol real). Dacă
rezervorul chiar rămâne gol (nu revine în 5 minute, sau nu există citire de
comparat înainte/după), citirile NU se elimină — nu vrem să ascundem un
rezervor cu adevărat gol sau un furt real doar pentru că seamănă parțial cu
tiparul de dropout.

Verificat după deploy: pe zilele problematice (21-22 Sept), după eliminarea
rafalelor de dropout, nivelurile rămase pentru Steyr 4105 sunt toate în banda
plauzibilă 66-159L (sub capacitatea de 153×1.05=160.65L) — fără citiri
aproape-zero izolate rămase.

**Aplicabilitate**: fix-ul e local în `get-combustibil-report` (evenimente +
consum zilnic/red-flag, secțiunea 5y). `get-sesiuni-detectate` și
`get-utilaj-istoric-parcele` (secțiunea 5x) NU sunt afectate de acest bug —
folosesc poziția GPS (lat/lon) și `contact`, nu `nivel_litri`, din aceleași
citiri brute.

**Răspuns către Radu**: raportul arătat NU reflectă furt sau consum real —
e artefact de telemetrie. Numerele corectate (după fix) sunt de încredere;
dacă apar în continuare zile/evenimente marcate suspecte după acest fix, ele
merită investigate ca reale.

### 5aa. Filtru zgomot senzor combustibil, v2 — generalizat (2026-09-22)
Continuare a secțiunii 5z. Radu a arătat cu Traccar Replay că utilajul Steyr
4105 chiar lucra masiv în perioadele marcate "suspecte" de v9 — deci volumul
mare de citiri NU era semnul problemei (corectare adusă în conversație, nu
doar în cod). Investigând mai departe pe raportul live, tot pe Steyr 4105,
au ieșit la iveală DOUĂ tipare de zgomot distincte, nu unul:

**(a) Excursii de amplitudine mare, nu doar spre 0** — pe 15-16.09.2026,
senzorul a produs citiri haotice pe o plajă largă (0L, dar și 53.7, 107.4,
121.3, 137.8L — plus valori peste capacitate, deja eliminate de filtrul de
capacitate) timp de peste 2 ore, fiecare revenind rapid (secunde până la ~9
minute) la nivelul dinainte. Filtrul v9, limitat strict la citiri ≤5L, nu
prindea excursiile mai mari (ex. 121.3L), care „contaminau" ancora folosită
pentru verificarea rafalelor de 0 învecinate — motiv pentru care raportul tot
arăta evenimente fictive (`-121.3L`, `+53.7L`, `-107.4L`, `+107.4L`...) chiar
și după fix-ul din 5z, exact la orele 17:23-17:46 din 15.09, confirmate de
Radu ca fiind reale mișcări GPS ale utilajului, nu perioade suspecte.

**(b) Zgomot fin, continuu (1-8L), care nu revine niciodată complet** — o
oscilație lentă în jurul unei valori, prezentă chiar și cu utilajul staționat
(contact=false) — vizibilă pe 17.09.2026 ora 07:25-07:45, unde nivelul
fluctuează ±1-5L la fiecare câteva secunde fără nicio activitate a
motorului. Fiecare pas individual e sub pragul de eveniment (15L), deci
algoritmul vechi de extrase-extreme (fără histerezis) trata FIECARE inversare
ca o schimbare reală de direcție — iar `consumZilnicSiRedFlag` aduna fiecare
scădere, oricât de mică, fără să scadă urcările simetrice care o compensau.
Pe o zi cu mii de citiri, sutele de asemenea oscilații mici se adună fals la
sute de litri "consumați" (exact tiparul raportat: 292.6L în doar 1.3h ore
reale de funcționare, pe un rezervor de 153L).

**Fix (`get-combustibil-report` v10)**:
- `eliminaFluctuatiiTranzitorii` (generalizare a `eliminaDropoutTranzitoriu`
  din v9): verifică "revine la loc" pentru ORICE salt peste
  PRAG_MINIM_EVENIMENT_L (15L), nu doar pentru valori ≤5L; fereastra de timp
  a fost lărgită de la 5 la 15 minute, pe baza golului real de ~9 minute
  observat între citiri plauzibile în timpul unei rafale de zgomot.
- `extrageExtreme` rescris cu HISTEREZIS (algoritmul clasic "zigzag" de
  detecție a extremelor pe semnale zgomotoase): un nou punct de întoarcere se
  confirmă doar când seria inversează cu cel puțin PRAG_ZGOMOT_L (5L) față de
  candidatul curent — o oscilație mai mică nu mai fragmentează seria în
  extreme false.

Cele două fixuri sunt complementare: (a) prinde salturile mari care revin
(rafale/excursii izolate de amplitudine mare), (b) prinde zgomotul mic
continuu care nu revine niciodată dar nici nu reprezintă o tendință reală.
Trasat manual pe date reale (SQL) pentru ambele cazuri raportate de Radu
înainte de deploy — verificare vizuală, nu doar teoretică.

**Notă pentru viitor**: dacă apar în continuare rapoarte "de speriat" pe alte
utilaje, primul pas e tot verificarea manuală pe `combustibil_citiri` brut —
tiparul de zgomot pare specific senzorului DUT-E/lanțului Traccar și posibil
prezent, în grade diferite, pe toată flota (vezi 5z pentru procentele pe
utilaj).

### 5ab. Semnalul de contact e nesigur — orele de funcționare completate cu mișcare GPS (2026-09-22)
Continuare a secțiunilor 5z/5aa. După fixurile de zgomot pe `nivel_litri`,
raportul pentru Steyr 4105 tot arăta rate "peste plauzibil" (81-203 L/h) pe
zile în care Radu a confirmat că utilajul chiar lucra ore întregi ("azi nu
cred ca a furat cineva motorina, probabil asta e consumul normal al
utilajului in sarcina"). Root cause, GĂSIT DIFERIT de zgomotul pe combustibil:
**semnalul de `contact` (ignition) e el însuși nesigur** pe acest lanț de
telemetrie — verificare SQL pe 18.09.2026, 05:00-13:00 UTC: utilajul a avut
sute de poziții GPS distincte pe oră (mișcare reală, continuă — confirmată și
de Radu cu Traccar Replay) dar `contact=true` apărea în doar câteva citiri pe
oră, uneori deloc într-o oră întreagă cu 47 de poziții diferite. Rezultat:
orele calculate DOAR din contact (0.72h acea zi) erau de ~7.5x mai mici decât
orele reale de funcționare (5.47h, calculate incluzând mișcarea GPS) — ceea
ce umfla artificial rata L/h calculată (141.8L / 0.72h = 202 L/h fals, vs.
141.8L / 5.47h ≈ 26 L/h, plauzibil pentru un tractor sub sarcină).

**Fix (`get-combustibil-report` v11)**: un pas între două citiri brute
consecutive contează acum ca funcționare dacă ORICARE dintre semnale o
confirmă — `contact=true` SAU utilajul s-a deplasat ≥20m între cele două
citiri (`intervalInFunctionare`, distanță aproximată prin proiecție plană
simplă). Aplicat atât la clasificarea evenimentelor (scădere suspectă vs.
normală) cât și la calculul orelor din consumul zilnic. Interfața `Citire` +
query-ul au fost extinse cu `latitudine`/`longitudine` (fetch-uite deja de la
`combustibil_citiri`, doar nefolosite până acum în acest raport).

**Notă importantă, NEREZOLVATĂ încă**: același semnal de `contact` e folosit
STRICT (fără fallback pe mișcare) în `get-sesiuni-detectate`
(activități-parcele, secțiunea 5x) — decizia lui Radu a fost explicit "Da,
strict" pentru contact=true pe toată durata unei sesiuni detectate. Dacă
`contact` flichează fals în timpul lucrului real (exact tiparul găsit aici),
e posibil ca sesiunile GPS detectate acolo să fie fragmentate incorect sau
chiar pierdute (sesiune sub pragul de 10 minute din cauza unei întreruperi
false de contact în mijlocul lucrului real). NU s-a investigat/corectat încă
— necesită o decizie separată a lui Radu, pentru că "strict contact" a fost
ales intenționat ca să excludă exact cazul opus (utilaj remorcat/mutat cu
motorul oprit). O eventuală relaxare (contact SAU mișcare) ar trebui
cântărită cu grijă față de acel risc.

### 5ac. get-sesiuni-detectate v2 — fallback pe mișcare GPS, sub observație până la 1 octombrie (2026-09-22)
Continuare directă a secțiunii 5ab: aceeași instabilitate a semnalului
`contact` găsită la `get-combustibil-report` afecta și `get-sesiuni-detectate`
(coada „Activități parcele", secțiunea 5x), care folosea `contact=true`
STRICT pe toată durata unei sesiuni.

**Cuantificare pe Săbăreni (10 zile, utilaje cu parcele desenate)**: am
reconstruit „rulajele" de `contact=true` așa cum le vede algoritmul. Pentru
Steyr 4105: 1766 rulaje candidate, din care 1760 (99.7%) sub pragul de 10
minute cerut de Radu — dispar tăcut din coadă; rămân doar 6 sesiuni
raportabile, însumând 11.8h din 10 zile, deși utilajul a lucrat continuu ore
în șir în zile individuale (confirmat separat prin Traccar Replay, secțiunea
5aa). Verificare pe restul flotei din Săbăreni a arătat același tipar, cu
severitate diferită per utilaj (de la aproape total-nefuncțional, ca Steyr
4105, la doar parțial afectat, ca Belarus 1523.3) — corelat cu problema deja
cunoscută de fiabilitate a senzorului (secțiunea 5z).

**Fix (`get-sesiuni-detectate` v2)**: adăugat `intervalInFunctionare()`,
identic cu cel din `get-combustibil-report` v11 — un interval contează ca „în
funcțiune" dacă `contact=true` LA ÎNCEPUT SAU utilajul s-a mișcat efectiv
≥20m (`PRAG_MISCARE_METRI`) până la citirea următoare. Garda inițială a lui
Radu (un utilaj parcat cu motorul oprit nu trebuie să apară ca „operațiune")
rămâne valabilă: fără mișcare reală ȘI fără contact, intervalul tot nu
contează. Rămâne o mențiune cunoscută: un utilaj REMORCAT cu motorul oprit
poate trece pragul de mișcare — același compromis deja acceptat la v11.

**Decizie Radu**: algoritmul (v2) rămâne SUB OBSERVAȚIE până pe 1 octombrie
2026 — se urmăresc sesiunile produse (`/activitati-parcele`) pentru eventuale
anomalii (sesiuni greșit atribuite, falsuri din remorcare, parcele greșite
etc.) înainte de decizia finală: rămâne așa sau se mai ajustează.

**Notă tehnică**: `get-sesiuni-detectate` nu exista în `supabase/functions/`
din repo (fusese livrat direct pe Supabase, fără commit, la 5x) — codul
curent (v2) a fost adus acum în git odată cu acest fix.

### 5ad. get-combustibil-report v12 — eliminare steaguri roșii, consum mediu ponderat, teste până la 30 septembrie (2026-09-22)
Continuare directă a 5aa/5ab: chiar și după v11, rămâneau zile flagged „peste
consumul plauzibil" (20-26 L/h) pe un prag fix (`MAX_PLAUSIBLE_CONSUM_L_PE_ORA
= 15 L/h`) ales fără date reale. Am verificat traseul GPS (aceleași citiri
sincronizate din Traccar) pentru Steyr 4105 pe zilele flagged (17, 18, 21, 22
sept.) — utilajul chiar lucra extensiv (40-55 km/zi, 800-900 poziții GPS
distincte), consumul nu era artefact, doar pragul era prea conservator pentru
un utilaj de talia asta sub sarcină grea.

**Decizie Radu**: „nu stiu cum trebuie facut" — deci, până avem date reale
suficiente, s-a eliminat complet logica de steag roșu bazată pe
`MAX_PLAUSIBLE_CONSUM_L_PE_ORA` (constanta rămâne în cod doar ca referință
istorică, nefolosită). Perioadă de TESTE până pe 30 septembrie 2026: se strâng
date reale de consum per utilaj, apoi se decide un prag calibrat (posibil
per-utilaj), nu o presupunere.

**Fix (`get-combustibil-report` v12)**:
- `consum_zilnic` (per zi) nu mai are `nejustificat` — doar cifrele brute
  (ore funcționare, consum, consum/oră). O zi cu 0 ore de funcționare rămâne
  cu `consum_pe_ora: null` (nu se calculează nimic, cerința explicită a lui
  Radu).
- `scaderi_suspecte` → redenumit `scaderi_mari`, clasificare pe prag FIX
  (>15L), nu mai depinde de rata L/h — listă informativă, fără stilizare
  roșie în UI.
- Nou câmp per utilaj: `consum_mediu_ponderat_l_pe_ora` = suma consumului pe
  zilele cu ore de funcționare > 0, împărțită la suma acelorași ore (zilele
  cu 0 ore nu participă la calcul — evită împărțirea la zero și distorsiunea
  mediei). null dacă utilajul n-a funcționat deloc în perioadă. Asta e
  cifra pe care mergem mai departe, per Radu.
- Singurul steag rămas activ în raport: diferența manual vs sondă
  (`diferenta_semnificativa`) — nu depinde de pragul de plauzibilitate în
  discuție, rămâne o verificare încrucișată validă.

`CombustibilScreen.tsx`: coloana „Consum zilnic nejustificat" → „Consum
mediu (L/h)" (afișează `consum_mediu_ponderat_l_pe_ora`); coloana „Scăderi
suspecte" → „Scăderi mari", fără roșu/⚠️; rândul din tabelul principal nu
mai e evidențiat roșu; tabelul zi-cu-zi din „Detalii" arată doar cifrele,
plus o linie cu media ponderată a perioadei. Textul explicativ de sus a fost
actualizat să menționeze perioada de teste.

**Următorul pas** (nefăcut încă): pe la 30 septembrie 2026, cu date reale
adunate, se decide un prag de plauzibilitate calibrat pe consumul mediu
ponderat real al fiecărui utilaj — posibil diferit per utilaj, nu un singur
prag fix pentru toată flota.

### 5ae. get-combustibil-report v13 — bug de atribuire pe zi + optimizare CPU (2026-09-23)
Radu a semnalat un caz absurd în raport: utilajul Belarus 1523.3 0227
(Săbăreni) apărea pe 19 septembrie cu „0.3h funcționare, 69.5L consum,
231.7 L/h" — evident imposibil pentru un motor Diesel.

**Root cause (confirmat prin reconstrucție Python bit-cu-bit a algoritmului
v12, pe datele brute din `combustibil_citiri`)**: NU e o problemă de senzor.
E un bug de ATRIBUIRE PE ZI. Un interval extremă-la-extremă poate acoperi mai
multe zile (gol de date, senzor „înțepenit" ore în șir etc.) — în cazul
semnalat, o scădere de -69.5L s-a întins din 19 septembrie 14:38 (ora
României) până în 22 septembrie 08:40. `consumZilnic` (v12) punea TOT
consumul intervalului pe ziua lui de ÎNCEPUT (19 sept), în timp ce orele de
funcționare erau (corect) distribuite zi cu zi din citirile brute — pe 19
sept au căzut doar 0.3h din cele 6.5h ale intervalului, restul pe 21-22 sept,
unde utilajul chiar a lucrat ore în șir. De-aici raportul absurd de 231.7 L/h
pe o zi cu aproape zero activitate.

Important: **media ponderată pe toată perioada NU era afectată** (aceiași
litri, aceleași ore, doar atribuite pe zile greșite în tabelul zilnic) — doar
detalierea pe zi arăta greșit.

**Fix (v13)**: `consumZilnic` distribuie acum scăderea fiecărui interval
PROPORȚIONAL cu orele de funcționare ale fiecărei zile ÎN ACEL interval (nu
mai integral pe ziua de start). O zi fără nicio oră de funcționare în
interval nu mai primește nimic din consum. Verificat pe cazul semnalat: 19
septembrie scade de la 69.5L/231.7 L/h la ~3L/~12 L/h, iar cea mai mare parte
din cele 69.5L se mută pe 21-22 septembrie.

**Bonus găsit în aceeași investigație — bug de disponibilitate**: în logurile
funcției (`mcp__Supabase__query_logs`, `source = 'function_logs'`) apăreau
erori intermitente `"CPU Time exceeded"` (~2043ms folosiți dintr-un buget
~2000ms), cauzând răspunsuri HTTP 546 și mesajul generic „Eroare la
încărcarea raportului." văzut de Radu prin screenshot. Suspect principal:
`ziuaLocala()` recrea `Intl.DateTimeFormat` (construcție scumpă) la FIECARE
apel, deși se cheamă de mii de ori per cerere, pe toată flota calibrată.
Scos formatter-ul o singură dată la nivel de modul (v13) — comportament
identic, mult mai ieftin de rulat. Neconfirmat 100% ca soluție completă —
de urmărit dacă mai reapare eroarea.

### 5af. get-combustibil-report v14 — interval custom + context calibrare sonde (2026-09-23)
Continuare directă a 5ae: la verificarea pe toată flota (16 utilaje, 14 zile),
câteva utilaje arătau L/h zilnic complet imposibil (Faresin FH 2500: 730 L/h
într-o zi; Solis S26+: 250 L/h; Bobcat S250: 39.6 L/h mediu). Radu a explicat
cauza reală: **săptămâna 14–21 septembrie 2026 s-a calibrat sonda pe fiecare
utilaj pe rând** (ultimul, John Deere, luni 21 sept) — procedura umple
rezervorul în pași cunoscuți (ex. câte 10L) cu utilajul STAȚIONAT, ceea ce
generează exact tiparul găsit (salturi mari, repetate, la valori rotunde). NU
e un bug de algoritm — e perioada de calibrare amestecată cu funcționarea
reală. Utilajele Autostack, Belarus 1221.3, Korea MT3.50 și Bobcat S250 nu
s-au mișcat deloc de la calibrare încoace.

**Verificare**: am reluat analiza fleet-wide restrângând la 22 septembrie
încoace (excluzând perioada de calibrare) — toate cazurile anterior absurde
dispar sau devin plauzibile (Faresin FH 2500: 3.2 L/h în loc de 730; Solis,
Bobcat, Autostack, Belarus 1221.3, Korea: fără date noi de la calibrare —
confirmă că n-au fost mișcate). Singura excepție notabilă: **Faresin FR02**
rămâne cu cifre mari (30.3 L/h mediu, vârf 57.6 L/h) chiar și după 22
septembrie — NU explicat de calibrare, de verificat separat (posibil consum
real mare sub sarcină, ca la Steyr 4105 — vezi 5x/5aa — sau o problemă
distinctă).

**Fix (v14) — interval custom în raport**: în loc să ștergem istoricul brut
din `combustibil_citiri` (rămâne util ca audit al calibrării), raportul
primește acum un interval CUSTOM ales dintr-un calendar (`de_la` + opțional
`pana_la`, zile calendaristice România, gestionate corect indiferent de ora
de vară/iarnă), pe lângă presetul „Ultimele N zile". UI: două `<input
type="date">` + buton „Aplică" în `CombustibilScreen.tsx`, cu o notă
explicativă despre perioada de calibrare și recomandarea de a alege 22
septembrie încoace pentru cifre de încredere.

### 5ag. Pagină nouă „Realimentări utilaje" — comparație sondă vs manual pe o zi aleasă (2026-09-23)
După ce am scos coloanele Manual/Diferență din `/combustibil` (Radu: raportul
se bazează doar pe sondă), Radu a cerut un instrument separat pentru
verificare punctuală: un buton unde alege o dată și scoate un raport doar cu
realimentările acelei zile, ca să compare cu ce a înregistrat operatoarea.

Pagină nouă `/realimentari-utilaje` (admin_central, link în meniu lângă
Combustibil): un `<input type="date">` + buton „Generează raport", care
afișează două liste una lângă alta pentru ziua aleasă —
- **Detectate de sondă**: reutilizează `get-combustibil-report` (v14, interval
  custom `de_la=pana_la=<ziua aleasă>`), extrăgând doar `realimentari` din
  fiecare utilaj.
- **Înregistrate manual**: interoghează direct `alimentari_utilaje` pentru
  aceeași fereastră de timp (limitele zilei interpretate în fusul orar al
  browserului, la fel ca la înregistrarea manuală).

Fără diff automat — e o verificare vizuală, punctuală, nu un steag (consistent
cu decizia de a nu mai calcula automat diferența sondă-manual).

### 5ah. get-combustibil-report v15 — bilanț de masă în loc de sumă pe extreme (2026-09-23)
Radu a semnalat: Faresin FR02 (Săbăreni), 22 septembrie — „a funcționat 8.7h,
cu un consum de 25.6L/h, doar că nu are rezervor de 222 litri, nu apare
realimentare". Corect observat: 8.7h × 25.6L/h ≈ 223L, imposibil pentru un
tanc de 120L fără o realimentare în ziua respectivă — și totuși niciuna nu
apărea în listă.

**Anchetă** (citiri brute 21-23 sept, replicat exact algoritmul deployat):
nivelul acestui senzor oscilează continuu cu 5-14L în sus și în jos (probabil
sloshing/vibrație — nu e tiparul de calibrare de la 5af, nici dropout-ul de la
5z) — sub pragul de 15L de eveniment. Consecință directă a modului în care
calcula `consumZilnic`: fiecare mică SCĂDERE dintre extreme (chiar 5-6L) se
aduna integral ca și consum, dar mica CREȘTERE care o urma imediat (sloshing-ul
revine) nu ajungea niciodată la pragul de 15L ca să fie recunoscută drept
realimentare — deci era pur și simplu ignorată. Rezultat: zgomotul care se
anula practic singur pe parcursul zilei era numărat ca și consum de-a lungul
întregii lui amplitudini, de multe ori la rând.

Cifre concrete, 22 septembrie: suma tuturor scăderilor dintre extreme = 222.7L
(cifra din raport) — dar nivelul măsurat efectiv a scăzut cu doar **10.5L**
între prima citire a zilei (45.1L, 08:10) și ultima (34.6L, 19:27). Pe tot
intervalul 21-23 sept: suma scăderilor între extreme = 568.9L, suma
creșterilor = 531.7L — aproape egale, deci aproape tot ce se aduna ca
"consum" era de fapt zgomot care se compensa singur, nu combustibil ars.

**Fix**: consumul (atât pe zi cât și pe toată perioada cerută) nu se mai
calculează însumând fiecare scădere extremă-la-extremă, ci prin BILANȚ DE
MASĂ — nivelul primei citiri minus nivelul ultimei citiri (al zilei / al
intervalului), plus realimentările confirmate (≥15L) petrecute în acel
interval. Complet imun la orice amplitudine de zgomot sub pragul de
realimentare, pentru că ignoră traseul dintre cele două capete și contează
doar ce s-a măsurat efectiv la capete. Verificat pe cazul semnalat: 22
septembrie scade de la 222.7L/25.6 L/h la **10.5L/~1.2 L/h** — plauzibil
pentru acest utilaj. Pe 21 septembrie (zi cu o realimentare reală de 16.2L
confirmată) rezultă 35.6L consumate, pe 23 (fereastră parțială de date,
doar până la 10:13) 25.8L, inclusă o realimentare de 15.2L.

Efect secundar, intenționat: o scădere mare (`scaderi_mari`, >15L) intră acum
și ea în consumul total — înainte era exclusă din `consum_normal_litri`,
tratată doar informativ. Corect așa, fizic reprezintă combustibil scăzut real
din rezervor; rămâne vizibilă separat, pentru control, în caz că era o eroare
de senzor și nu consum real.

**Notă operațională**: acest bug de dublă numărare a zgomotului nu e limitat
la Faresin FR02 — poate afecta (mai discret, cu amplitudini mai mici) orice
utilaj cu senzor mai zgomotos decât pragul de 5L de histerezis. Bilanțul de
masă din v15 elimină problema pentru toată flota, nu doar pentru cazul
semnalat.

**Notă separată, găsită cu ocazia asta**: fișierul `index.ts` din git nu avea
de fapt schimbările de backend din v14 (interval custom) — commit-ul `5061a41`
a inclus doar `CombustibilScreen.tsx` și `NOTES.md`, funcția fusese deployată
direct în Supabase fără să ajungă și în repo. Commit-ul de acum include atât
codul v14 lipsă din git, cât și fix-ul v15 de mai sus, ca să rămână
sincronizate.

### Foi de parcurs redesenate + separare navigare flotă/utilaje (2026-09-23)

Radu a atașat raportul PDF „Foaie de parcurs" al firmei care monitoriza
flota auto înainte de a trece pe aplicația proprie (AROBS Track GPS), ca
inspirație, și a cerut (1) o separare clară în navigare/UI între flota de
mașini și utilaje, și (2) un raport de foaie de parcurs mai bun — fie ca cel
AROBS, fie o propunere proprie.

**Decizii confirmate de Radu** (3 întrebări):
- Adrese pe traseu: DA, via geocodare gratuită (Nominatim/OpenStreetMap).
- Rezumat flotă: DA — pagină de rezumat lunar (toate mașinile) + detaliu
  per mașină (ca înainte).
- Separare navigare: pagină proprie „Flotă auto" cu carduri, nu meniu
  expandat.

**Adrese pe traseu — `sync-traccar-masini` v2**: la momentul în care o
cursă pornește (INSERT) și la momentul în care se închide prima dată
(`data_ora_stop` trece din NULL în nenul), se face o geocodare INVERSĂ
(coordonate → adresă text) prin Nominatim (gratuit, OpenStreetMap) și se
salvează în `curse.adresa_pornire` / `curse.adresa_sosire`. O singură dată
per capăt de cursă, nu recalculat la fiecare rulare de cron cât cursa e
încă deschisă. Respectă politica de utilizare Nominatim (~1 cerere/secundă,
User-Agent obligatoriu) — volum mic (câteva curse finalizate per rulare de
5 min), deci throttling-ul e neglijabil. Eșec de geocodare → NULL, nu
blochează salvarea cursei; UI arată „—". Coloane noi pe `curse`:
`adresa_pornire`, `adresa_sosire` text, plus `latitudine_start`/
`longitudine_start` numeric (rețin capătul de plecare al unei curse încă
deschise, ca funcția să nu recitească tot lanțul de poziții la fiecare
rulare doar ca să afle unde a pornit).

**„Km cumulat"**: pe foaia de parcurs detaliată (`get-foaie-parcurs` v2),
fiecare cursă arată acum și suma GPS a tuturor curselor mașinii de la
începutul monitorizării, până la și inclusiv cursa respectivă. Explicit
NU e un odometru real — n-avem integrare hardware pentru asta — e un reper
relativ, calculat strict din traseele GPS. Etichetat clar așa în UI.

**Rezumat flotă — funcție nouă `get-rezumat-flota`**: un rând per mașină
activă (nume, nr. înmatriculare, total km, număr curse, număr nevalidate)
pentru luna cerută. Devine ecranul implicit al paginii `/foi-parcurs`;
„Vezi foaia de parcurs" pe un rând trece la foaia detaliată a mașinii
respective (fost singurul mod de a vedea raportul).

**Separare navigare — pagină `/flota-auto`**: pagină de start cu carduri
(Mașini, Curse, Foi de parcurs, Alerte, Zone), rol-aware — admin_ferma vede
doar Mașini + Curse (ca și înainte), admin_central vede tot. În
`LayoutShell.tsx`, secțiunea „Flotă auto" din meniu (care avea legături
individuale către Mașini/Curse/Foi de parcurs/Alerte) devine un singur link
către `/flota-auto`. Legătura separată „Zone" din secțiunea „Administrare"
a fost eliminată din meniu — Zone (geofences) e fleet-specific (folosit
doar pentru alertele mașinilor), acum accesibil doar prin cardul din
`/flota-auto` (admin_central).

**Migrații aplicate live** (`curse_adresa_pornire_sosire`,
`curse_coordonate_start`): adaugă cele 4 coloane de mai sus pe `curse`. La
momentul aplicării, tabelul `curse` era complet gol (0 rânduri) — nu a fost
nevoie de backfill.

**Funcții deployate**: `sync-traccar-masini` v2, `get-foaie-parcurs` v2,
`get-rezumat-flota` (nouă) — toate verificate cu `get_edge_function` după
deploy, conținutul livrat corespunde exact cu sursa intenționată.

### Flotă auto (mașini de pasageri) — modul complet construit (2026-08-27)
Scop: doar foi de parcurs (trip logs) + geofencing/alerte viteză, fără
monitorizare combustibil, fără abonament la alt provider GPS — reutilizează
Traccar-ul existent (http://135.181.45.175/).

**Hardware**: 25x Teltonika FMC130 + 25x SIM-uri de date, deja achiziționate.
- Opțiuni comparate: FMC920 (cel mai simplu/ieftin, suficient pentru tracking + foi de
  parcurs), FMC130 (intrări/ieșiri configurabile în plus, input negativ, input impuls),
  FMC125 (cel mai avansat, RS232/RS485 — nefolosit aici, gândit pentru senzori externi).
- **Decizie finală: FMC130** — motiv: preț bun (50 EUR/buc în România), consultanță și
  garanție locală incluse. Se configurează identic în Traccar (IMEI + device nou),
  funcționează la fel pentru rapoarte de traseu.

**Decizii de flux** (stabilite cu Radu înainte de implementare):
- Curse detectate **automat** din segmente ignition on/off (ca orele de funcționare
  de la utilaje) — șoferul NU pornește/oprește manual nimic.
- Km oficiali = calculați automat din traseul GPS (haversine cumulat), nu introduși
  manual de șofer.
- Fiecare mașină are un **șofer implicit** (`masini.sofer_implicit_id`), editabil din
  `/masini` — cursele noi se atribuie automat lui la detectare.
- Flotă alocabilă pe ferme (**2026-08-28**, revizuit — inițial gândită ca flotă
  centrală, schimbat la cererea lui Radu): `masini.ferma_id`, opțional — o
  mașină nealocată rămâne în „pool central" (vizibil doar admin_central).
  Admin_central face alocarea din `/masini`. Rolul **admin_ferma existent**
  (cel de pe parcele/utilaje/substanțe) e reutilizat — nu s-a creat un rol
  nou — și vede DOAR mașinile fermei lui, fără hartă live, fără editare;
  poate doar introduce **bonuri de combustibil** (tabelul nou
  `bonuri_combustibil_masini`: dată, litri, preț/litru, sumă totală, stație,
  km la bord, notă) pentru mașinile fermei lui, din același `/masini`.

**Schema** (`supabase/schema-masini.sql`, aplicată direct prin Supabase MCP):
tabele noi `masini`, `masini_pozitii`, `curse`, `geofences`, `alerte` + RLS
(admin_central vede/gestionează tot; rolul nou `sofer` vede/completează doar
cursele proprii, cu politică UPDATE care blochează modificarea după ce admin
setează `status = 'validata'`). Rolul `sofer` nu are constrângere CHECK în
bază (coloana `utilizatori.rol` e text liber, ca și până acum) — validat doar
în `admin-create-user` și în formularul din `/utilizatori`. **2026-08-28**:
migrația `flota_masini_alocare_ferme_si_bonuri_combustibil` a adăugat
`masini.ferma_id` (nullable, FK spre `ferme`) și tabelul
`bonuri_combustibil_masini` (RLS: admin_central gestionează tot; admin_ferma
vede/adaugă bonuri doar pentru mașinile fermei lui, editează/șterge doar
bonurile introduse chiar de el).

**Edge Function `sync-traccar-masini`** (cron, 5 min, `verify_jwt: false` —
la fel ca `sync-traccar-fuel`): într-o singură rulare — (1) sincronizează tot
istoricul de poziții noi din Traccar (aceeași strategie „from ultima citire
salvată" ca la utilaje, nu doar poziția curentă), (2) detectează curse din
segmentele ignition on/off și le ține „deschise" (`data_ora_stop = NULL`,
km actualizat progresiv) cât timp contactul rămâne pornit, (3) detectează
alerte de viteză (`masini.viteza_limita_kmh`, doar pe front crescător — nu
spamează la condus continuu peste limită) și de geofencing (ray-casting,
aceeași funcție ca `get-utilaj-istoric-parcele`, pe tabelul nou `geofences`).
Curse sub 60s ȘI sub 50m sunt considerate zgomot de contact și șterse automat.

**Alte Edge Functions noi**: `get-masini-positions` (hartă live `/masini`,
analog `get-utilaje-positions` dar cu viteză + cursă activă în loc de
combustibil), `get-foaie-parcurs` (date pentru raportul lunar per mașină,
`/foi-parcurs`). `admin-create-user` actualizată să accepte rolul `sofer`.

**Cron**: `sync-traccar-masini-5min` (`supabase/schema-cron-sync-traccar-masini.sql`),
aceeași formulă `net.http_post` + `app.settings.anon_key` ca la utilaje.

**Pagini noi**:
- `/masini` — pagină unică, două randări după rol (fără `AdminCentralGuard` în
  layout — control de acces în `MasiniScreen.tsx` + RLS, la fel ca `/curse`):
  - **admin_central**: listă + hartă live (`components/MasiniMapView.tsx`,
    analog `UtilajeMapView.tsx`) + formular adăugare mașină (nume, nr.
    înmatriculare, IMEI, șofer implicit, **fermă** — opțional, pool central
    dacă necompletat —, limită viteză) + editare inline per mașină (inclusiv
    realocare fermă).
  - **admin_ferma**: listă simplă a mașinilor alocate fermei lui (fără hartă,
    fără editare) + formular „Adaugă bon de combustibil" (mașină, dată,
    litri, preț/litru, sumă totală, stație, km la bord, notă) + istoric
    bonuri recente ale fermei.
- `/curse` — pagină unică, două randări după rol (fără `AdminCentralGuard` în
  layout, control de acces în `CurseScreen.tsx` + RLS): șofer vede carduri
  mobil-first cu formular de scop; admin vede tabel per mașină cu buton
  „Validează".
- `/foi-parcurs` (admin_central) — alege mașină + lună, generează tabel
  printabil (CSS `@media print`, fără dependință nouă de PDF — „Printează /
  Salvează PDF" e `window.print()`). **Nu e un formular fiscal oficial** —
  obligativitatea unui format anume de foaie de parcurs pentru deducere TVA a
  fost relaxată de ANAF; layout-ul acoperă câmpurile standard (dată, interval
  orar, șofer, scop, km, total), de confirmat cu contabilul dacă e nevoie de
  altceva.
- `/geofences` (admin_central) — desenare zone pe hartă (poligon prin click
  sau cerc, reutilizează `lib/geo.ts` — `generateCirclePolygon`,
  `distantaMetri`), tip alertă (intrare/ieșire/ambele), listă + activare/
  ștergere. Componentă nouă `components/GeofenceMapEditor.tsx`.
- `/alerte` (admin_central) — listă alerte (viteză + geofencing), filtru
  „doar necitite", marcare individuală/în masă ca citite.

**Navigare/roluri**: `lib/useUserRole.ts` extins cu `'sofer'`.
`lib/postLoginRedirect.ts`: sofer → `/curse` direct la login.
`components/LayoutShell.tsx`: meniu complet diferit pentru sofer (doar
„Cursele mele" + logout) față de admin (tot meniul + linkurile noi).

**Pași manuali rămași** (montaj fizic, nu se pot face din Claude):
1. Montare fizică FMC130 + SIM în fiecare mașină (25 buc).
2. Pentru fiecare: notează IMEI-ul, adaugă-l în Traccar (Devices → Add,
   Identifier = IMEI) — la fel ca la utilaje.
3. Adaugă mașina în aplicație din `/masini` (nume, nr. înmatriculare, IMEI,
   șofer implicit, limită viteză) — apare automat pe hartă și începe
   detectarea curselor la următorul ciclu de cron (max 5 min).
4. ~~Creează un cont cu rol Șofer pentru fiecare șofer~~ — decis
   **2026-08-31** să nu se creeze conturi de șofer (foaia de parcurs e doar
   acoperire ANAF, nu justifică overhead-ul); admin_ferma completează el
   scopul curselor din `/curse`, pentru mașinile fermei lui.
5. (Opțional) Desenează zonele de geofencing relevante din `/geofences`
   (ex. sediu, limite zonă de operare) — fără nicio zonă definită, doar
   alertele de viteză funcționează.
6. Secretele Traccar (`TRACCAR_URL`, `TRACCAR_USER`, `TRACCAR_PASSWORD`) sunt
   deja setate în Supabase (reutilizate de la modulul utilaje) — nimic nou
   de configurat acolo.

### Combustibil alocat pe parcele — cost de producție direct pe parcelă (2026-09-24)

Radu, pentru calculul prețului de producție: "este esențial să putem aloca
consumul de motorină al unui utilaj pe fiecare parcelă în parte [...] dacă
un utilaj a lucrat fragmentat pe o parcelă, vreau să știu doar cât a lucrat
în total pe parcela respectivă în intervalul dat, câtă motorină a consumat
în parcela respectivă în intervalul dat."

**Decizii confirmate de Radu** (2 întrebări):
- Unde apare defalcarea: pagină nouă dedicată **și** direct în Cost de
  producție (a ales ambele opțiuni — nu doar una). Raportul vechi
  „/combustibil" nu-l mai interesează ca raport principal.
- Interval de alocare per sesiune: exact intervalul GPS detectat (nu ore
  rotunjite manual).

**Ce face posibilă alocarea, fără nicio migrare nouă**: tabela `operatiuni`
avea deja `utilaj_id` + `parcela_id` + `sesiune_inceput`/`sesiune_sfarsit`,
completate când un admin confirmă din `/activitati-parcele` o sesiune de
lucru detectată automat din GPS (vezi 5x). Astea sunt exact granița de timp
de care era nevoie — tot ce a trebuit e cod nou de calcul, nu schemă nouă.

**`get-combustibil-parcele` (nou, `/combustibil-parcele`, admin_central
only)**: pentru un interval `de_la`/`pana_la` (implicit luna curentă) și
opțional o fermă, ia toate sesiunile confirmate din `operatiuni` din
interval; pentru fiecare, calculează bilanț de masă strict pe fereastra
`[sesiune_inceput, sesiune_sfarsit]`:
`consum_sesiune = max(0, nivel(început) − nivel(sfârșit) + realimentări_confirmate_în_interval)`,
folosind aceleași funcții de curățare a zgomotului senzorului
(`filtreazaCitiriPlauzibile`, `eliminaFluctuatiiTranzitorii`,
`extrageExtreme`) din v15 al `get-combustibil-report`. Sesiunile fragmentate
pe aceeași parcelă se însumează (ore + litri), exact cum a cerut Radu.
Utilajele fără senzor de combustibil calibrat arată doar orele per parcelă
(litri = null). Raportul mai arată, ca reper, consumul total cumulat pe zi
(bilanț de masă pe toată ziua, nu doar pe sesiuni confirmate) — diferența
față de suma alocată e motorină nealocată unei parcele (deplasare,
staționare, sesiuni neconfirmate încă).

**`get-cost-productie` v2**: două schimbări.
1. Algoritmul de consum lunar la nivel de fermă era o simplă sumă a
   scăderilor negative între citiri consecutive — aceeași eroare de
   dublă-numărare a zgomotului senzorului pe care v15 a corectat-o în
   `get-combustibil-report`. Înlocuit cu bilanț de masă pe lună calendaristică
   (`consumPeLuna`), la fel ca varianta pe zi/pe sesiune.
2. Fiecare rând fermă+lună are acum și `parcele: [...]` — manoperă,
   substanțe și motorină (calculată identic cu `get-combustibil-parcele`,
   pe aceleași sesiuni confirmate deja interogate) defalcate per parcelă —
   plus `combustibil_nealocat_litri` (motorină din bilanțul lunar care nu
   s-a putut atribui unei sesiuni confirmate).

**Front-end**:
- Pagină nouă `/combustibil-parcele` (`CombustibilParceleScreen.tsx`) —
  interval + fermă opțională, câte un tabel per utilaj cu parcelele
  lucrate (ore, litri, nr. sesiuni) + consumul zilnic total, opțional
  expandabil, ca reper. Înlocuiește `/combustibil` ca link din meniu
  (secțiunea Utilaje → „Combustibil pe parcele"); `/combustibil` (raportul
  vechi) rămâne funcțional la adresa lui, doar nu mai e legat din meniu.
- `CostProductieScreen.tsx`: fiecare rând fermă+lună e acum expandabil
  (click) și arată defalcarea pe parcele (manoperă/substanțe/motorină/total)
  plus motorina nealocată, dacă există.

**Fișiere**: `supabase/functions/get-combustibil-parcele/index.ts` (nou),
`supabase/functions/get-cost-productie/index.ts` (v2), `app/combustibil-parcele/`
(nou), `app/dashboard/cost-productie/CostProductieScreen.tsx`,
`components/LayoutShell.tsx`.

### Confirmare simplificată pe /activitati-parcele — doar fertilizare sau recoltare (2026-09-24)

Radu: "șefii de fermă nu trebuie să mai aleagă din listă tipul operațiunii
efectuate în parcele, decât pentru fertilizare solidă sau foliară, de unde
vor alege și ce substanță au folosit și cantitatea. Restul operațiunilor nu
mă mai interesează, cu excepția recoltării, unde vor introduce cantitatea
în mp de gazon recoltată. Recoltarea nu se poate face decât cu un anumit
utilaj de recoltare" — cere un checkbox în configurarea utilajelor ca să
marcheze utilajele de recoltare; la acestea, în loc de listă de operațiuni,
doar mp de gazon recoltat.

**Citire aplicată** (nicio ambiguitate rămasă nerezolvată nu a fost
verificată explicit cu Radu — implementat direct, de raportat dacă nu
corespunde): la confirmarea unei sesiuni GPS detectate din
`/activitati-parcele`,
- utilaj marcat „de recoltare" → fără nicio alegere de tip; un singur câmp
  nou, „Suprafață recoltată (mp)", obligatoriu; tipul salvat automat e
  `Recoltare`;
- utilaj obișnuit → o singură bifă „A fost fertilizare?"; nebifat → se
  confirmă direct, tip salvat automat `Altele` (bucket generic, fără altă
  informație cerută); bifat → apare un select cu doar 2 opțiuni (Fertilizare
  solidă / Tratamente foliare — aceleași 2 tipuri care cereau deja substanță
  + cantitate, `TIPURI_CU_SUBSTANTE`), apoi substanța + cantitatea, exact ca
  înainte.
- Ore de lucru rămâne un câmp separat, neschimbat (pre-completat din durata
  GPS a sesiunii, editabil 0–8h) — folosit în continuare la manoperă în
  cost-productie, indiferent de tip.

**Schema**: migrare `utilaje_recoltare_si_operatiuni_mp_recoltat` —
`utilaje.este_utilaj_recoltare boolean NOT NULL DEFAULT false` (checkbox nou
în `/utilaje`, coloană nouă lângă „Combustibil" în tabel + în formularul
„Adaugă utilaj"); `operatiuni.cantitate_mp_recoltat numeric` (populat doar
pentru `tip = 'Recoltare'`); `operatiuni_tip_check` extins cu valoarea nouă
`'Altele'`. `Udat`/`Tuns`/`Aspirat` rămân valori valide în DB (istoric +
corectări manuale din ParcelaPanel, admin_central — acel formular păstrează
lista completă de tipuri, neschimbat) — doar nu mai sunt oferite ca opțiuni
în fluxul zilnic de confirmare a șefilor de fermă.

**Backend**: `get-sesiuni-detectate` v3 adaugă `utilaj_recoltare: boolean` pe
fiecare sesiune întoarsă (citit din `utilaje.este_utilaj_recoltare`) — asta
e tot ce are nevoie front-end-ul ca să decidă ce formular arată.
`get-utilaje-positions` v12 adaugă `este_utilaj_recoltare` la fiecare rând,
pentru tabelul/checkbox-ul din `/utilaje`.

**Fișiere**: `supabase/functions/get-sesiuni-detectate/index.ts` (v3),
`supabase/functions/get-utilaje-positions/index.ts` (v12),
`lib/operatiuniTypes.ts`, `app/activitati-parcele/ActivitatiParceleScreen.tsx`,
`app/utilaje/UtilajeScreen.tsx`, `components/UtilajeMapView.tsx`
(tip `UtilajPozitie`), `components/ParcelaPanel.tsx` (afișare `mp recoltați`
în istoric), `supabase/schema-fuel-tracking.sql`,
`supabase/schema-operatiuni-recoltare-parcele.sql` (nou).

### Mișcări zilnice rezervor central — alimentări și ieșiri pe interval (2026-09-24)

Radu, verbatim: "la rezervorul central pe fermă să am un dropdown sau o
extindere să văd mișcările de combustibil - alimentări și total ieșiri pe
zile. Să pot selecta intervalul de raportare."

Pe `/rezervor-central`, butonul din dreptul fiecărei ferme configurate (fost
"Istoric", acum "Mișcări") deschide un panou cu:
- selectoare de dată "De la" / "Până la" (implicit ultimele 30 de zile) și
  un buton "Generează";
- un tabel cu o linie pe zi: alimentat (L, cu detaliul fiecărei alimentări
  din ziua respectivă — cantitate + preț), ieșiri (L, consumul zilnic al
  utilajelor calibrate ale fermei) și diferența netă (alimentat − ieșiri).

**Backend (funcție nouă)**: `get-rezervor-central-miscari` (v1), admin
central, parametri `ferma_id` + `de_la`/`pana_la` (YYYY-MM-DD, interval
inclusiv la ambele capete, max. 366 zile, cu aceeași conversie zi-locală→UTC
ca `get-combustibil-report`, ținând cont de ora de vară RO). Pentru fiecare
zi din interval:
- **alimentat** = suma alimentărilor din `rezervor_alimentari` ale fermei,
  grupate pe ziua locală a înregistrării.
- **ieșiri** = suma, peste TOATE utilajele calibrate ale fermei (cele cu
  `tanc_capacitate_litri` completat), a consumului zilnic calculat prin
  bilanț de masă — exact algoritmul din `get-combustibil-report`
  (`filtreazaCitiriPlauzibile` → `eliminaFluctuatiiTranzitorii` →
  `extrageExtreme` → realimentări utilaj detectate → `consum = max(0,
  (prima citire a zilei − ultima citire a zilei) + realimentări utilaj în
  ziua respectivă)`), adaptat să sumeze pe fermă în loc să afișeze per
  utilaj.

**Notă importantă, ne-cerută explicit dar de reținut**: funcția existentă
`get-rezervor-central` (folosită pentru nivelul curent afișat în tabelul
principal) calculează `total_consumat_litri` printr-o metodă mai brută —
suma tuturor scăderilor între citiri consecutive, fără eliminarea
fluctuațiilor tranzitorii/zgomotului de senzor — spre deosebire de bilanțul
de masă zilnic de mai sus, care e mai precis. N-am umblat la
`get-rezervor-central`; dacă apar diferențe vizibile între "Nivel curent" din
tabel și suma "ieșirilor" din noul panou de mișcări, de-acolo vine — de
discutat cu Radu dacă merită aliniate.

**Fișiere**: `supabase/functions/get-rezervor-central-miscari/index.ts`
(nou), `app/rezervor-central/RezervorCentralScreen.tsx`.

### Interval manual pe /activitati-parcele, fără preseturi 3/7/14/30 zile (2026-09-24)

Radu, verbatim: "la activitati detectate pe parcele vreau sa am
posibilitatea de a selecta intervalul de timp manual, fara ultimile 3, 7,
14, etc."

Pe `/activitati-parcele`, dropdown-ul cu preseturi ("Ultimele 3/7/14/30
zile") a fost înlocuit cu două selectoare de dată ("De la" / "Până la",
implicit ultimele 3 zile — ca să păstreze comportamentul vechi la prima
încărcare). Butonul "Reîncarcă" relansează interogarea cu intervalul ales.

**Backend**: `get-sesiuni-detectate` v4 acceptă acum `de_la`/`pana_la`
(YYYY-MM-DD, `pana_la` inclusiv, aceeași conversie zi-locală RO → UTC ca
`get-combustibil-report`/`get-rezervor-central-miscari`, max. 366 zile).
Parametrul vechi `zile` rămâne acceptat ca fallback (dacă nu sunt trimise
`de_la`/`pana_la` explicit), pentru compatibilitate, dar front-end-ul nou
trimite întotdeauna intervalul ales manual.

**Fișiere**: `supabase/functions/get-sesiuni-detectate/index.ts` (v4),
`app/activitati-parcele/ActivitatiParceleScreen.tsx`.

### Corectarea unei alimentări de substanțe poate schimba și ferma (2026-09-24)

Radu, verbatim: "la gestiunea de substante, campul corecteaza vreau sa poata
corecta si campul Ferma."

Pe `/substante` (admin general), formularul de corecție dintr-o intrare de
istoric ("Corectează ▼") avea explicit precizat "Fermă și substanță nu se pot
schimba aici". Acum ferma e editabilă — a rămas doar substanța fixă (are
sens: dacă s-a greșit substanța, nu doar ferma, alimentarea trebuie ștearsă
din baza de date direct și reintrodusă, nu prin acest formular).

**De ce nu a fost trivial**: o `substante_intrari` (o alimentare) nu ține
`ferma_id` direct — e legată de un rând din `substante`, care e unic per
(fermă, substanță din nomenclator) și ține stocul curent + prețul mediu
ponderat al ACELEI ferme pentru acea substanță. Dacă admin-ul schimbă ferma
la corecție, `editeaza_alimentare_substanta` (RPC, rescrisă) mută rândul de
intrare pe rândul `substante` al fermei noi (creat automat, cu stoc 0, dacă
ferma respectivă nu mai avusese niciodată stoc din acea substanță) și
recalculează stocul/prețul mediu pe AMBELE ferme — cea veche, care pierde
alimentarea, și cea nouă, care o capătă — cu funcția existentă
`recalculeaza_stoc_substanta` (aceeași folosită și la corecțiile obișnuite),
ca să rămână corect chiar dacă între timp s-a mai consumat din stocul
respectiv (operațiuni de fertilizare/tratamente).

Gardă: dacă substanța editată n-are `nomenclator_id` completat (caz vechi,
legacy — verificat 2026-09-24: 0 din 38 de rânduri au problema asta), mutarea
pe altă fermă e refuzată explicit, ca să nu creeze un rând `substante` orfan.

**Fișiere**: `supabase/schema-substante-corectie-ferma.sql` (nou, RPC
`editeaza_alimentare_substanta` rescrisă — parametru nou `p_ferma_id`, imediat
după `p_intrare_id`), `app/substante/SubstanteScreen.tsx`.

### Grupare pe utilaj/parcelă/zi + motorină consumată pe /activitati-parcele (2026-09-24)

Radu, verbatim (după ce a trimis o captură cu coada de confirmare arătând
"Faresin FR02 — parcela 9" de două ori în aceeași zi, pentru două sesiuni GPS
separate): "La activitatile desfasurate pe parcele, la fiecare utilaj/parcela
sa fie scrise si totalizate toate orele sau fractiile de ore din parcela
respectiva, si sa apara utilajul/parcela o singura data. De exemplu Faresin
FR02 - parcela 9 sa apara o singura data in ziua respectiva cu totalul orelor
lucrate in parcela si sub el detaliat orele si fractiile lucrate in parcela
respectiva. In final ma intereseaza cata motorina a consumat utilajul
respectiv in parcela pe ziua respectiva."

Pe `/activitati-parcele`, coada de confirmare nu mai arată un card pentru
fiecare sesiune GPS brută, ci le **grupează pe (utilaj, parcelă, zi locală)**:
un singur card per combinație, cu antetul utilaj + parcelă + zi, totalul
orelor (suma orelor/fracțiilor tuturor sesiunilor din grup) și totalul
motorinei consumate (L) — iar dedesubt, detaliat, fiecare sesiune individuală
(interval orar, ore, litri). Un utilaj necalibrat (fără capacitate de tanc
setată în `/utilaje`) arată "—" în loc de litri.

**Confirmarea rămâne o singură acțiune pe grup** (un formular: ore de lucru /
fertilizare + substanțe / mp recoltat / notă — implicit orele = totalul
grupului, rotunjit și limitat la 0–8), dar salvează în continuare **câte un
rând în `operatiuni` pentru fiecare sesiune GPS din grup**, fiecare cu propriul
`sesiune_inceput`/`sesiune_sfarsit` — altfel s-ar strica deduplicarea la
interogările viitoare ale `get-sesiuni-detectate` (o sesiune deja confirmată
nu mai trebuie să reapară). Ca să nu se numere de două ori orele, suprafața
recoltată sau substanțele consumate în rapoarte (manoperă, cost-producție,
stoc), valorile din formular se atașează **doar primului rând din grup** —
celelalte rânduri au aceste câmpuri goale, dar păstrează tip/dată/parcelă/
utilaj identice, deci apar corect oriunde se listează operațiunile pe parcelă
(istoric, ParcelaPanel).

**Calculul motorinei (server, nu front-end)**: `get-sesiuni-detectate` v5
calculează pentru fiecare sesiune GPS detectată consumul ei individual prin
bilanț de masă — nivelul senzorului de combustibil la începutul sesiunii minus
la sfârșit, plus realimentările confirmate strict în acel interval — exact
algoritmul deja folosit în `get-combustibil-parcele` pentru alocarea
combustibilului pe parcele la operațiunile confirmate (`nivelLaMoment`,
`sumaRealimentariInInterval`, `consumSesiune`, reutilizate verbatim, cu
aceleași praguri de curățare a zgomotului de senzor). Nu a fost nevoie de nicio
interogare suplimentară — `nivel_litri` s-a adăugat la select-ul de citiri deja
folosit pentru detecția GPS a sesiunilor. Front-end-ul doar însumează
`litri_combustibil` (per sesiune) pe fiecare grup.

**Asumpție de design, de raportat lui Radu dacă nu corespunde**: un singur
formular de confirmare pe grup (nu câte unul per sesiune GPS individuală) —
pare cea mai firească citire a cererii ("să apară o singură dată... cu
totalul"), dar înseamnă că ore de lucru / mp recoltat / substanțe se declară
o singură dată PENTRU TOATĂ ziua în acea parcelă, nu separat pentru fiecare
intrare-ieșire din parcelă.

**Fișiere**: `supabase/functions/get-sesiuni-detectate/index.ts` (v5, adaugă
`litri_combustibil: number | null` pe fiecare sesiune),
`app/activitati-parcele/ActivitatiParceleScreen.tsx` (grupare + card unic per
grup + `confirmaGrup` care inserează mai multe rânduri `operatiuni`).

### Meniu lipsă pe /activitati-parcele + Dashboard refăcut ca grilă de acces rapid (2026-09-24)

Radu a trimis o captură cu `/activitati-parcele` fără bara de sus (fără meniul
hamburger, deci fără cale de a reveni la alt ecran) și a cerut și refacerea
Dashboard-ului: "trebuie sa refacem Dashboard-ul, sa aiba un design
functional. Pune pe el principalele butoane pe care le foloseste admin-ul cel
mai des. Sa se vada bine si pe mobil."

**Cauza meniului lipsă**: fiecare rută de nivel 1 din `app/` trebuie să aibă
propriul `layout.tsx` care împachetează pagina în `ProtectedLayout`
(`AuthGuard` + `components/LayoutShell.tsx`, care desenează bara de sus cu
meniul ☰) — Next.js nu moștenește automat acest wrapper de la rutele-surori.
Verificare: singura rută de nivel 1 fără `layout.tsx` propriu era
`app/activitati-parcele/` (probabil omis când a fost creat ecranul, în sesiuni
anterioare) — toate celelalte 22 de rute îl aveau deja. Fix: adăugat
`app/activitati-parcele/layout.tsx`, identic ca formă cu celelalte (ex.
`app/substante/layout.tsx`). Dacă un ecran nou viitor apare fără meniu, asta e
prima verificare de făcut.

**Dashboard**: `app/dashboard/page.tsx` avea doar 2 linkuri text (rapoarte de
cost). Acum e o grilă de carduri (icon + titlu + descriere scurtă),
responsivă (`repeat(auto-fill, minmax(200px, 1fr))` — o singură coloană pe
mobil), grupată pe secțiuni: Activitate zilnică (Activități parcele /
Substanțe / Alimentări utilaje), Ferme, Flotă & utilaje (Flotă auto pentru
toți adminii, restul doar admin_central), Rapoarte (cost de producție /
cheltuieli indirecte), Administrare (doar admin_central: Utilizatori / Jurnal
de activitate / Tracking). Vizibilitatea fiecărui card respectă EXACT aceleași
reguli de rol ca în meniul principal (`components/LayoutShell.tsx`) — nu am
inventat o listă nouă de "cele mai folosite", am dedus-o din ce e deja expus
în meniu, ca să nu apară carduri către ecrane la care rolul respectiv nu are
oricum acces. Rolul `sofer` (care oricum nu ajunge normal pe `/dashboard`, e
redirecționat direct pe `/curse`) primește un mesaj scurt cu link către
cursele lui, în loc de grilă goală.

**De raportat lui Radu dacă gruparea/selecția cardurilor nu e cea așteptată**:
nu am o listă explicită de la el cu "ce butoane folosește cel mai des" — am
dedus-o din structura meniului existent. Dacă anumite ecrane merită scoase în
față (sau altele ascunse), e o modificare rapidă de reordonat/reconfigurat
secțiunile din `sectiuniPentru()`.

**Fișiere**: `app/activitati-parcele/layout.tsx` (nou), `app/dashboard/page.tsx`
(rescris).

### Alimentări auto din rezervorul central al fermei (înlocuiește Alimentări utilaje) (2026-09-24)

Radu, verbatim: "sectiunea Alimentari utilaje o redenumim Alimentari auto din
rezervor Ferma. La unele ferme autoturismele se alimenteaza din tancul de
motorina. Pe pagina sa apara un dropdown cu masinile inregistrate pe ferma
respectiva, cantitatea alimentata si data."

**Clarificat cu Radu înainte de implementare** (întrebare pusă explicit,
pentru că o redenumire literală a paginii "Alimentări utilaje" ar fi rupt
`get-combustibil-report`, care citește din tabela `alimentari_utilaje`):
- Utilajele nu se mai alimentează manual — se folosesc doar citirile
  senzorilor — deci pagina "Alimentări utilaje" e inutilă de-acum. Răspunsul
  lui Radu: "O poti ascunde si crea una noua cu Alimentari Auto." →
  `/alimentari-utilaje` **NU a fost ștearsă** (rămâne funcțională, tabela ei
  tot alimentează `get-combustibil-report` cu istoricul vechi), doar
  **ascunsă din meniu** și din Dashboard.
- La fermele unde mașinile se alimentează din rezervorul central, alimentările
  auto trebuie să scadă și ele din "Mișcările rezervorului central" — Radu:
  "Da, apar ca ieșire."

**Pagină nouă**: `/alimentari-auto` — dropdown cu mașinile înregistrate pe
fermă (`masini`, filtrate implicit de RLS la ferma admin-ului de fermă, ca și
la utilaje), cantitate (L) și dată. Nu e link direct în meniul principal (ca
și restul ecranelor individuale de flotă auto) — accesibilă din cardul
"Alimentări auto" de pe `/flota-auto` și din Dashboard (secțiunea "Activitate
zilnică", unde înainte era "Alimentări utilaje").

**Schema**: tabelă nouă `alimentari_masini` (`masina_id`, `data_ora`,
`cantitate_litri`, `note`, `user_id`), structură + RLS identice cu
`alimentari_utilaje`, dar legată de `masini` — ferma se deduce prin join la
`masini.ferma_id`, la fel cum `alimentari_utilaje` o deduce prin
`utilaje.ferma_id`.

**Backend**: `get-rezervor-central-miscari` v2 — ieșirile zilnice includ acum
și alimentările din `alimentari_masini` ale mașinilor fermei (nu doar consumul
utilajelor calibrate). `iesiri_litri` rămâne totalul, dar e defalcat explicit
în `iesiri_utilaje_litri` / `iesiri_masini_litri`, plus lista itemizată
`alimentari_masini` (mașină + cantitate) pe fiecare zi, în oglindă cu
`alimentari` (alimentările rezervorului). La fermele fără mașini alimentate
din rezervor, `iesiri_masini_litri` e mereu 0 — nimic nu se schimbă față de
v1. Tabelul de mișcări din `/rezervor-central` arată acum defalcarea (ex.
"−45 L (utilaje 30 L, auto 15 L: Dacia Duster 15 L)").

**Fișiere**: `supabase/schema-alimentari-masini.sql` (nou),
`supabase/functions/get-rezervor-central-miscari/index.ts` (v2),
`app/alimentari-auto/{layout.tsx,page.tsx,AlimentariAutoScreen.tsx}` (nou),
`components/LayoutShell.tsx` (linkul spre `/alimentari-utilaje` scos),
`app/flota-auto/page.tsx` (card nou "Alimentări auto"), `app/dashboard/page.tsx`
(card "Alimentări utilaje" → "Alimentări auto"),
`app/rezervor-central/RezervorCentralScreen.tsx` (defalcare utilaje/auto în
tabelul de mișcări).

## 6. Structură fișiere / cod — reper rapid

- `lib/supabaseClient.ts` — client Supabase (folosește variabilele de mediu).
- `lib/useUserRole.ts` — hook pentru rolul utilizatorului curent.
- `lib/postLoginRedirect.ts` — logica de redirect după login (admin_ferma vs admin_central).
- `lib/parcelaTypes.ts`, `lib/operatiuniTypes.ts` — tipuri + constante (inclusiv etichetele
  din secțiunea 3 de mai sus).
- `components/LayoutShell.tsx` — meniul de navigare + logout.
- `components/FarmMap.tsx` — harta interactivă cu poligoane.
- `components/ParcelaPanel.tsx` — panoul de parcelă (descriere + operațiuni + istoric).
- `app/utilizatori/` — ecran de administrare conturi.
- `supabase/functions/admin-create-user/` — Edge Function pentru creare conturi (deployed).
- `supabase/functions/sync-traccar-fuel/` — Edge Function sincronizare combustibil
  (ACTIVĂ, cron 15 min — vezi secțiunea 5).
- `supabase/functions/get-combustibil-report/` — raport consum/realimentări/scăderi
  suspecte per utilaj (`/combustibil`, admin_central only).
- `supabase/functions/get-rezervor-central/` — situație rezervor central per fermă
  (`/rezervor-central`, admin_central only).
- `supabase/functions/get-utilaj-istoric-parcele/` — istoric ore funcționare + ore per
  parcelă, pe zile, per utilaj (folosit din `/utilaje`, admin_central only).
- `supabase/schema-*.sql` — copii sursă-de-adevăr ale migrărilor SQL aplicate în Supabase.
- `supabase/functions/sync-traccar-masini/`, `get-masini-positions/`, `get-foaie-parcurs/` — modulul flotă auto (vezi secțiunea 5, „Flotă auto").
- `components/MasiniMapView.tsx`, `components/GeofenceMapEditor.tsx`, `app/masini/`, `app/curse/`, `app/foi-parcurs/`, `app/geofences/`, `app/alerte/` — paginile modulului flotă auto.
- `app/substante/SubstanteScreen.tsx` — pagina de gestiune substanțe (nomenclator + alimentare + stoc + istoric, vezi secțiunea 5o).
- `supabase/functions/get-combustibil-parcele/` — combustibil + ore alocate pe parcelă
  din sesiunile GPS confirmate (`/combustibil-parcele`, admin_central only, vezi secțiunea
  „Combustibil alocat pe parcele").
- `app/combustibil-parcele/CombustibilParceleScreen.tsx` — ecranul raportului de mai sus.

## 7. Ce rămâne pentru faza 2 (neschimbat față de spec-ul inițial din CLAUDE.md)

- Tracking paleți per client (istoric, nu doar sold global).
- Modul achiziții/furnizori pentru substanțe — IMPLEMENTAT PARȚIAL 2026-09-15,
  vezi secțiunea 5o (alimentare + preț de intrare + istoric; furnizorii rămân
  câmp text liber, nu entitate separată).
- Alerte stoc minim.
- Rapoarte financiare/costuri — parțial acoperit de `dashboard/cost-productie`,
  care acum are și preț de intrare corect per substanță (secțiunea 5o).
- Fișe complete de clienți / comenzi.
- Integrare completă combustibil (Traccar + DUT-E → aplicație), condiționată de
  finalizarea testelor pe pilot.

## 2026-09-24 — Operațiune nouă „Însămânțare” + gestiune „Materii prime”

Radu: "a mai aparut o operatiune de introdus in Activitati Parcele:
Insamantare. Mai trebuie o noua baza de date, pe langa cea cu fertilizanti -
materii prime in care deocamdata trecem seminte gazon, urmand sa incarc
gestiunile fermelor cu cantitatea de seminte de gazon"

- Tip nou de operațiune în DB: `Insamantare` (etichetă "Însămânțare"),
  adăugat la `operatiuni_tip_check`. **Nu** s-a reutilizat `Suprainsamantare`
  — acea valoare e deja folosită activ, sub eticheta "Tratamente foliare"
  (vezi `lib/operatiuniTypes.ts`), pentru o cu totul altă lucrare; ar fi fost
  o coliziune de sens dacă foloseam "însămânțare" pentru un nume de coloană
  care înseamnă altceva în UI.
- Gestiune nouă, complet separată de `substante`: tabele
  `materii_prime_nomenclator`, `materii_prime`, `materii_prime_intrari`,
  `operatiuni_materii_prime` — structură, RLS și RPC-uri (`alimenteaza_materie_prima`,
  `recalculeaza_stoc_materie_prima`, `editeaza_alimentare_materie_prima`)
  oglindă exactă a sistemului de substanțe/fertilizanți. Trigger
  `scade_stoc_materie_prima_trigger` scade stocul la fiecare consum
  înregistrat, la fel ca la substanțe. Nomenclatorul a fost semănat cu o
  singură intrare, "Semințe gazon" (kg) — Radu urmează să încarce stocul
  per fermă din pagina nouă.
- Pagină nouă `/materii-prime` (`MateriiPrimeScreen.tsx`) — oglindă exactă a
  `/substante`: nomenclator, alimentare gestiune fermă, stoc curent pe
  ferme, istoric alimentări cu corectare (inclusiv mutare pe altă fermă).
  Link nou în meniu (lângă Substanțe) și card nou pe Dashboard.
- `/activitati-parcele`: checkbox-ul "A fost fertilizare?" a devenit un
  select unic "Tip lucrare", cu toate opțiunile care cer o resursă din
  gestiune: Fertilizare solidă / Tratamente foliare (substanțe) și, nou,
  Însămânțare (materii prime). Alegerea tipului arată fie selectorul de
  substanțe, fie cel de materii prime — flow-ul de confirmare pe grup rămâne
  neschimbat altfel (câte un rând `operatiuni` per sesiune GPS, resursele
  atașate doar primului rând din grup).

De raportat lui Radu: nomenclatorul de materii prime pornește cu o singură
intrare ("Semințe gazon", kg) — poate adăuga altele din pagina
`/materii-prime` (secțiunea Nomenclator) dacă mai apar materii prime noi.

## 2026-09-24 — La pornire, orice admin ajunge direct pe Dashboard

Radu: "la pornirea aplicatiei vrerau sa ma duca direct in dashboard" — Radu
e admin_ferma cu ferma_id setat, deci ateriza direct pe tarlaua fermei lui
(/ferme/{fermaId}), nu pe Dashboard. `resolvePostLoginPath` (folosit la
pornirea aplicației, la login și la auth callback — un singur punct comun)
a fost simplificat: orice rol de admin (central sau de fermă) ajunge acum
pe /dashboard; doar șoferii merg în continuare direct pe /curse.

## 2026-09-28 — Harta fermei: mai multă înălțime, mai puțină lățime

Radu (cu screenshot): "as vrea mai mult spatiu pe verticala si ceva mai
putin pe orizontala" — harta din /ferme/[fermaId] (FarmMap.tsx) era întinsă
pe toată lățimea paginii, cu înălțimea plafonată la 600px, ceea ce dădea un
aspect foarte lat și scund pe ecrane late. Coloana hărții (+ butoanele de
sub ea) e acum limitată la 1000px lățime, centrată; înălțimea a crescut de
la `clamp(320px, 60vh, 600px)` la `clamp(420px, 78vh, 820px)`.

## 2026-09-28 — Pagina de alegere ferme: grilă de carduri F1-F5

Radu: "pe pagina de alegere ferme vreau sa faci o reprezentare grafica
frumoasa, cu butoane pentru cele 5 ferme: F1 — Medgidia / F2 — Holboca-Iași
/ F3 — Bobicești-Olt / F4 — Sânpetru-Timiș / F5 — Săbăreni-Giurgiu" —
lista simplă cu buline din /ferme (FermeList.tsx) a devenit o grilă de
carduri mari, fiecare cu insignă numerotată (F1-F5), numele fermei și
județul, link direct spre harta fermei.

Etichetele F1-F5 + denumire + județ sunt cele date de Radu (hardcodate în
`ETICHETE_FERME`, potrivite după `nume`-le curent din DB) — diferă puțin
de `nume`/`locatie` din tabela `ferme` (ex. DB "Timișoara" -> afișat
"Sânpetru, Timiș"; DB "Bobicești (Craiova)" -> afișat "Bobicești, Olt").
Nu s-au schimbat rândurile din DB, doar eticheta de afișare. Pentru
Medgidia (singura fără județ în mesajul lui Radu) am adăugat "Constanța"
pentru consistență vizuală cu celelalte carduri — de verificat cu Radu.
O fermă nouă, neregăsită în listă, tot apare în grilă (fără insignă F#,
doar cu numele ei din DB), ca nimic să nu dispară din navigare.

## 2026-09-28 — Elimină înregistrarea manuală de lucrări din ParcelaPanel

Radu: "in pagina de configurare a unei ferme apare in subsol tabelul cu Ce
ai lucrat pe aceasta parcela? si cardurile cu operatiuni. astea trebuie sa
dispara, nu mai sunt de actualitate" — în ParcelaPanel.tsx (panoul lateral
al unei parcele, pe /ferme/[fermaId]) am eliminat formularul de
înregistrare manuală: grila "Ce ai lucrat pe această parcelă?" cu cardurile
de tip operațiune (Udat/Tuns/Aspirat/etc.) și formularul de detalii
(dată/ore/substanțe/notă) care apărea după alegerea unui tip. Fluxul e
înlocuit demult de detecția GPS din /activitati-parcele — panoul manual
rămăsese acolo, dar nu se mai folosea.

Ce a rămas: descrierea parcelei (editabilă), redesenare contur, ștergere
parcelă, și "Istoric operațiuni" — care încă se populează corect din
tabela `operatiuni`, alimentată acum de fluxul GPS (+ afișează și
materiile prime, nu doar substanțele, pentru operațiunile de Însămânțare).

## 2026-09-28 — Hartă utilaje: sortare pe ferme + linie despărțitoare

Radu: "la pagina Harta Utilaje, vreau sa le sortezi pe ferme si dupa
fiecare ferma sa tragi o linie orizontala, sa fie mai usor de vizualizat"
— tabelul din /utilaje (UtilajeScreen.tsx) e acum sortat alfabetic după
fermă (apoi după numele utilajului), iar după ultimul utilaj al fiecărei
ferme apare o linie orizontală despărțitoare, înainte de grupul fermei
următoare.

## 2026-09-28 — Separare utilaje/auto + flux „adaugă din Traccar” la Flotă Auto

Radu: "de asemenea as vrea sa separam utilajele de auto, in pagina de
utilaje sa apara doar utilajele iar Auto sa apara doar in pagina Flota
Auto. La Utilaje ai facut procedura de adaugate din Traccar foarte facila,
cu alegerea din lista Traccar. vreau sa faci la fel si la Flota Auto, sa
pot alege uros auto din lista Traccar, apoi sa personalizez etichetele"

Verificare în baza de date: tabelele `utilaje` și `masini` erau deja
complet separate (niciun ID comun), deci nu exista o mixare reală de date.
Problema era în `supabase/functions/list-traccar-devices/index.ts`: lista
de device-uri Traccar „nelegate", folosită de formularul „Adaugă utilaj",
excludea doar device-urile deja legate în `utilaje` — nu și pe cele legate
în `masini`. Rezultat: toate cele 6 device-uri ale mașinilor apăreau ca
disponibile în dropdown-ul de la Utilaje, cu riscul de a fi adăugate din
greșeală ca utilaj.

Fix: `list-traccar-devices` interoghează acum ambele tabele
(`utilaje.traccar_device_id` și `masini.traccar_device_id`) și exclude
reuniunea celor două seturi de IMEI-uri din lista „nelegate" — corectă
acum pentru ambele formulare. Redeploy pe Supabase (v3), verificat
byte-cu-byte.

Formularul „Adaugă mașină nouă" din `app/masini/MasiniScreen.tsx`
(`MasiniAdminCentral`) a primit exact fluxul deja existent la Utilaje:
select cu device-urile Traccar nelegate (nume + IMEI), care la alegere
pre-completează automat „Nume/etichetă" — doar dacă acel câmp e încă gol,
ca să nu suprascrie o valoare introdusă manual. Câmpul liber de IMEI a
rămas disponibil sub select, pentru introducere manuală când device-ul nu
e în listă. Lista de device-uri Traccar se încarcă automat la afișarea
paginii (spre deosebire de Utilaje, unde se încarcă abia la deschiderea
formularului „+ Adaugă utilaj" — la Mașini formularul e mereu vizibil sub
tabel, deci se încarcă direct).

Fișiere: `supabase/functions/list-traccar-devices/index.ts` (redeploy),
`app/masini/MasiniScreen.tsx`.

## 2026-09-28 — Consum pe parcele: și sesiunile GPS neconfirmate încă

Radu: "atunci in pagina Consum pe parcele poti afisa consumurile de
combustibil si pentru activitatile neconfirmate inca?"

Context: raportul de combustibil pe parcele aloca motorina doar pe baza
sesiunilor deja CONFIRMATE în /activitati-parcele. Timpul/motorina din
sesiuni detectate din GPS dar încă neconfirmate cădea la „nealocat" — nu
apărea nicăieri defalcat pe parcelă.

Am arătat lui Radu că e fezabil (get-sesiuni-detectate calculează deja
litri_combustibil per sesiune detectată) și i-am cerut să aleagă cum vrea
afișarea: separat / în același tabel cu etichetă / doar total agregat. A
ales: „în același tabel, cu etichetă, subtotal separat".

Implementare:
- `get-combustibil-parcele` rulează acum, pe lângă alocarea din sesiunile
  confirmate, ȘI aceeași detecție GPS ca `get-sesiuni-detectate` (interval
  continuu în funcțiune, în interiorul poligonului unei singure parcele,
  peste 10 minute, exclus dacă se suprapune cu o sesiune deja confirmată),
  restrânsă la exact intervalul cerut. Logica de detecție (constante,
  funcții, praguri) e duplicată identic din get-sesiuni-detectate — nu
  apelată prin HTTP, ca să evităm un round-trip suplimentar și forward-area
  manuală a tokenului. Orice ajustare a algoritmului de detecție trebuie
  făcută în AMBELE fișiere de-acum încolo.
- Fiecare linie din `parcele` are acum `confirmat: boolean`.
- Front-end (`CombustibilParceleScreen.tsx`): liniile neconfirmate apar sub
  cele confirmate, cu etichetă „neconfirmat" și fundal distinct, cu
  subtotalul lor propriu („Total neconfirmat (estimat)"). Totalul folosit
  ca reper pentru calculul prețului de producție („Total alocat pe parcele
  (confirmat)") rămâne neschimbat — include DOAR sesiunile confirmate.

IMPORTANT: liniile neconfirmate sunt un reper, nu o valoare finală — se pot
schimba ușor de la o interogare la alta până la confirmarea efectivă în
/activitati-parcele.

Fișiere: `supabase/functions/get-combustibil-parcele/index.ts` (v2,
redeploy), `app/combustibil-parcele/CombustibilParceleScreen.tsx`.

## 2026-09-30 — Ore de lucru sub 1h rotunjite la 0

Radu a observat că la confirmarea unei activități detectate pe parcele
(/activitati-parcele), câmpul „Ore de lucru" se precompletează cu totalul
detectat rotunjit la cel mai apropiat întreg (`Math.round`) — ceea ce
însemna că o sesiune de, ex., 0,4h apărea ca 0h, dând impresia că nu s-a
lucrat deloc pe acea parcelă.

Fix: sub 1h, orice fracțiune de oră lucrată se rotunjește acum în sus la
1h întreagă; de la 1h în sus rămâne rotunjirea „la cel mai apropiat întreg"
de dinainte (plafonat tot la 8h). Vezi `oreLucruImplicit()` în
`app/activitati-parcele/ActivitatiParceleScreen.tsx`.

## 2026-09-30 — Bug: consum fantomă de combustibil după o pauză de telemetrie (78,6L în loc de ~1,2L)

Radu a semnalat, într-o sesiune de 0,6h a utilajului F1 - JCB pe 28 sept.
(11:18-11:53), un consum afișat de 78,6L — evident absurd pentru o sesiune
atât de scurtă.

Cauza: `eliminaFluctuatiiTranzitorii` (filtrul de zgomot tranzitoriu pe
citirile de combustibil, prezent identic în 5 fișiere) măsura fereastra de
"revenire" de FEREASTRA_REVENIRE_MINUTE (15 min) de la citirea-ANCORĂ
(ultima citire bună păstrată), nu de la citirea SUSPECTĂ (glitch-ul) însăși.
Când telemetria are o pauză mai mare de 15 minute chiar înainte ca sonda să
trimită o citire eronată (ex. 0L), fereastra calculată de la ancoră era deja
"expirată" în momentul în care apărea glitch-ul — deci chiar dacă glitch-ul
se corecta singur în câteva SECUNDE, filtrul nu-l mai prindea ca zgomot.

Caz real verificat: F1 - JCB, 28 sept., o citire de 0L după o pauză de 17
minute, corectată în 2 secunde — netratată ca zgomot, a fost interpretată de
`extrageExtreme` ca un minim local fals, iar revenirea la nivelul normal
(~77L) a fost citită de detecția de realimentări ca o "realimentare" de
77,4L. Această realimentare fantomă a fost adăugată greșit la bilanțul de
masă al sesiunii 11:18-11:53, umflând consumul real de ~1,2L la 78,6L
afișate.

Fix: fereastra de 15 minute se măsoară acum de la citirea suspectă (`r`),
nu de la ancoră — verificat local, rulând algoritmul exact (înainte și după
fix) pe citirile reale ale utilajului din acea zi: înainte reproducea
78,6L identic cu ce arăta aplicația, după fix rezultă 1,2L (fără nicio
realimentare falsă detectată), și un test separat confirmă că un glitch cu
pauză scurtă înainte (sub 15 min) tot e filtrat corect ca zgomot.

Aplicat identic (Radu a confirmat explicit pentru toate 5) în toate fișierele
care au funcția `eliminaFluctuatiiTranzitorii` — bug-ul putea afecta orice
raport care se bazează pe bilanțul de masă, nu doar activitățile pe parcele:
- `get-sesiuni-detectate` (ore + litri pe sesiune, /activitati-parcele)
- `get-combustibil-parcele` (consum pe parcelă, confirmat + neconfirmat)
- `get-combustibil-report` (raportul principal de combustibil per utilaj)
- `get-cost-productie` (consum lunar per fermă + defalcare pe parcele —
  intră direct în costul de producție afișat)
- `get-rezervor-central-miscari` (ieșiri zilnice din rezervorul central)

IMPORTANT: bug-ul e vechi (nu introdus recent), deci poate fi afectat orice
raport istoric unde a existat un tipar similar (pauză de telemetrie >15 min
urmată imediat de o citire eronată a sondei care se corectează repede) —
merită verificat dacă apar alte cifre suspect de mari în rapoartele deja
consultate (cost de producție, combustibil pe parcele etc.), mai ales pentru
perioade cu conexiune GPS instabilă.

## 2026-09-30 — Lansare: adminii fermelor încep să folosească aplicația din 1 octombrie 2026

Radu: aplicația trece de la testare (doar Radu) la folosire reală de către
adminii de fermă începând de mâine, 1 octombrie 2026. Pentru început, la
3 ferme: Săbăreni, Bobicești, Medgidia.

Context relevant pentru sesiuni viitoare: până acum nicio sesiune GPS
detectată nu era încă confirmată de vreun admin de fermă în
/activitati-parcele — fix-ul de consum fantomă (78,6L, vezi entry-ul de mai
sus) a apucat să fie deployat ÎNAINTE de a exista date reale confirmate de
adminii de fermă, deci nu există risc de date istorice greșite generate de
admini pe baza bug-ului vechi.

## 2026-09-30 — Bug: realimentare atribuită integral unei sesiuni greșite (Belarus 820, 22,9L)

Radu a semnalat un consum de 22,9L pe raportul de combustibil pe parcele
pentru F1 - Belarus 820, sesiunea a doua din 29 sept. (15:17-15:35, 0,3h) —
suspect de mare pentru o sesiune atât de scurtă ("verifica si consumul asta
sa vedem daca e real").

Cauza: distinctă de bug-ul de zgomot tranzitoriu de mai sus (fixat deja în
toate 5 fișierele). Aici problema era în `sumaRealimentariInInterval`: o
realimentare era atribuită unei sesiuni pe baza UNUI SINGUR moment —
`data_ora`, timpul la care algoritmul de extreme CONFIRMĂ vârful curbei
(când nivelul începe să coboare la loc). Dar acel moment de confirmare vine
inevitabil la ceva timp DUPĂ ce alimentarea a început efectiv — dacă
realimentarea fizică s-a produs mai ales înainte de/între două sesiuni GPS,
tot litrajul ei putea fi atribuit integral sesiunii a cărei fereastră
conținea, din întâmplare, doar acel moment final de confirmare.

Caz real verificat (date brute din `combustibil_citiri`, utilaj Belarus
820): o realimentare reală de ~23,5L, cu nivelul urcând de la 76,1L
(11:43:23 UTC) la 99,5L (confirmat 12:17:41 UTC) — adică ea s-a produs în
pauza dintre sesiunea 1 (14:45-15:02 local) și sesiunea 2 (15:17-15:35
local), cu utilajul oprit. Fiindcă timpul de confirmare (12:17:41 UTC) cădea
în prima secundă a sesiunii 2, algoritmul vechi atribuia toată alimentarea
sesiunii 2 ca "22,9L consum" — deși acolo nivelul rămăsese practic constant.
Nici sesiunea 1 nu arăta corect (0L, când de fapt acolo se întâmpla începutul
alimentării). Verificat empiric cu un script Node.js care replică exact
algoritmul din producție, rulat pe datele reale, înainte și după fix.

Fix: fiecare eveniment de realimentare reține acum și `data_ora_inceput`
(timpul extremei ANTERIOARE — ultimul moment înainte să înceapă urcarea),
pe lângă `data_ora` existent (timpul confirmării). O realimentare se mai
adună la o sesiune doar dacă ÎNTREG intervalul ei — atât începutul cât și
confirmarea — încape în fereastra sesiunii (containment complet), nu doar
dacă punctul de confirmare cade acolo. Cu regula nouă, pe cazul Belarus 820
niciuna dintre cele două sesiuni nu mai "câștigă" alimentarea (corect: n-a
fost consum real în niciuna), fără să afecteze o realimentare făcută cu
adevărat în timpul unei sesiuni (unde atât începutul cât și sfârșitul cad în
același interval).

Aplicat DOAR în cele 3 fișiere unde `sumaRealimentariInInterval`/
`consumSesiune` rulează pe ferestre de dimensiunea unei sesiuni GPS
(sub-zi) — verificat prin grep că sunt singurele 3 din cele 5 fișiere cu
funcții de combustibil care conțin aceste funcții:
- `get-sesiuni-detectate` (ore + litri pe sesiune, /activitati-parcele)
- `get-combustibil-parcele` (consum pe parcelă, confirmat + neconfirmat)
- `get-cost-productie` (consum lunar per fermă + defalcare pe parcele)

NU s-a atins `get-combustibil-report` și `get-rezervor-central-miscari` —
nu au fost investigate în acest context, rămân de verificat separat dacă e
nevoie. NU s-au atins nici bucket-urile pe ZI (`consumZilnic`/
`realimentariPeZi` din get-combustibil-parcele) sau pe LUNĂ (`consumPeLuna`/
`realimentariPeLuna` din get-cost-productie) — acelea folosesc în continuare
doar `.data_ora` pentru grupare, o fereastră mult mai largă și cu risc mult
mai mic; schimbarea lor n-a fost cerută și n-a fost făcută.

Toate 3 deploy-uri confirmate pe Supabase (verificate byte-cu-byte cu
conținutul intenționat).

## 2026-09-30 — Bug: "Nivel curent" rezervor central −7117L (Săbăreni)

Radu a semnalat că, la ferma Săbăreni, "Nivel curent" din /rezervor-central
arăta −7117L, deși ferma pornise cu 4940L (22 sept.) și primise o alimentare
de 7248L pe 24 sept. — deci ar fi trebuit să fie clar pozitiv. Important:
tabelul de mișcări zilnice (aceeași pagină, extins pe fermă) arăta corect —
bug-ul era într-o funcție DIFERITĂ, `get-rezervor-central` (starea curentă
cumulată), nu în `get-rezervor-central-miscari` (defalcarea pe zile).

Cauza: `get-rezervor-central` calcula `total_consumat_litri` ca sumă BRUTĂ a
tuturor scăderilor consecutive dintre citiri (`if (delta < 0) totalConsumat
+= Math.abs(delta)`), aplicând doar filtrul de plauzibilitate pe capacitate —
FĂRĂ filtrul de zgomot tranzitoriu (`eliminaFluctuatiiTranzitorii`) și FĂRĂ
bilanț de masă. Toate celelalte fișiere de combustibil (inclusiv
`get-rezervor-central-miscari`, care calculează exact aceeași cifră dar pe
zile) folosesc de multă vreme abordarea corectă. Cu citiri la fiecare câteva
secunde, orice mic zgomot de senzor care coboară și revine era numărat ca
"consum" fără să se scadă revenirea — o dublă numărare masivă, niciodată
prinsă până acum fiindcă acest fișier n-a fost atins la fixurile anterioare
de zgomot tranzitoriu (78,6L JCB) sau de atribuire realimentări (Belarus 820).

Verificat direct pe date reale (SQL, ferma Săbăreni, de la 22 sept.): suma
brută a scăderilor era 19305L — de peste 12 ori mai mult decât cei ~1573L
calculați corect (cu filtru + bilanț de masă) de `get-rezervor-central-miscari`
pentru aceeași fermă și perioadă. 4940 + 7248 − 19305 ≈ −7117, exact cifra
raportată. Verificat separat și algoritmul de fix, rulat pe datele reale ale
celor mai active 2 utilaje ale fermei (63% din citiri): reduce consumul
calculat de la 6424,5L (vechi) la 908,6L (nou) — confirmă reducerea masivă.

Fix: `get-rezervor-central` folosește acum aceeași abordare de bilanț de
masă ca `consumPeLuna`/`consumZilnicLitri` din celelalte fișiere — dar
aplicată dintr-o dată pe TOT intervalul [nivel_initial_data, acum], nu pe
găleți de zi/lună (aici ne interesează doar un total cumulat): consum_utilaj
= (prima citire − ultima citire) + suma realimentărilor detectate (salturi
≥15L) în tot intervalul, pe date trecute prin `eliminaFluctuatiiTranzitorii`.
Deployat și verificat byte-cu-byte pe Supabase (v7).

OBSERVAȚIE SEPARATĂ (nu e bug de cod, e de verificat manual): capacitatea
declarată a rezervorului central Săbăreni e 6000L, dar nivelul inițial
(4940L) + singura alimentare înregistrată (7248L) însumează deja 12188L —
cu mult peste capacitate, chiar înainte de orice consum. Merită verificat cu
Radu dacă rezervorul are de fapt o capacitate mai mare, dacă alimentarea de
7248L e o eroare de introducere, sau dacă ferma are mai multe rezervoare.

## 2026-09-30 — Recalibrare Săbăreni + buton nou „Recalibrează” pe /rezervor-central

Continuare directă a fix-ului de mai sus. După ce fix-ul a fost aplicat,
Radu a raportat că "Nivel curent" pentru Săbăreni arăta acum 10808L (180%,
peste capacitatea de 6000L) — nu −7117L ca înainte, dar tot greșit. Motivul:
alimentarea de 7248L din 24.09 nu fusese o alimentare reală, ci o corecție
manuală ("am trecut o valoare care sa-mi regleze nivelul la cel real"),
dimensionată să compenseze exact bug-ul vechi (consum fals, umflat, de
~19305L). Odată reparat calculul, acea corecție a rămas cu mult prea mare
(consumul real fiind de doar ~1573L) — o supra-corecție, aceeași cauză
văzută dintr-o parte opusă.

Acțiuni:
1. Recalibrare punctuală (SQL direct, cu aprobarea lui Radu): pe baza
   valorii reale măsurate de el (2360L), s-a actualizat direct în tabela
   `ferme` pentru Săbăreni: `rezervor_nivel_initial_litri = 2360`,
   `rezervor_nivel_initial_data = acum (2026-09-30 11:26 UTC)`. Nivelul
   curent repornește curat de la această valoare — alimentarea "fictivă" de
   7248L din 24.09 rămâne în istoric (tabela `rezervor_alimentari`), dar nu
   mai afectează nivelul curent afișat (fiind dinainte de noua dată de
   referință). Radu a fost întrebat dacă vrea și ștergerea ei (pentru prețul
   mediu al motorinei, care încă o include pe fereastra veche) — rămâne
   opțional, nefăcut încă.
2. Gap de UI descoperit pe parcurs: butonul „Configurează” din
   `app/rezervor-central/RezervorCentralScreen.tsx` apărea DOAR pentru o
   fermă neconfigurată încă (`f.configurat === false`) — nu exista niciun
   mod din aplicație de a recalibra o fermă deja configurată; orice corecție
   ulterioară necesita intervenție manuală în baza de date. Adăugat buton
   nou „Recalibrează” (vizibil doar pentru ferme deja configurate, lângă
   „Mișcări”), care deschide același formular de configurare, dar
   pre-completat cu valorile curente (capacitate + nivel curent afișat) și
   cu un mesaj explicit că repornește calculul de la valoarea introdusă,
   de acum — nu afectează istoricul de mișcări zilnice, doar punctul de
   pornire al bilanțului cumulat. Funcția de salvare (`salveazaConfigurare`)
   era deja generică (un simplu UPDATE pe `ferme`), deci n-a necesitat nicio
   modificare — doar calea din UI ca s-o poți accesa și după prima
   configurare.

Fișier: `app/rezervor-central/RezervorCentralScreen.tsx`. Nu necesită
redeploy de edge function (e doar frontend) — merge live la următorul push
+ deploy Vercel.

## 2026-09-30 — Bug: dropdown „Fermă” gol la adăugarea unei mașini noi (/flota-auto)

Radu a semnalat că, la „Adaugă mașină nouă” pe /flota-auto, dropdown-ul
„Fermă” arăta doar „— pool central —”, fără nicio fermă în listă.

Cauza: lista de ferme (`ferme`, folosită de acel dropdown) se încărca doar
din `incarcaSoferiSiGeofences()`, apelată DOAR din `reincarca()` — adică
doar după ce utilizatorul apasă explicit butonul „Reîncarcă” (care e legat
de pozițiile GPS din Traccar, un apel de rețea separat și mai lent). Până
la acel click, `ferme` rămânea `[]` la montarea paginii, deci formularul de
adăugare arăta dropdown-ul gol dacă nu apăsai întâi „Reîncarcă”.

Fix: fermele/șoferii/geofence-urile (query-uri ieftine din Supabase,
independente de Traccar) se încarcă acum direct la montarea paginii, în
același `useEffect` care pornește și încărcarea device-urilor Traccar —
formularul e utilizabil imediat ce se deschide pagina.

Fișier: `app/masini/MasiniScreen.tsx`. Nu necesită redeploy de edge
function (e doar frontend) — merge live la următorul push + deploy Vercel.

## 2026-09-30 — Curse mașini fragmentate ("intrare la fiecare semafor") + adrese lipsă pe foaia de parcurs

Radu a raportat două probleme la /flota-auto, pe baza unei foi de parcurs exportate din aplicație (Duster Roxana, GR06AEU):
1. Traseul are câte o "cursă" nouă de fiecare dată când roata se oprește (ex. la semafor), în loc de o singură cursă continuă cu plecare/sosire.
2. Foaia de parcurs a avut adrese complete (stradă, localitate) la plecare/sosire până pe 24.09, apoi doar "—" (fără adresă).

**Root cause (1):** `sync-traccar-masini/index.ts` detectează curse strict pe semnalul `ignition` (contact) primit de la Traccar, fără nicio toleranță: bucla închidea cursa la ORICE citire cu `contact !== true`. Verificat empiric pe pozițiile GPS reale ale mașinii Duster Roxana (query direct pe `masini_pozitii`): semnalul de contact e nesigur — flanează fals ~1 minut chiar în mijlocul unei deplasări continue (ex. 24.09 20:29:48-20:31:02, 74 secunde, cu GPS-ul mișcându-se constant înainte și după) ȘI flanează adevărat câteva minute cât mașina stă parcată. Fără toleranță, o cursă reală de 15-20 minute devenea 10-20 "curse" separate de 2-6 minute — confirmat cu SQL: Duster Roxana avea 120+ curse înregistrate într-o săptămână, față de ~20-30 curse reale plauzibile.

**Root cause (2), legătură cu (1):** fiecare cursă nouă (chiar și falsă) declanșează 1-2 cereri de geocodare inversă către Nominatim (OpenStreetMap). Fragmentarea din (1) a multiplicat brusc volumul de cereri chiar în jurul datei de 24.09 — verificat SQL: pe toată flota (nu doar la o mașină), procentul de curse fără adresă sare de la 0% pe 23.09 la aproape 100% începând cu 25.09. Concluzie: fragmentarea curselor (1) a dus foarte probabil la limitarea/blocarea cererilor către Nominatim, ceea ce explică adresele lipsă de la (2) pe toată flota, nu doar la o mașină.

**Fix:** adăugată funcția `netezesteContact()` în `sync-traccar-masini/index.ts` — un filtru de debounce simetric aplicat pe lanțul de citiri ÎNAINTE de detectarea curselor: o schimbare de stare a contactului (true<->false) contează doar dacă persistă cel puțin `TOLERANTA_CONTACT_MINUTE` (3 minute); altfel e tratată ca zgomot și rămâne starea veche. Funcționează în ambele sensuri (blip-uri scurte de "oprit" cât mașina chiar merge ȘI blip-uri scurte de "pornit" cât mașina e parcată). Nu modifică datele brute din `masini_pozitii` — doar lanțul folosit local la detectarea curselor.

**Verificare empirică** (simulare Node.js, replicând algoritmul de detectare pe poziții GPS reale ale Duster Roxana, 24.09-30.09): 44 curse (simulare batch a codului vechi, fără toleranță) -> 21 curse cu fix-ul aplicat, cu durate (15-45 min) și distanțe (3-23 km) plauzibile pentru curse reale de condus.

**Deployat:** `sync-traccar-masini` (edge function), versiunea 4, verificat byte-for-byte (ezbr_sha256 aea7372f...).

**Notă importantă:** fix-ul previne fragmentarea curselor NOI de-acum încolo. Cursele deja salvate (fragmentate, fără adresă) din perioada 24.09-30.09 rămân în tabelul `curse` — de curățat separat, pe toată flota, dacă Radu decide asta (necesită confirmare, sunt date de producție).

**Neconfirmat încă:** dacă blocarea la Nominatim a fost temporară (se reface singură pe măsură ce volumul de cereri scade la normal) sau necesită timp/acțiune suplimentară — de verificat dacă adresele reapar pe curse noi în zilele următoare.

## 2026-09-30 — Foaie de parcurs redesenată în formatul AROBS + Scop deplasare auto-completat

Radu a atașat un raport real de la firma care monitoriza flota înainte (AROBS Track GPS, mai 2026) și a cerut ca foaia de parcurs a aplicației să arate la fel, cu "Scop deplasare" completat automat (nu manual, per cursă).

**Modificat `get-foaie-parcurs/index.ts` (v3):**
- Scopul deplasării nu mai necesită completare manuală: dacă `curse.scop` e gol, se afișează automat "Deplasare în interes de serviciu" (dacă a fost totuși setat manual din /curse, valoarea reală e păstrată).
- Adăugate câmpuri noi în răspuns: `index_start` / `index_stop` (echivalentul AROBS de index km auto, calculat din suma GPS a curselor — NU un odometru real, la fel ca `km_cumulat` existent), `timp_total_deplasare_secunde` (suma duratelor curselor din lună), `masina.ferma_nume` (join nou pe `ferme` — "Grup vehicule" la AROBS).

**Modificat `FoiParcursScreen.tsx` (v3) — foaia detaliată per mașină:**
- Bloc de antet nou, ca la AROBS: Perioada, Data generării, Număr de înmatriculare, Nume vehicul, Model, Grup vehicule (fermă), Șofer implicit, Total distanță, Timp total deplasare, Index GPS start/stop.
- Coloane tabel: Nr. crt., Dată plecare (dată+oră într-o celulă, ca la AROBS), Locație pornire, Dată sosire, Locație sosire, Distanța parcursă (km), Scopul deplasării, Index km sosire (km), Timp deplasare (hh:mm:ss).
- Rând TOTAL la final (prima plecare → ultima sosire din lună, sumă km, index stop, sumă timp), ca la AROBS.
- Scoase din raportul printat: coloana Șofer per cursă (șoferul implicit e acum doar în antet) și indicatorul de validare/nevalidată (nu mai blochează/avertizează la printare, din moment ce scopul nu mai necesită completare manuală). Ambele rămân disponibile în /curse pentru cine vrea să urmărească detaliul intern.

Rezumatul flotei (pagina de listă cu toate mașinile) NU a fost modificat — rămâne cum era.

**Verificat:** `npx tsc --noEmit` curat (fără erori de tip) după modificări; `index_start`/`index_stop` verificate cu SQL direct pe Duster Roxana septembrie 2026 (0 → 252.25, coincide cu suma GPS reală a curselor lunii). Deployat `get-foaie-parcurs` v3, verificat byte-for-byte.

**Important:** fix-ul de fragmentare a curselor (mai sus, "Curse mașini fragmentate") previne fragmentarea de-acum încolo, dar cursele deja înregistrate din septembrie (24.09-30.09, ~120 curse fragmentate per mașină la Duster Roxana, similar la restul flotei) rămân fragmentate în tabelul `curse` — dacă se printează foaia de parcurs pentru septembrie acum, tot va avea multe rânduri scurte, fără adresă. Pentru un raport curat ca eșantionul AROBS, fie se așteaptă luna octombrie (curse noi, deja corecte), fie se curăță manual cursele fragmentate din septembrie (ofertă făcută lui Radu, neconfirmată încă).

## 2026-09-30 — Editare mașină completă la /flota-auto (nume, nr. înmatriculare, marcă/model, IMEI)

Radu a cerut: "la Flota auto - editeaza - vreau sa pot edita si Masina" — panoul de editare (rând expandabil) permitea doar Fermă/Șofer implicit/Limită viteză/Activă, nu și identitatea mașinii (nume, nr. înmatriculare, marcă/model, IMEI dispozitiv Traccar).

**Bug găsit pe drum:** `toggleEditare` primea Șofer implicit și Activă din `MasinaPozitie` (datele din lista de poziții GPS), care NU are `sofer_implicit_id` (doar `sofer_nume`, un nume afișat) și nici `activ` — apelul vechi trimitea mereu `null`/`true` pentru ele, deci formularul de editare RESETA silențios Șofer implicit la "— fără —" și Activă la bifat, la fiecare deschidere, indiferent de valorile reale din bază.

**Fix:** `toggleEditare` citește acum direct din `masini` (rândul complet: nume, numar_inmatriculare, marca_model, traccar_device_id, sofer_implicit_id, ferma_id, viteza_limita_kmh, activ) la deschiderea panoului, în loc să se bazeze pe datele parțiale din lista de poziții. Adăugate în formular: Nume/etichetă, Număr înmatriculare, Marcă/model, IMEI dispozitiv GPS — toate salvate în `salveazaEditare`. După salvare se reîncarcă și lista de device-uri Traccar nelegate (un IMEI schimbat/eliberat trebuie să reapară acolo).

**Verificat:** `npx tsc --noEmit` curat după modificări.

Modificat doar `app/masini/MasiniScreen.tsx` — fără schimbări de schemă sau edge function.

## 2026-09-30 — Ștergere utilizatori la /utilizatori

Radu: "la Meniu - Utilizatori vreau sa am posibilitatea sa sterg pe care
vreau din ei".

Adăugat buton "Șterge" pe fiecare rând din tabelul de conturi (confirmare pe
2 click-uri: "Șterge" → "Sigur?" → execută), care apelează o funcție nouă,
`admin-delete-user` (Edge Function, doar admin_central, deployată v1).

Ce face funcția, în ordine:
1. Verifică apelantul e admin_central (ca la admin-create-user).
2. Refuză să șteargă propriul cont al apelantului (ar bloca accesul din
   propria sesiune).
3. Refuză să șteargă singurul admin_central rămas (ar bloca administrarea
   pentru toată lumea).
4. Decuplează (SET NULL) referințele către acest utilizator din toate
   tabelele care au foreign key spre utilizatori(id) — masini.sofer_implicit_id,
   curse.sofer_id, bonuri_combustibil_masini.introdus_de,
   substante_intrari.introdus_de, materii_prime_intrari.introdus_de,
   operatiuni.user_id, jurnal_activitate.utilizator_id — ca ștergerea să nu
   fie blocată de foreign key-uri (toate coloanele sunt nullable, fără ON
   DELETE, deci un DELETE direct ar fi eșuat cu eroare de FK dacă
   utilizatorul avea vreo cursă/bon/operațiune legată de el).
5. Șterge rândul din public.utilizatori (triggerul existent jurnal_utilizatori
   loghează automat ștergerea în jurnal_activitate).
6. Șterge contul din Supabase Auth (auth.admin.deleteUser) — dacă acest pas
   eșuează, tot răspunde cu succes, pentru că fără rândul din utilizatori
   contul oricum nu mai are niciun acces în aplicație (toate verificările de
   rol citesc din utilizatori).

Important: ștergerea unui utilizator NU șterge istoricul lui (curse, bonuri
de combustibil, intrări de stoc, operațiuni) — doar decuplează referința.
jurnal_activitate păstrează oricum utilizator_nume/utilizator_rol ca text
separat, deci rămâne lizibil în audit chiar și după ștergerea contului.

Verificat: schema DB (foreign key-uri, RLS pe utilizatori — DELETE nu are
nicio policy pentru clienți obișnuiți, doar service role poate șterge, ceea
ce funcția face corect), deploy edge function verificat byte-for-byte
(ezbr_sha256), `npx tsc --noEmit` curat pe frontend.

## 2026-09-30 — Reordonare coloane listă /flota-auto

Radu: "lista de la flota auto vreau sa fie asa: Numar auto - Tip masina -
Sofer".

Ambele tabele de la /flota-auto (vedere admin_central cu hartă + vedere
admin_ferma, doar listă) au acum coloanele de identificare în această ordine:
Număr auto (nr. înmatriculare, cu fallback pe eticheta mașinii dacă nu are
număr introdus) - Tip mașină (marca_model) - Șofer. Coloana veche "Mașină"
(eticheta liberă, ex. "Duster Roxana") a fost scoasă ca și coloană separată.

La vederea admin_central: Fermă/Status/Viteză/Ultima poziție rămân după,
neschimbate (nu au fost menționate, sunt utile pentru dispecerizare live).

Notă tehnică: coloana "Tip mașină" nu exista deloc înainte în acest tabel --
`get-masini-positions` (Edge Function) nu trimitea `marca_model`. Actualizată
(v5) să-l trimită, plus tipul `MasinaPozitie` din MasiniMapView.tsx.

Verificat: deploy edge function byte-for-byte (ezbr_sha256), `npx tsc
--noEmit` curat.

## 2026-09-30 — Fix: rolul Șofer nu putea fi creat niciodată (câmp "Șofer implicit")

Radu: "la sofer implicit lasa camp editabil".

Investigat de ce câmpul "Șofer implicit" de la /flota-auto e mereu gol (fără
nicio opțiune de ales, dincolo de "— fără —"): rolul "sofer" e folosit peste
tot în aplicație (admin-create-user, /utilizatori are opțiunea "Șofer",
/curse are "Cursele mele" pentru el, masini.sofer_implicit_id și
curse.sofer_id sunt gândite să refere un cont cu acest rol) -- dar
constrângerea CHECK de pe utilizatori.rol (rămasă din varianta inițială a
tabelului, dinainte de modulul Flotă auto) permitea DOAR admin_central/
admin_ferma. Orice încercare de a crea un cont cu rol Șofer eșua efectiv la
nivel de bază de date (constraint violation în triggerul
sync_utilizatori_from_auth, care rulează în aceeași tranzacție cu
auth.admin.createUser -- deci pica toată crearea contului, nu doar profilul).
Verificat: 0 conturi cu rol sofer existente în tot istoricul aplicației.

Fix: migrație SQL (utilizatori_permite_rol_sofer) care extinde constrângerea
să includă și 'sofer' -- copie sursă în
supabase/schema-utilizatori-rol-sofer.sql. Acum se pot crea conturi Șofer
din /utilizatori, iar câmpul "Șofer implicit" de la /flota-auto se
populează cu ele și devine cu adevărat editabil/util.

Actualizat și mesajul din formularul de adăugare mașină (care spunea, greșit,
"nu e nevoie de conturi Șofer, lasă câmpul gol") să îndrume spre
/utilizatori în loc.

Verificat: constrângerea nouă confirmată direct în pg_constraint, `npx tsc
--noEmit` curat.

## 2026-09-30 — Corecție: Șofer implicit e text liber, nu cont de utilizator

Radu, corectând mesajul anterior din aceeași zi: "nu mai creem conturi
sofer. editam direct in flota auto".

Revenire pe fix-ul anterior (rolul Șofer creabil în /utilizatori) ca
mecanism pentru "Șofer implicit" -- Radu nu vrea să creeze conturi pentru
șoferi, vrea doar să scrie numele direct în formularul mașinii. Schimbat:

- `masini.sofer_implicit_id` (uuid, FK către utilizatori) NU mai e folosit
  din interfață -- rămâne în schemă neșters (sync-traccar-masini îl mai
  citește la deschiderea unei curse noi, dar va fi mereu NULL de-acum).
- Coloană nouă `masini.sofer_implicit_nume` (text liber) -- ce se
  completează acum din formularul de adăugare/editare mașină de la
  /flota-auto (câmp text simplu, nu mai e dropdown).
- Actualizate sursele care afișau șoferul implicit ca să citească direct
  această coloană, nu prin join pe utilizatori(nume):
  get-masini-positions (harta+tabelul admin_central), query-ul mașinilor
  fermei din MasiniAdminFerma, get-foaie-parcurs (header-ul "Nume șofer" de
  pe foaia de parcurs printată).
- Constrângerea CHECK pe utilizatori.rol care acum permite și 'sofer'
  (fix-ul anterior din aceeași zi) a rămas neschimbată -- nu strică nimic
  să rămână permisă, chiar dacă acest câmp specific n-o mai folosește;
  rolul Șofer tot există ca opțiune independentă în /utilizatori.

Verificat: deploy edge functions byte-for-byte (ezbr_sha256) pentru
get-masini-positions (v6) și get-foaie-parcurs (v4), `npx tsc --noEmit`
curat.

## 2026-10-02 — Sortare Activități detectate pe parcele: utilaj → parcelă

Radu: "la Activitati detectate pe parcele trebuie sa sortam afisarea dupa
utilaj si apoi dupa numarul parcelei, pentru a fi mai usor de urmarit".

Grupurile afișate la /activitati-parcele (fiecare = utilaj + parcelă + zi,
vezi nota v4 din cap) se sortau înainte după cel mai recent grup primul (zi
+ ora primei sesiuni). Acum sortarea e: utilaj (alfabetic) → parcelă
(`localeCompare` cu `numeric: true`, ca "Parcelă 2"/"2" să iasă înaintea lui
"Parcelă 10"/"10" -- verificat în DB, o fermă are parcele numite direct
"1".."10", unde o sortare simplă de text ar fi pus "10" înaintea lui "2") →
zi (cronologic), ca tiebreaker când aceeași pereche utilaj/parcelă apare în
zile diferite.

Verificat: `npx tsc --noEmit` curat.

## 2026-10-07 — Centru și zoom implicit pe harta de utilaje

Radu: „harta utilajelor vad ca se centreaza pe Bobicesti. pot seta unde sa se centreze si nivelul de zoom?"
- Înainte: harta (`components/UtilajeMapView.tsx`) se centra pe primul utilaj cu poziție (zoom 16), de aici Bobicești.
- Acum: buton „Salvează vizualizarea curentă ca implicită" pe hartă — se mută/zoom-ează harta, se apasă, iar centrul + zoom-ul se salvează în tabela nouă `setari_aplicatie` (cheia `harta_utilaje_vizualizare`, JSON `{lat, lon, zoom}`), valabil pentru toți administratorii. Fără valoare salvată, comportamentul vechi rămâne.
- `app/utilaje/UtilajeScreen.tsx` citește setarea la „Reîncarcă", înainte de montarea hărții (MapContainer folosește center/zoom doar la montare).
- Tabela nouă: `supabase/schema-setari-aplicatie.sql` (RLS: doar admin_central citește/scrie). `apply_migration` a dat timeout de 2 ori, așa că DDL-ul a fost aplicat pe rând cu `execute_sql`; nu apare în istoricul de migrații.

## 2026-10-07 — Fișă de teren printabilă (A4) la Activități detectate pe parcele

Radu: „dupa completarea perioadei raportarii, vreau sa pot tipari raportul la imprimanta A4, astfel incat operatorul sa se poata duce in teren pentru a culege datele necesare (tip operatiune, si consumabile)".
- `app/activitati-parcele/ActivitatiParceleScreen.tsx`: buton nou „Tipărește fișa de teren (A4)" (activ doar după încărcarea unei perioade cu cel puțin o activitate neconfirmată). Fișa e un bloc `.fisa-teren`, ascuns pe ecran și vizibil doar la tipărire (`@media print`, `@page A4 portrait`, antetul/meniul aplicației ascunse).
- Conținut: antet (fermă, perioadă, Operator, Data completării) + tabel cu câte un rând per grup utilaj → parcelă → zi (aceeași ordine ca pe ecran): orele detectate și intervalele orare, bife pentru tip lucrare (Lucrare obișnuită / Fertilizare solidă / Tratamente foliare / Însămânțare) și 3 linii goale pentru consumabile (denumire · cantitate · UM). Utilajele de recoltare au în loc câmp „suprafață recoltată (mp)".
- Se tipăresc doar grupurile încă neconfirmate din perioada încărcată (aceleași ca pe ecran). Verificat într-un PDF de test: ~8 rânduri pe pagină A4, antetul tabelului se repetă pe paginile următoare, rândurile nu se taie între pagini.
- Datele completate de mână se introduc apoi în formularele de pe ecran (fără schimbări în baza de date).
- (2026-10-07, completare) Fișa de teren are la final o **Anexă cu consumabilele disponibile pe fermă** (substanțe S1.. și materii prime M1.., doar cele cu stoc > 0, nume + UM), pe 3 coloane de 8pt, ca să încapă și liste lungi (Săbăreni, cea mai mare: 36 substanțe + 8 materii prime). Operatorul scrie în tabel doar codul + cantitatea (sau denumirea liberă). Testat cu cazul cel mai rău (44 de poziții cu nume de 58 de caractere): ~jumătate de pagină.
- (2026-10-07, ajustare) Anexa fișei de teren listează consumabilele cu stoc **diferit de 0** (`.neq('stoc_curent', 0)`, deci și stoc negativ), nu doar > 0 — Radu: „o alta operatoare poate uita sa alimenteze stocul". Liste separate (`substantePrint`/`materiiPrimePrint`); formularul de pe ecran rămâne pe stoc > 0. Stocul exact 0 sau necompletat (NULL) tot nu apare.
- (2026-10-08) Codurile scurte **S1.. (substanțe) / M1.. (materii prime)** apar acum și în listele de selecție de pe ecran (Activități detectate pe parcele), nu doar în anexa fișei tipărite — Radu: „vreau sa apara si codul substantelor in liste", ca operatorul să găsească ușor ce a notat pe hârtie. Codul = poziția în lista COMPLETĂ a fermei (indiferent de stoc, ordonată `nume, id`), deci e același pe hârtie și pe ecran; anexa tipărită (stoc ≠ 0) își păstrează codurile din lista completă, deci pot apărea „goluri" în numerotare (ex. S1, S2, S5). Codul se poate schimba doar dacă se adaugă/șterge o substanță a fermei între tipărire și introducere. Codurile ERP din denumire (ex. SABMAUX000423) rămân neschimbate în nume.
- (2026-10-08) **Substanțele/materiile prime cu stoc 0, negativ sau necompletat apar acum** în listele de selecție de pe ecran și în anexa fișei de teren, cu „Atenție la stoc!" scris cu roșu — Radu: „asa vom vedea daca a uitat sa incarce gestiunea". În dropdown, textul „— Atenție la stoc!" e în opțiune (stilul roșu din `<option>` e ignorat de unele browsere, ex. meniul nativ pe macOS), plus un text roșu „Atenție la stoc!" lângă select după ce substanța a fost aleasă. Pe fișa tipărită, avertizarea e roșie + bold (se vede și pe imprimantă alb-negru). Consumul peste stoc NU e blocat în baza de date (doar un trigger scade stocul, fără CHECK), deci o substanță cu stoc 0 poate fi aleasă, iar stocul devine negativ — asta e semnalul. Listele vechi (stoc > 0) au fost eliminate; un singur `incarcaConsumabile()` reîncarcă listele și după fiecare confirmare.
- (2026-10-08) Chrome pe macOS desenează meniul `<select>` nativ și ignoră culoarea din `<option>`, deci „Atenție la stoc!" nu ieșea roșu în dropdown. Soluție: prefix „🔴 " la opțiunile cu stoc 0/negativ (emoji-ul se colorează și în meniul nativ); textul roșu „Atenție la stoc!" de lângă select, după alegere, rămâne. Roșu real în listă ar cere un dropdown propriu (nu `<select>`).

## 2026-10-08 — Buton „Tipărește stoc" la Substanțe

Radu: „la substante adauga-mi si un buton Tipareste stoc, unde sa-mi faca un raport la zi a stocului de substante".
- `app/substante/SubstanteScreen.tsx` (admin general + admin fermă): buton „Tipărește stoc" lângă „Reîncarcă". Reîncarcă stocul chiar înainte de tipărire (raport „la zi"), apoi `window.print()`.
- Raportul (A4 portrait, bloc ascuns pe ecran, vizibil doar la tipărire): pentru fiecare fermă o pagină — Cod (S1.., aceleași ca în Activități detectate pe parcele), Substanță, Stoc + UM, Preț mediu, Valoare, Obs. („Atenție la stoc!" roșu la stoc 0/negativ), cu total valoare per fermă; pentru admin general, la final o pagină „Total pe ferme". Admin fermă primește doar ferma proprie. Data/ora situației în antet.
- Interogările de stoc au acum `.order('nume').order('id')` ca să se potrivească cu ordinea codurilor din Activități detectate.
- Valoarea = stoc × preț mediu de intrare (substanțele fără preț au „—" și nu intră în total).

## 2026-10-08 — Alimentări din rezervorul fermei pentru auto EXTERN

Radu: „in anumite situatii, se alimenteaza camioane din rezervorul central Sabareni, care nu apartin Fermei. Vreau sa avem posibilitatea de alimentare auto din rezervor ferma, fara ca auto sa fie in baza noastra de date."
- `/alimentari-auto` (`AlimentariAutoScreen.tsx`): comutator „Auto din flotă / Auto extern (nu e în baza de date)". La extern: Număr auto (obligatoriu, salvat cu majuscule), Beneficiar/firmă, Șofer (opționale, text liber) și, pentru admin general, ferma al cărei rezervor a fost folosit (admin fermă: ferma proprie). Lista „Ultimele alimentări" arată autovehiculele externe cu eticheta „extern" + beneficiar/șofer.
- DB: `alimentari_masini.masina_id` opțional + `ferma_id`, `auto_extern_numar/beneficiar/sofer`, CHECK (mașină SAU extern complet), politici RLS pentru admin_ferma, trigger care completează `ferma_id` din mașină. Detalii: `supabase/schema-alimentari-auto-extern.sql`. (DDL aplicat cu `execute_sql` instrucțiune cu instrucțiune — `apply_migration` dă timeout.)
- `get-rezervor-central-miscari` v3 (deploy v4 în Supabase): alimentările se aleg după `ferma_id`, deci și cele externe sunt IEȘIRI din rezervor în raportul de mișcări (afișate „<număr> — <beneficiar> (extern)").
- Notă: `get-rezervor-central` (nivelul curent cumulat) NU scade alimentările auto (nici cele din flotă, nici cele externe) — doar raportul de mișcări pe zile le scade. Neschimbat aici.
- Rând de test rămas în DB (`alimentari_masini`, id 87c3557d-bf6c-4a47-9741-331ff374d2e8, „TEST 00 XXX", 1 L, Săbăreni, note `test-sters`) — ștergerea prin MCP a dat timeout; de șters manual.

## 2026-10-09 — Import parcele din SW Maps (coordonate măsurate)

Radu: „putem gasi o solutie pentru desenarea/definirea parcelelor din ferme, astfel incat sa export coordonatele din swmaps, cu care le masor si sa le importam in aplicatie [...] conform cu masuratorile si nu la ochi?"
- Pe harta fermei (`FarmMap`, doar admin central / `editable`): buton „Importă parcele din SW Maps" (`components/ImportParceleSwMaps.tsx`). Alegi fișierul → tabel cu poligoanele găsite (nume, nr. puncte, suprafață calculată în mp/ha, avertismente) + previzualizare pe hartă (linie întreruptă portocalie, harta se încadrează automat).
- Pentru fiecare poligon: Ignoră / Parcelă nouă (nume editabil) / Înlocuiește conturul unei parcele existente. Potrivirea automată după nume normalizat (`cheieNume`: „P1" = „Parcela 1" = „1" = „01"). Se avertizează la suprascrierea unui contur existent și la aceeași țintă aleasă de două ori. Opțional: actualizează și `suprafata_mp` din măsurătoare (arată și diferența % față de suprafața din DB).
- Se salvează `poligon_harta` cu coordonatele din fișier la precizie completă (fără rotunjire/simplificare), ring închis `[lon, lat]`. Activitățile/istoricul parcelei rămân neatinse.
- `lib/importParcele.ts` (funcții pure): formate KML, GeoJSON, GPX (traseu/rută/waypoint-uri), CSV (delimitator `,` `;` tab; coloane lat/lon detectate după antet; lat/lon inversate se corectează automat; coloană de nume → grupează punctele pe parcele). KMZ și Shapefile NU sunt acceptate (export KML/GeoJSON). Validări: ≥3 puncte distincte, în bbox România (altfel sugerează lat/lon inversate sau alt sistem de coordonate), detectare contur auto-intersectat.
- `lib/geo.ts`: `ariePoligonMp`, `perimetruPoligonM` (proiecție locală + shoelace).
- Atenție: hărțile satelit (Esri) pot fi decalate cu câțiva metri față de GNSS; poligonul importat e corect geografic, nu neapărat suprapus perfect pe imaginea satelit.
- Testat în Node pe KML/GeoJSON/GPX/CSV sintetice (pătrat 100×100 m → 10.000 mp, 400 m perimetru). Nu s-a testat cu un export real SW Maps (format neconfirmat).
- (2026-10-12) Testat pe export real SW Maps „Export project → GeoJSON” (proiect Iași: 4 poligoane, ~1000–1170 puncte fiecare, coordonate 3D [lon,lat,alt], proprietăți NAME/AREA/PERIMETER/REMARKS). Se citește corect (numele din `NAME`). Corecții făcute pe baza lui: (1) suprafața/perimetrul se calculează acum pe elipsoidul WGS84 (`proiectieLocala` în `lib/geo.ts`), nu pe sferă — înainte ieșea cu ~0,27% mai puțin; acum coincide cu `AREA` din SW Maps (ex. 68.106 mp); (2) avertismentul „contur care se intersectează” se dă doar când încrucișarea e între părți aflate la >25 m distanță parcursă pe contur — mici bucle de zgomot GNSS (operator pe loc în colț) nu mai declanșează avertisment fals. Exportul din SW Maps are ~1,2 m între puncte (≈1100 puncte/parcelă, ~45 KB jsonb per parcelă); păstrat integral, fără simplificare.
- (2026-10-12) Import pe mai multe ferme (un proiect SW Maps / fermă): importul acționează DOAR pe ferma al cărei ecran e deschis. Protecții adăugate: (1) poligon la >15 km de centrul fermei (`centruFerma`, dacă e setat) => ignorat implicit + mesaj „fișier de la altă fermă?"; (2) nume duplicat în fermă (ex. Bobicești are două „P1" și două „P3") => nu se mai potrivește automat, se alege manual; (3) potrivire automată doar la nume unic. Parcelele existente care nu apar în fișier rămân neatinse.
- (2026-10-12) Selecție la import (Radu: la Săbăreni sunt mai multe feature-uri în listă, nu toate trebuie importate): coloană „Import" cu bifă pe fiecare rând + „Bifează toate / Debifează toate" + contor „X din Y se vor importa"; rândurile debifate apar estompate în tabel și gri pe hartă. Feature-urile de tip LINIE (drumuri etc.) sunt debifate implicit; punctele (Point) se sar. `CandidatPoligon.sursa` nou.
- (2026-10-12) Import direct din arhive: se poate alege și `.zip` / `.kmz` (cum le dă SW Maps la Export project) — `parseazaArhiva` în `lib/importParcele.ts` (cititor ZIP propriu + `DecompressionStream('deflate-raw')` din browser, fără dependențe noi). Ia GeoJSON/KML/GPX din arhivă (CSV doar dacă nu există altele), adună poligoanele din mai multe fișiere, ignoră `__MACOSX`/Shapefile. Testat pe zip-ul real Iași + KMZ, zip „stored", zip cu 2 fișiere, zip fără date geo (eroare clară). Nu suportă ZIP64.
- (2026-10-12) Import din export CSV SW Maps (proiect Săbăreni de test, 25.08.2026: layer „test2" + traseu): CSV-ul de layer are coloana `Geometry` cu WKT (`POLYGON Z (...)`) și, pe telefon cu limba română, numere cu VIRGULĂ zecimală, puncte separate tot prin virgulă ("135,005,25,8936" = alt + lon următor) — parser dedicat (`parseazaWkt`/`coordonateWkt`). Parser CSV pe înregistrări (câmpuri cu "\n" între ghilimele, ex. Remarks). La arhive: fișierele `*_POINTS.csv` și PHOTOS se ignoră dacă există poligoane WKT. Testat: test2 = 154 puncte, 2.189 mp, 193 m; traseul = linie (debifat implicit). Recomandat totuși GeoJSON la export (precizie și nume sigure).
- (2026-10-12) Export real Săbăreni (GeoJSON „F5 Sabareni", 17 poligoane NAME=F5-P1..P9 + sub-zone F5-P7-G1..G6 + variante P6a/P3 new): numerotarea din teren NU coincide cu parcelele „1"–„10" din aplicație, deci potrivirea pe nume ar fi greșită/inexistentă. Adăugat `potrivireSpatiala` (lib/importParcele.ts): pentru poligoanele fără potrivire de nume, propune parcela existentă cu care se suprapune cel mai bine (IoU >= 0,35, eșantionare pe grilă 50×50, o parcelă existentă propusă unui singur poligon; concurentele = „variantă alternativă", ignorate implicit; poligoanele >=95% în interiorul altuia = „sub-zonă", ignorate implicit). Testat pe export real vs contururile din DB: P7→1, P4→2, P6a→3 (P3 new = alternativă), P6b→4, P8→5, P5→6, P9→7, P3 Rustic Nou→8, P2 Pir→9, P1→10; G1–G6 ignorate. Prag avertisment auto-intersecție ridicat la 25 m parcurși (zgomot GNSS la închiderea conturului dădea alarme false).
- Observație: `parcele.suprafata_mp` pentru Săbăreni „1" = 24.000 mp, dar conturul măsurat (pivot) = ~237.200 mp (23,7 ha) — probabil introdus în ha×1000; la import se poate bifa „Actualizează și suprafața".

## 2026-10-12 — Modificarea cantităților de consumabile la operațiuni (stoc recalculat)

Radu: „daca substanta se afla in bidoane de 5 litri si operatorul trece ca a utilizat o unitate (deci un litru) aplicatia scade un bidon, nu un litru. Din acest motiv stocurile au fost alterate si e nevoie de un buton de modificare a operatiunilor, unde operatorul sa poata introduce cantitatile corecte".
- Cauza „stocuri alterate": stocul se scădea doar la INSERT în `operatiuni_substante` / `operatiuni_materii_prime` (triggerele `scade_stoc_*`); un UPDATE ulterior nu atingea stocul. Verificat: la toate substanțele `stoc_curent` = intrări − consumuri (diferență 0).
- DB (aplicat în Supabase, `supabase/schema-operatiuni-corectie-consum.sql`): triggere AFTER UPDATE (cantitate / substanță / operațiune) care apelează funcțiile existente `recalculeaza_stoc_substanta` / `recalculeaza_stoc_materie_prima` (stoc + preț mediu din intrări și consumuri, în ordinea datelor). Testat cu rollback: +1 la consum ⇒ −1 la stoc. RLS UPDATE exista deja (admin_central + admin_ferma pe ferma proprie); modificările sunt jurnalizate automat (`jurnal_*`, vizibil în /jurnal-activitate, cu valori vechi/noi și utilizator).
- UI: `components/ConsumuriOperatiune.tsx` (butonul „Modifică cantitățile": câmpuri cu UM și „era X", validare > 0, virgulă sau punct, UPDATE doar pe rândurile schimbate) folosit în (1) `components/ConsumuriInregistrate.tsx` — secțiune pliabilă „Consumuri deja confirmate — corectează cantitățile" în /activitati-parcele (ferma curentă, perioada De la/Până la; pentru operatori = admin_ferma și admin_central), (2) istoricul din `ParcelaPanel` (admin_central). După salvare se reîncarcă și stocurile din ecran.
- Nu se pot șterge rânduri de consum (nu există politică DELETE) și nu se pot adăuga linii la o operațiune existentă — doar corectarea cantităților.

## 2026-10-12 — Unități de măsură: doar litru / kilogram / bucată, cu subunități

Radu: „unitatea de masura trebuie sa fie: litrul, bucata sau kilogram, cu subunitati".
- Unități de bază admise: `l`, `kg`, `buc` (fără `t`). Subunități la INTRODUCEREA cantităților: `ml` (pentru l) și `g` (pentru kg); bucata nu are subunități. În DB se salvează mereu în unitatea de bază (250 ml ⇒ 0,25 l). Prețurile rămân per unitate de bază (lei/l, lei/kg).
- DB (aplicat în Supabase, `supabase/schema-unitati-masura.sql`): cele 4 produse în tone (SULFAT DE AMONIU, TOP DRESSING BIG BAG, LIFE NG+, FERTIL 12,5; 8 rânduri de stoc + 4 în nomenclator) convertite în kg: cantități (stoc, intrări, consumuri) ×1000, prețuri ÷1000. Verificat după: stoc = intrări − consumuri la toate cele 76 substanțe (diferență 0), valoarea stocului în lei neschimbată (145.253,33). Adăugat CHECK `unitate_masura in ('l','kg','buc')` pe `substante`, `substante_nomenclator`, `materii_prime`, `materii_prime_nomenclator`.
- Cod: `lib/unitati.ts` (`optiuniUm`, `parseazaNumar` — virgulă sau punct, `inBaza`, `formateazaCantitate`) + `components/CantitateCuUm.tsx` (câmp cantitate + selector ml/l sau g/kg, arată „= 0,25 l"). Folosit la: alimentare gestiune + corecție intrare în Substanțe și Materii prime, consumabile în Activități parcele, „Modifică cantitățile" (ConsumuriOperatiune). Selectorul de u.m. din nomenclator nu mai are „t".
- Obs.: dacă un produs e ținut în bidoane (u.m. `buc`), cantitatea consumată se scrie în bucăți (1 L dintr-un bidon de 5 L = 0,2 buc). Pentru consum exact în litri, nomenclatorul trebuie să fie în `l`.

## 2026-10-16 — Transfer între gestiuni (substanțe)

Radu: „la Substante, pe langa Alimentare gestiune, mai vreau un buton transfer intre gestiuni. [...] de exemplu din Sabareni la alta ferma."
- UI: în `app/substante/SubstanteScreen.tsx` (doar `SubstanteAdminCentral`) buton „⇄ Transfer între gestiuni" sub „Alimentare gestiune fermă": alegi sursa (fermă — substanță, doar cu stoc > 0), ferma destinație (alta decât sursa), cantitate (cu ml/g), dată, notă; arată valoarea transferată și ce rămâne în sursă. Nou: „Istoric transferuri (ultimele 50)".
- DB (aplicat, `supabase/schema-transfer-substante.sql`): tabel `substante_transferuri` (RLS: select admin_central + admin_ferma pe ferma sa; scriere doar prin RPC), RPC `transfera_substanta` (SECURITY DEFINER, doar admin_central; refuză stoc insuficient / aceeași fermă / substanță fără nomenclator; creează gestiunea destinație dacă lipsește), `recalculeaza_stoc_substanta` extinsă cu transferuri (primite = intrări la prețul mediu al sursei, trimise = consum), jurnalizare în `jurnal_activitate`.
- Preț: destinația primește cantitatea la prețul mediu al sursei din momentul transferului, apoi se recalculează media ponderată. Valoarea totală a stocului pe firmă rămâne neschimbată.
- Testat în Supabase cu rollback: Săbăreni 25.060 → 24.060 kg, Timișoara 4.000 → 5.000 kg (preț 1,8909 → 1,8911), erorile pentru stoc insuficient și aceeași fermă, creare automată de gestiune la destinație.
- Netestat în browser. Nu există anulare/ștergere de transfer din UI (corecția = transfer invers).
- Verificarea „stoc = intrări − consumuri" trebuie acum să includă transferurile (formula în fișierul SQL).

## 2026-10-21 — Adrese pornire/sosire lipsă pe foile de parcurs (cauza reală + fix)

Radu: „la foile de parcurs tot nu văd locația pornire și locația sosire completate".
- **Cauza reală**: din 24.09 Nominatim (nominatim.openstreetmap.org) răspunde `403 Access denied` la orice cerere din rețeaua Supabase Edge (IP-uri cloud partajate, blocate de OSM Foundation); `sync-traccar-masini` înghițea eroarea (NULL). Confirmat cu o funcție de test (`debug-geocode`): Nominatim 403, Photon 200. Ipoteza din 30.09 (volum mare de curse fragmentate) era incompletă. La 21.10: 7.531 curse închise fără adresă de sosire.
- **Fix** (`sync-traccar-masini` v7): geocodare inversă prin Photon (`photon.komoot.io`, date OSM, gratuit, fără cheie) cu `layer=street` (fără el întoarce cel mai apropiat obiect de orice tip); fallback fără layer (localitate), apoi coordonatele ca text. Eșec de rețea/HTTP => NULL și rândul e reluat la rularea următoare; 3 eșecuri la rând opresc geocodarea în rularea respectivă.
- **Coloane noi** `curse.latitudine_stop` / `longitudine_stop` (`supabase/schema-curse-coordonate-stop.sql`), completate retroactiv din `masini_pozitii`.
- **Completare treptată**: la finalul fiecărei rulări de cron (5 min) se completează adresele lipsă, cele mai recente curse întâi (buget 100 s/rulare, max. 3 cereri în zbor, start la cel mult 1 cerere/secundă, cache pe coordonate rotunjite la 4 zecimale). La 22.10 dimineața: 7.889 curse cu adresă de pornire, 0 fără; 5 fără sosire.
- Atenție: fiecare UPDATE pe `curse` scrie în `jurnal_activitate` (trigger `jurnal_curse`) — completarea retroactivă a adăugat zeci de MB de rânduri de jurnal.
- Dacă Photon cade/blochează: loguri `[geocodare] Photon a răspuns <cod>`; alternative cu cheie (LocationIQ / Geoapify) sau Nominatim găzduit propriu.
- Funcția `debug-geocode` din Supabase e doar de diagnostic (se poate șterge din dashboard).

## 2026-10-27 — Eroare „Activități detectate pe parcele" la Săbăreni (HTTP 546)
- Simptom: pe perioade de ~8+ zile (ex. 02.10–10.10) pagina arăta „Eroare la încărcarea activităților detectate."; logurile Edge arătau `get-sesiuni-detectate` → 546 (limită de resurse worker), iar perioadele ≤6 zile mergeau.
- Cauză: după importul parcelelor din SW Maps, contururile Săbăreni au 229–1644 de vârfuri (~7.800 în total, față de ~50 înainte). `gasesteParcela()` rula ray-casting pe TOATE vârfurile TUTUROR parcelelor pentru fiecare citire GPS (~31.000 citiri / 9 zile, 13 utilaje).
- Fix (v9 deployat): pre-filtru bounding-box per parcelă în `gasesteParcela` (rezultate identice). Fișier: `supabase/functions/get-sesiuni-detectate/index.ts`.
- De ținut minte: `get-combustibil-parcele` și `get-utilaj-istoric-parcele` au aceeași funcție `gasesteParcela` fără pre-filtru — dacă ecranele lor dau 546/lentoare pe perioade lungi la Săbăreni, se aplică același fix.

## 2026-10-27 — Corecții de stoc negative la „Alimentare gestiune fermă" (substanțe)
- Cerință Radu: stocul faptic ≠ scriptic, vrea să poată alinia cu contabilitatea.
- `alimenteaza_substanta` / `editeaza_alimentare_substanta` acceptă acum cantitate NEGATIVĂ (≠ 0); constrângerea `substante_intrari_cantitate_check` e acum `cantitate <> 0`. SQL: `supabase/schema-corectii-stoc-negative.sql` (aplicat în Supabase ca migrare).
- La cantitate negativă prețul introdus se ignoră: intrarea se salvează la prețul mediu curent, deci prețul mediu nu se schimbă (consistent cu `recalculeaza_stoc_substanta`).
- UI: `app/substante/SubstanteScreen.tsx` — câmpul de preț se dezactivează la cantitate negativă, mesaj explicativ, validări relaxate (și la editarea unei alimentări).
- Același 2026-10-27: NUTRI-MEAL 6-12-44 (SABMAUX000394) convertit din buc în kg (×25) la toate fermele (backup: `backup_nutrimeal394_*_20261027`).
- Același lucru făcut și la Materii prime (`alimenteaza_materie_prima`, `editeaza_alimentare_materie_prima`, constrângerea `materii_prime_intrari_cantitate_check`; UI în `MateriiPrimeScreen.tsx`).

## 2026-10-30 — Secțiunea „Inventar masă verde”
- Cerință Radu: câte un buton pe fermă; la fiecare fermă import din SW Maps cu contururile gazonului rămas (parcele cu numele reale: 10, 3 etc.); raport printabil cu desenul parcelei inițiale (gri) și conturul măsurat al masei verzi (verde) suprapus exact, plus legendă (suprafață totală mp / masă verde mp), la data inventarului.
- Decizii Radu: data inventarului se alege la import; importurile NU modifică parcelele (nici contur, nici suprafață) și se păstrează în istoric (raport nou la fiecare import); acces doar admin_central.
- Date: tabele `inventar_masa_verde` + `inventar_masa_verde_parcele` (RLS doar admin_central); fiecare rând păstrează un instantaneu al parcelei (suprafață + contur) la data inventarului. SQL: `supabase/schema-inventar-masa-verde.sql` (aplicat ca migrare).
- UI: `/inventar-masa-verde` (butoane pe ferme), `/inventar-masa-verde/[fermaId]` (import + istoric + raport + Tipărește), `components/ImportInventarMasaVerde.tsx`, `components/RaportMasaVerde.tsx`, `lib/inventarMasaVerde.ts`; link „Inventar masă verde” în meniu (doar admin_central).
- Import: potrivire după nume (cheieNume), apoi pe hartă (≥50% din contur în parcelă); mai multe contururi pe aceeași parcelă se adună; avertisment dacă masa verde depășește suprafața parcelei.
- 2026-10-30 (fix): raportul „Inventar masă verde” ieșea pagină goală la tipărire — la tipărire se ascund toți copiii direcți ai `.inventar-ecran` în afară de `.raport-mv`, iar raportul era imbricat într-un div. Acum `RaportMasaVerde` e copil direct al `.inventar-ecran` (vezi comentariul din InventarFermaScreen.tsx); verificat cu PDF A4 randat pe structura reală (header + main + main).

## 2026-11-11 — Lucrări ale utilajelor ÎN AFARA parcelelor („Activități parcele”)
- Cerință Radu: un utilaj care lucrează în afara parcelelor (valabil la toate 5 fermele) nu apărea nicăieri; vrea să apară în „Activități parcele”, cu ore și consum de motorină monitorizate ca în parcele, dar marcat clar „în afara".
- Decizii Radu: detecție = ORICE perioadă de funcționare (contact sau mișcare ≥20 m) în afara tuturor parcelelor fermei, fără filtru de distanță/viteză, minim 10 min (`PRAG_MINIM_MINUTE_AFARA`); confirmarea se salvează ca „lucrare în afara fermei" (tip lucrare + text liber „Unde / pentru cine").
- `get-sesiuni-detectate` v10 (deployat): sesiuni cu `in_afara: true`, `parcela_id: null`; aceleași reguli (continuitate, gap ≤1h, ore, litri din bilanț de masă); deduplicare și față de `lucrari_in_afara_fermei`.
- Tabel nou `lucrari_in_afara_fermei` (`supabase/schema-lucrari-in-afara-fermei.sql`, aplicat ca migrare): un rând / sesiune GPS, `grup_id` comun pentru cele confirmate împreună; ore_lucru (0–24) / locatie / note doar pe primul rând; RLS: admin_central tot, admin_ferma select + insert pe ferma sa; jurnal activitate.
- UI (`ActivitatiParceleScreen.tsx`): grup separat „ÎN AFARA PARCELELOR / FERMEI" (portocaliu) per utilaj și zi, după parcelele numerotate; formular: ore (0–24), tip lucrare (fără cele cu consumabile), unde/pentru cine, notă; apare și pe fișa de teren tipărită. Listă „Lucrări în afara parcelelor / fermei, confirmate" cu totaluri ore + motorină: `components/LucrariInAfaraInregistrate.tsx`.
- Atenție: fără filtru, manevrele prin curte și deplasările pe drum >10 min în afara parcelelor vor apărea ca sesiuni „în afara"; pragul se poate ridica din constanta de mai sus. Lucrul în parcelele altei ferme proprii e tot „în afara" pentru ferma de origine a utilajului.
- Rămas de făcut (la cerere): bucket „în afara" în rapoartele de combustibil pe parcele; pre-filtru bbox și în `get-combustibil-parcele` / `get-utilaj-istoric-parcele`.
- 2026-11-11 (fix, `get-sesiuni-detectate` v11): Autostack (utilaj de recoltare) apărea „în afara parcelelor" — de fapt stătea la ralanti în garaj (contact pornit, fără mișcare). Acum: (1) utilajele marcate „de recoltare" nu mai produc sesiuni „în afara"; (2) pentru celelalte utilaje, în afara parcelelor contează doar mișcarea reală (≥20 m între citiri), nu și contact-ul singur. În parcele regula rămâne neschimbată (ralanti-ul contează). Efect secundar: o oprire pe loc în afara parcelelor (ex. încărcare la client) rupe sesiunea în bucăți.

## 2026-11-11 — Pagina „Rapoarte”: listing Ferme–Parcele–Suprafețe
- Cerință Radu: în rapoarte, un buton care dă un listing Ferme–Parcele–Suprafețe măsurate la zi; format: pagină printabilă A4.
- Pagină nouă `/rapoarte` (`app/rapoarte/RapoarteScreen.tsx`), link „Rapoarte” în meniu (doar admin_central). Buton „Listing Ferme – Parcele – Suprafețe" generează raportul din `ferme` + `parcele` (suprafata_mp), cu data generării, tabel pe fermă (F1–F5), total pe fermă și tabel „Total general" (mp + ha, din care măsurat).
- Parcelele fără contur GPS valid sunt marcate „Fără contur — valoare declarată" (suprafața lor nu e măsurată) și nu intră în „din care măsurat". Tipărire A4 cu aceeași tehnică ca la Inventar masă verde (raportul e copil direct al `.rapoarte-ecran`).
- La 11.11.2026: 10 parcele fără contur (Bobicești 2, Holboca 3, Medgidia 3, Timișoara 2), Săbăreni 0.
- 2026-11-11 (decizie Radu): listingul din „Rapoarte" include DOAR parcelele cu contur GPS valid; cele 10 intrări fără contur valid (seed/test vechi: Bobicești P1, P3, B2, B3; Holboca H1–H3; Medgidia M1–M3; Timișoara T1–T2) sunt excluse, cu notă „X intrări fără contur valid nu sunt incluse". Datele din DB nu s-au modificat.
- 2026-11-11 (Radu): în listingul „Rapoarte", coloana „Cultură" = `parcele.tip_gazon` (rustic / pir / sedum / sport etc.); unde nu e completat rămâne gol (fără „—"). La 11.11 sunt completate doar 5 din 25: Bobicești P1 rustic; Medgidia P2 pir; Săbăreni 5 sedum, 8 sport, 9 pir. Se completează din pagina fermei (editare parcelă).
- 2026-11-11 (Radu): card „Listing parcele" și în secțiunea „Rapoarte" de pe Dashboard (doar admin_central) → `/rapoarte`; listingul se generează acum automat la deschiderea paginii.
- 2026-11-11 (Radu, pentru contabilitate — producția în curs de execuție): în listingul „Rapoarte" sunt evidențiate (fundal verde + coloana „Lucrări <an>" = DA) parcelele pe care au lucrat utilajele în anul curent. Criteriu: ≥ `PRAG_ORE_LUCRARI` (1 h) ore confirmate pe parcelă de la 1 ianuarie (durata sesiunilor GPS din `operatiuni`; la cele manuale, `ore_lucru`). Pragul exclude simplele traversări (ex. P4 Bobicești: 2 treceri, 0,4 h). La 11.11.2026 neevidențiate: Bobicești P4, Holboca „P1 sport nou", Săbăreni 8, Timișoara P4. Doar evidențiere, fără alte cifre (decizie Radu). Atenție: contează doar activitățile CONFIRMATE în „Activități parcele"; monitorizarea GPS există din aug.–sept. 2026.
- 2026-11-11 (Radu): pragul „parcelă în lucru" din listingul Rapoarte ridicat de la 1 h la 3 h (`PRAG_ORE_LUCRARI`). Neevidențiate acum: Bobicești P4, Holboca „P1 sport nou", Săbăreni 7 (1,3 h) și 8, Timișoara P4. La limită (3,1–3,4 h): Holboca „P3 b Rustic" și „P2 in lucru", Timișoara P3, Bobicești P2.

## 2026-11-13 — Raport inventar masă verde: recoltat + diferență nejustificată (furt/calamități)
- Cerință Radu: în tabelul raportului de inventar, pe fiecare parcelă, cantitatea de rulouri (mp) recoltată de la data ultimului inventar (dacă există), ca să vadă — pe lângă zonele calamitate (inundație, uscare) — cât s-a înregistrat ca vânzare și dacă există furt.
- Coloane noi în tabelul de sinteză (apar DOAR dacă măcar o parcelă are inventar anterior): „Inventar anterior (mp)" (+ data), „Recoltat înregistrat de atunci (mp)", „Diferență nejustificată (mp)" = anterior − masă verde actuală − recoltat. Pozitiv = gazon dispărut fără recoltare înregistrată; cu roșu peste toleranța de 2% (min 20 mp). „—" = parcela nu are inventar anterior. Mențiune și în legenda fiecărei parcele.
- „Recoltat înregistrat" = `operatiuni.cantitate_mp_recoltat` (confirmat în Activități parcele, tip Recoltare) pe parcelă, cu `data` strict după inventarul anterior și ≤ data inventarului curent. Inventarul anterior = cel mai recent inventar al fermei cu `data_inventar` strict mai mică (tiebreaker `created_at`); masa verde anterioară se adună pe toate contururile parcelei.
- Fișiere: `lib/inventarMasaVerde.ts` (tip `ComparatieParcela`, `formatDataScurta`), `components/RaportMasaVerde.tsx` (coloane + legendă + stil tabel lat), `app/inventar-masa-verde/[fermaId]/InventarFermaScreen.tsx` (`calculeazaComparatie`, paginat). Fără schimbări de schemă DB.
- Limite: compară doar parcele cu același `parcela_id` între inventare; recoltarea e cea CONFIRMATĂ (monitorizare GPS din aug.–sept. 2026); dacă două măsurători de masă verde se suprapun, suprapunerea se numără de două ori (ca la import).

## 2026-11-14 — Pagina „Recoltare gazon" (control utilaje de recoltare)
- Context: investigația F5 Săbăreni (parcelele 3 și 10, inventare 30.10 → 13.11, ~8.000 mp „nejustificați" pe fiecare). Cauza: Steyr 4100 Kompakt a lucrat 9–13 nov (contact + motorină în senzor), dar sesiunile n-au fost validate în „Activități parcele" → recoltarea nu e în `operatiuni`.
- Cerință Radu: raport pe fermă + interval cu ore / motorină / mp recoltați / utilaj, ca să se vadă de unde apar diferențele de inventar, independent de raportările șefilor de fermă.
- Pagină nouă `/recoltare-gazon` (`app/recoltare-gazon/RecoltareGazonScreen.tsx`), doar admin_central; link „Recoltare gazon" în meniu (după „Rapoarte") și card 🌱 în Dashboard → secțiunea Rapoarte.
- Pe fiecare utilaj de recoltare al fermei (`este_utilaj_recoltare`), pe zile: ore motor + motorină (din `get-combustibil-report` → `consum_zilnic`, bilanț de masă pe citiri filtrate: elimină valorile peste capacitate, ex. codul de eroare 6553,2 al sondei Autostack, și glitch-urile tranzitorii), L/h, mp declarați (`operatiuni` tip Recoltare), mp/h, parcele, sesiuni NEVALIDATE (`get-sesiuni-detectate`).
- Marcaje: roșu = zi lucrată (≥1 h motor) fără recoltare declarată; portocaliu = sesiuni nevalidate; înregistrări sub 10 mp = „de umplutură". Fiecare utilaj de recoltare se judecă separat (corecție Radu 14.11: la F5, Autostack intră în teren când Steyr 4100 Kompakt nu face față — nu lucrează în tandem, recoltarea fiecăruia se declară pe el). Utilaj fără nicio zi declarată în interval → fără estimare, doar marcaj roșu.
- „Estimat nedeclarat" = ore motor × randamentul mediu al utilajului (mp/h) din zilele cu recoltare declarată în același interval — orientativ.
- Fără schimbări de schemă sau de edge functions. Ciorna veche din `Claude outputs/` redenumită `.txt` (nu mai intră în tsc).

## 2026-11-16 — Export Excel: stoc materii prime pe ferme (Dashboard → Rapoarte)
- Cerință Radu: în zona Rapoarte din Dashboard, buton de export al stocurilor de materii prime pe fiecare fermă, în Excel.
- Card-buton „📥 Export stoc materii prime" (doar admin_central) în Dashboard → Rapoarte; `CardInfo.actiune` = card fără navigare (componenta `CardActiune`, cu stare „Se generează…" / eroare pe card).
- `lib/exportStocMateriiPrime.ts`: generează în browser `stoc-materii-prime-AAAA-LL-ZZ.xlsx` din `materii_prime` (stoc_curent, pret_unitar — aceleași cifre ca /materii-prime). Foi: „Centralizator" (fermă, nr. articole, valoare stoc — formule către foile fermelor + TOTAL); câte o foaie pe fermă (Nr., Denumire, Cod, UM, Stoc curent, Preț unitar, Valoare = formulă stoc × preț, TOTAL, filtru, antet înghețat, A4 landscape); „Toate fermele" (listă plată cu coloana Fermă). Codul se extrage din paranteza de la finalul denumirii (ex. SABMPRIM000277). Articolele fără preț nu intră în valoare (mențiune pe foaie).
- Dependență nouă: `exceljs@4.4.0`, încărcată dinamic doar la apăsarea butonului. Verificat: fișier generat cu date de test, formule recalculate corect în LibreOffice; `next build` compilează.
- 2026-11-16 (completare Radu: „tot nomenclatorul de substanțe pe verticală, iar pe orizontală stocul pe fiecare fermă"): exportul devine „Export stocuri (Excel)" → `stocuri-ferme-AAAA-LL-ZZ.xlsx`; `lib/exportStocMateriiPrime.ts` redenumit `lib/exportStocuriFerme.ts` (`exportaStocuriFerme`). Foaie nouă „Substanțe pe ferme": toate cele 49 de articole din `substante_nomenclator` (alfabetic) × cele 5 ferme, cu stocul curent din `substante` + coloana Total (formulă SUM); celulă goală = nu e în gestiunea fermei, 0 = în gestiune, fără stoc; antet + primele 3 coloane înghețate. Centralizatorul are acum și „Valoare substanțe (lei)" (stoc × preț). Foile de materii prime pe fermă se numesc „MP <fermă>", lista plată „MP toate fermele". `fullCalcOnLoad` — Excel recalculează formulele la deschidere.

## 2026-11-17 — Raport „Consumuri lunare" (Dashboard → Rapoarte)
- Cerință Radu: „exact pentru ce a fost creat programul" — aleg Ferma + luna → raport cu tot ce s-a utilizat pe fiecare parcelă: motorină, materii prime, fertilizatori; printabil sau export Excel.
- Pagină `/consumuri-lunare` (`app/consumuri-lunare/ConsumuriLunareScreen.tsx`), doar admin_central; card 📊 „Consumuri lunare" primul în Dashboard → Rapoarte + link în meniu. Luna implicită = luna trecută.
- Logică + export în `lib/consumuriLunare.ts` (`incarcaConsumuriLunare`, `exportaConsumuriExcel`):
  - motorină pe parcelă: `get-combustibil-parcele` (bilanț de masă pe sesiunile GPS); CONFIRMATE în totaluri, NECONFIRMATE afișate separat, orientativ (avertisment „raportul devine definitiv după confirmare"); utilaje necalibrate → ore fără litri;
  - motorină în afara parcelelor: `lucrari_in_afara_fermei.litri_combustibil`;
  - fertilizanți/tratamente: `operatiuni_substante` × `substante`; materii prime: `operatiuni_materii_prime` × `materii_prime` (filtru pe fermă + `operatiuni.data` în lună);
  - ore de lucru pe parcelă și pe tip (durata sesiunii GPS; manual → `ore_lucru`), mp recoltați;
  - lei: substanțe/MP la `pret_unitar` curent din gestiunea fermei; motorină la prețul mediu ponderat din `rezervor_alimentari` al fermei până la sfârșitul lunii (ca „Cost de producție").
- Ecran/tipărire A4: sumar pe parcele (ore, L, lei pe categorii, total, mp recoltați) + total fermă pe articole (pagina 1), apoi câte un bloc pe parcelă (nerupt între pagini), lucrări în afara parcelelor; parcelele fără consum listate separat.
- Excel `consumuri-<ferma>-AAAA-LL.xlsx`: „Sumar pe parcele" (formule SUM), „Detaliat" (o linie per articol/utilaj, filtre), „Articole x parcele" (matrice cantități), „Total pe articole".
- `get-combustibil-parcele` v3 (doar în repo până la deploy): pre-filtru bounding-box în gasesteParcela (ca get-sesiuni-detectate v9) — fără el, o lună întreagă la Săbăreni riscă HTTP 546. Rezultate identice. Deployat (v13, apoi v14 cu fixul de mai jos).
- Verificat: tsc OK; logica + Excel testate pe date de test (totaluri și formule recalculate corect în LibreOffice).

## 2026-11-17 — Consum exagerat Autostack (209 L în 1,2 h pe 10.11)
- Cauză: trackerul Autostack e alimentat după heblu; ultima citire înainte de tăierea curentului e adesea 0 L (eroare sondă). `eliminaFluctuatiiTranzitorii` elimină un 0 doar dacă revine în 15 min — aici urma o noapte fără date → bilanțul zilei = 209 − 0 = 209 L (real: 209 → 186,3 = ~23 L).
- Fix în cod (4 edge functions: get-combustibil-report, get-combustibil-parcele, get-sesiuni-detectate, get-cost-productie):
  - `filtreazaCitiriPlauzibile`: 0 L exact = eroare (era `>= 0`, acum `> 0`);
  - funcție nouă `eliminaSalturiNeconfirmate` aplicată după `eliminaFluctuatiiTranzitorii`: un salt ≥ 15 L e acceptat doar dacă citirea următoare îl confirmă; dacă următoarea revine la nivelul dinainte (oricât de târziu) sau saltul e ultima citire → eliminat.
  - Verificat pe citirile reale Autostack 9–12.11: ~6 / ~23 / ~18 / ~27 L pe zi.
  - DEPLOYAT 17.11 cu acordul lui Radu: get-combustibil-report v26, get-combustibil-parcele v14 (bbox + fix), get-cost-productie v13, get-sesiuni-detectate v19.
- Plasă de siguranță în UI (Recoltare gazon, Consumuri lunare): consum > 60 L/h (sau > 30 L în < 0,5 h) marcat „⚠ consum suspect".
- De reținut: orele Autostack sunt subestimate (contactul flichează) — ex. 10.11 a mers ~10:17–12:14, raportul arată 1,2 h.

## 2026-11-17 — Consumuri lunare: eroare 546 (CPU Time exceeded) la motorină
- Cauză: o lună întreagă × 13 utilaje (Săbăreni) într-o singură cerere get-combustibil-parcele depășea limita de CPU.
- get-combustibil-parcele v4: parametri opționali `utilaj_id` (un singur utilaj) și `fara_zilnic=1` (sare peste consum_zilnic); nivelLaMoment cu căutare binară. Comportament implicit neschimbat.
- lib/consumuriLunare.ts: câte o cerere per utilaj, 4 în paralel, 1 reîncercare; avertisment cu utilajele eșuate.
- Funcția publicată (versiunea 15, 17.11.2026).

## 2026-11-17 — Ferme → parcelă → Istoric operațiuni: detalii utilaj
- Radu: „vreau raportul mai detaliat - ce utilaj a fost".
- ParcelaPanel: fiecare operațiune arată acum utilajul (🚜), intervalul orar al sesiunii GPS (ora României) și cine a validat-o (utilizatori.nume). Sortare: dată desc, apoi ora de început desc.
- Operatiune (lib/operatiuniTypes.ts): câmpuri opționale sesiune_inceput, sesiune_sfarsit, utilaje, utilizatori.

## 2026-11-17 — Istoric operațiuni: buton „Modifică” pe fiecare operațiune
- Radu: „și un buton de modificare a operațiunii la fiecare în parte".
- components/EditareOperatiune.tsx (nou): corectare tip, dată, utilaj (utilajele fermei), ore, mp recoltați (doar la Recoltare), notă. Intervalul sesiunii GPS rămâne neschimbat; consumurile se corectează în continuare din ConsumuriOperatiune.
- Vizibil doar pentru admin_central (ParcelaPanel `editable`).
- Completare (Radu: „la tip operațiune să pot introduce cantitatea și materia primă folosită dacă aleg însămânțare/fertilizare/tratament"): în EditareOperatiune, pentru Fertilizare solidă / Tratamente foliare se pot adăuga substanțe + cantitate, pentru Însămânțare materii prime + cantitate (mai multe linii, ml/g acceptate). INSERT în operatiuni_substante / operatiuni_materii_prime → stocul scade prin triggerele scade_stoc_*. Liniile existente se corectează din ConsumuriOperatiune (nu există ștergere — fără politică DELETE în RLS).

## 2026-11-22 — Inventar masă verde: zone calamitate măsurate separat
- Radu: „când am măsurat am ocolit zonele calamitate în același poligon. De acum voi măsura exact conturul verde, apoi voi măsura separat poligoane noi în cadrul aceleiași parcele și le voi da nume".
- DB (migrare `inventar_masa_verde_zone_calamitate`): `inventar_masa_verde_parcele.tip` ('masa_verde' implicit | 'calamitat') + `cauza`. Inventarele vechi rămân neschimbate.
- Import (components/ImportInventarMasaVerde.tsx): coloană „Tip” pe fiecare poligon (+ câmp cauză). Auto: nume = parcela → contur verde; nume = parcela + text („3 inundație”, „10-uscat”) → zonă calamitată (cauza = textul; numele întregi existente ca „P3 b Sport” rămân parcele); nume fără parcelă dar cu cuvânt de calamitate → calamitat, parcela după hartă. Avertizare dacă zona nu e ≥90% în conturul verde.
- Calcul (lib/inventarMasaVerde.ts): masa verde efectivă = contur verde − zone calamitate. Comparația: calamitat nou = zone acum − zone la inventarul anterior; diferență nejustificată = anterior − actual − recoltat − calamitat nou.
- Raport: coloane „Zone calamitate (mp)” și „Calamitat nou (mp)” (doar dacă există), zone portocalii pe desen, legendă cu cauzele și conturul verde măsurat.
- Limită: la primul inventar cu zone separate, „calamitat nou” poate include zone vechi (ocolite anterior în contur) — menționat în raport.

## 2026-11-23 — Consumuri lunare: preț motorină introdus manual
- Radu: „acolo unde nu avem prețul motorinei [...] să am posibilitatea să introduc eu manual într-un câmp prețul în lei/litru, astfel încât să-mi iasă totuși raportul".
- ConsumuriLunareScreen: câmp „Preț motorină (lei/L)" deasupra raportului (portocaliu când ferma nu are achiziții cu preț). Valoarea recalculează instant raportul (fără reîncărcare): valori motorină pe parcele, totaluri, tipărire, Excel. Gol = prețul mediu din achiziții (rezervor_alimentari), dacă există. Ultimul preț manual se ține în browser pe fermă (localStorage, best-effort).
- lib/consumuriLunare.ts: `aplicaPretMotorina(raport, pret)`; câmpuri noi `pretMotorinaAchizitii`, `pretMotorinaManual`; nota din Excel și antetul raportului spun sursa prețului.

## 2026-11-23 — Consumuri lunare: motorină aproximată pentru utilaje fără date de la sondă
- Radu: „aproximează-mi în tabel consumul în funcție de consumul mediu pe oră al unui JCB — mai avem unul la Holboca, Medgidia — cu o notă că e aproximat. Asta doar acolo unde nu avem date citite." Context: F3 - JCB (Bobicești) n-a transmis niciodată nivelul sondei (0 citiri cu nivel din 8.583, de la 26.09).
- lib/consumuriLunare.ts: pentru liniile de motorină cu litri = null și ore > 0, model = numele fără prefixul fermei („F3 - JCB" → „jcb"); referințe = utilaje active calibrate cu același model, din orice fermă; medie L/h = Σ litri / Σ ore din sesiunile confirmate pe parcele ale referințelor în aceeași lună (fără linii > 60 L/h; referință cu < 1 h ignorată). litri = ore × medie; câmp `estimat { lph, referinta }`. Avertisment „APROXIMAT — …" în raport și Excel; fără referințe → avertisment, rămâne fără litri.
- UI: „≈" în coloana Litri + „* aproximat: X L/h × ore (media …)"; Excel „Detaliat": nota APROXIMAT în coloana de observații. Valorile aproximate intră în totaluri.
- Fix (aceeași zi): F3 - JCB a primit între timp capacitatea rezervorului (81 L) → funcția îl trata drept calibrat și întorcea 0 L (fără citiri), deci aproximarea nu pornea. Acum: utilajele cu ore > 0 dar 0 L peste tot și fără NICIO citire de nivel > 0 în lună sunt tratate ca „fără date" (litri = null) → intră la aproximare. În media de referință nu intră liniile cu 0 L.

### Cost de producție — doar costuri directe, schema (2026-11-25)
Decizie Radu: costurile indirecte și overhead-ul rămân în contabilitate
(SmartBill Conta, contabilă nouă). Aplicația livrează DOAR costurile directe,
lunar, pe fermă / parcelă / ciclu: cantități + valori (motorină, substanțe,
materii prime), costuri directe manuale, ore lucrate, mp recoltați + masă
verde rămasă. Înainte de 1 oct 2026 consumul s-a tratat empiric în
contabilitate — aplicația NU estimează sold inițial; ciclurile începute
înainte de 1 oct au `complet = false`. Cantitatea recoltată rămâne în mp
(fără pulsuri / factor de conversie).

Migrare `cost_productie_directe` (fișier `supabase/schema-cost-productie-directe.sql`):
- `parcele_cicluri` — interval inclusiv, excludere suprapuneri (btree_gist),
  `complet` generat; scriere admin_central, citire admin_ferma pe ferma lui.
- `operatiuni_substante.pret_unitar_consum`, `operatiuni_materii_prime.pret_unitar_consum`
  — CMP fixat la insert (trigger `aa_pret_consum_*`). Rândurile vechi = NULL →
  job-ul folosește CMP curent și marchează `preturi_aproximate`.
- `operatiuni_consum` — consumul înghețat pe operațiune (motorină din sondă ×
  preț mediu rezervor, valoare materiale, ore, mp), scris doar de service role.
- `costuri_directe_manuale` — servicii terți / ambalare / altele, pe parcelă.
- `cod_smartbill` pe `substante_nomenclator` și `materii_prime_nomenclator`.

Constatare: la recoltare, mp e salvat pe UN singur rând din grupul
(utilaj, parcelă, zi) — restul sesiunilor GPS din grup au NULL intenționat
(141 grupuri / 505 rânduri). Agregările trebuie să însumeze pe grup, nu să
trateze NULL ca lipsă.

Rămas: edge function care populează `operatiuni_consum`; ecran cicluri;
ecran costuri directe manuale; export lunar pentru contabilitate.

### Tip gazon la recoltare + curățenie parcele (2026-11-25)
- Migrare `operatiuni_recoltare_tipuri` (operatiune_id, tip_gazon ∈ Rustic/Sport/Supersport/Pir, mp),
  unic pe (operatiune, tip). Pe primul rând al grupului (utilaj, parcelă, zi);
  `operatiuni.cantitate_mp_recoltat` = suma liniilor (compatibilitate cu rapoartele existente).
- `/activitati-parcele`: la utilajele de recoltare, linii „tip gazon + mp” (+ Alt tip de gazon),
  validare: tip obligatoriu, mp > 0, fără tip duplicat. Formularul printabil listează cele 4 tipuri.
- Backfill din note: 113 recoltări cu „rustic”/„sport” (un singur tip) → linii create automat.
  Rămase fără tip: 11 amestecate (rustic+sport în notă), 27 fără notă, 41 cu 1 mp fictiv
  (note de tip „NU APARE NIMIC”, „nu este recoltat nimic”) — de decis cu Radu.
- Parcela 9 Săbăreni (pir): recoltarea de 1 mp din 09.10 corectată la 0, ciclu „în creștere”.
- Șterse 12 parcele de test (10 fără poligon și fără operațiuni + „Parcelă B2/B3” Bobicești,
  cu cele 2 operațiuni de test din 07.08). Rămân 28 de parcele, toate cu ciclu deschis
  din 01.03.2026 (dată aproximativă, `complet = false`).

### Consumuri lunare = raportul de costuri directe pentru contabilitate + lună închisă (2026-11-25)
Decizie: în loc de o edge function separată care să „înghețe" consumul pe fiecare
operațiune (`operatiuni_consum`, creată și ștearsă în aceeași zi, goală), raportul
existent `/consumuri-lunare` devine exportul pentru contabilitate, iar luna se
ÎNCHIDE după trimitere.
- Tabel nou `consumuri_lunare_inchise` (ferma_id, luna 'AAAA-LL', raport jsonb,
  inchis_de, inchis_la; unic pe fermă+lună; RLS admin_central; jurnal activitate).
  Butoane „Închide luna (trimis la contabilitate)" / „Redeschide luna". O lună
  închisă se încarcă din snapshot (exact cifrele trimise, inclusiv prețul manual
  al motorinei); confirmarea avertizează dacă există sesiuni neconfirmate sau
  motorină fără preț.
- `lib/consumuriLunare.ts`: pe fiecare parcelă — ciclul activ la sfârșitul lunii
  (`parcele_cicluri`, avertisment dacă ciclul s-a schimbat în lună / lipsește),
  recoltat pe tip gazon (`operatiuni_recoltare_tipuri`), masa verde din cel mai
  recent inventar ≤ sfârșitul lunii (masa_verde − calamitat), costuri directe
  manuale (`costuri_directe_manuale`, intră în total). Materiale evaluate la
  `pret_unitar_consum` (CMP la momentul consumului); fără el → CMP curent,
  marcat „preț aproximat". Cod SmartBill din nomenclator.
- Excel: Sumar cu ciclu / directe manuale / masă verde; Detaliat și Total pe
  articole cu „Cod SmartBill"; foi noi „Producție" (recoltat pe tip + masă verde)
  și „Explicații" (pentru contabilă).
Rămas: ecran pentru cicluri (închidere/deschidere ciclu nou), ecran pentru
costuri directe manuale, completarea codurilor SmartBill în nomenclatoare.

### Coduri SmartBill în câmp propriu + Dashboard curățat (2026-11-26)
- Date: codul de produs era scris în denumire, între paranteze („ACTELLIC 50 EC (SABMAUX000423)").
  Mutat în `substante_nomenclator.cod_smartbill` / `materii_prime_nomenclator.cod_smartbill`
  (57 din 58; „Semințe gazon" nu are cod) și scos din denumire — atât în nomenclator, cât și în
  `substante.nume` / `materii_prime.nume` (copii identice). Denumirea veche = nume + ' (' + cod + ')';
  fiecare modificare e și în jurnalul de activitate.
- Verificat 2026-11-26 cu exportul nomenclatorului SmartBill (CODURI_PRODUSE.xlsx, 1.994 produse):
  toate cele 57 de coduri există în SmartBill, cu aceeași denumire — inclusiv cele cu formă
  neobișnuită (SABOM014, SABMAUX00060/00037/00061, SABMAUX0000119, SABPRIM000272, MEDMAUX000013).
  „Semințe gazon" (fără stoc, fără consumuri) nu are corespondent.
  UM diferite față de SmartBill (contează la cantitățile din export): FERTIL 12,5, LIFE NG+,
  SULFAT DE AMONIU, TOP DRESSING BIG BAG — aplicația kg, SmartBill t; NUTRI-MEAL 6-12-44 sac 25 kg —
  aplicația kg, SmartBill bucată (sac); Green Tech Rooter 1L — aplicația l, SmartBill bucată.
  Restul diferențelor sunt doar de scriere (l/litru, buc/bucata/rola/sac).
  Decizie Radu: aplicația rămâne pe kg / l (consumuri mici, ex. 12 kg); contabilitatea schimbă
  unitatea de măsură în SmartBill la cele 6 produse. Fără conversie în aplicație.
- Afișare: coloană „Cod SmartBill" în Substanțe și Materii prime (nomenclator — căutare și după cod,
  „fără cod" cu roșu —, stoc curent, raport printabil de stoc lângă codurile S1..), cod după denumire
  în istoricul alimentărilor; câmp „Cod SmartBill" la adăugarea în nomenclator; export
  „Stocuri ferme": coloană Cod SmartBill pe matricea de substanțe, codul din nomenclator la materii
  prime. Codurile S1.. (poziția în lista fermei, folosite pe formularele tipărite) rămân neschimbate.
- Dashboard: scoase cardurile „Cost de producție" și „Cheltuieli indirecte" (indirectele rămân în
  contabilitate). Paginile rămân accesibile direct la adresa lor.
- 2026-11-26: „Tipărește stoc" la Substanțe (admin general) — listă nouă lângă buton: o fermă anume
  (raport doar pentru ea, fără pagina de total) sau „Toate fermele (câte o pagină)" ca înainte.
- 2026-11-26: Panoul parcelei (ParcelaPanel) — câmp nou „Cultivată în" (lună + an). Nu e coloană nouă
  în `parcele`: e `data_start` al ciclului curent din `parcele_cicluri` (prima zi a lunii), ca să
  existe o singură sursă (aceeași dată decide „complet/incomplet" în Consumuri lunare). La salvare
  se actualizează ciclul curent (și se șterge nota „dată aproximativă") sau se creează unul, dacă
  parcela nu are. Editabil doar de admin general (la fel ca restul descrierii și ca RLS-ul pe cicluri);
  adminul de fermă îl vede.

## 2026-12-03 — Zone calamitate hașurate în raportul de masă verde
- `components/RaportMasaVerde.tsx`: zonele `tip='calamitat'` se desenează acum cu **hașură diagonală portocalie** (pattern SVG `url(#hc-...)`, rotit 45°) în loc de umplere plină, ca să se vadă clar că sunt zone afectate din interiorul conturului verde. Legenda „Zone calamitate" folosește același model (repeating-linear-gradient). `print-color-adjust` extins pe `svg rect` pentru fidelitate la tipărire.
- Context: inventarul Săbăreni 03.12 (p10 71.777 + „p10 cont" 7.581 = 79.368 mp masă verde; p10.1 567 + p10.2 495 = 1.062 mp calamitate, 100% în interiorul p10). Modelul de date (tip 'calamitat', scăderea din masa verde, gruparea + cauze) era deja construit (30.10 / 22.11); lipsea doar randarea hașurată.
- Convenție import (reamintire): zonele calamitate se recunosc automat doar dacă sunt numite „parcelă + cauză" (ex. „10 uscat", „10 inundat"). Numite fără cuvânt-cauză (ex. „p10.1") → se setează manual Tip=„Zonă calamitată" + cauza în ecranul de import.

## 2026-12-04 — Buton „Printează harta" pe pagina fermei
- Pe pagina fermei (`app/ferme/[fermaId]/FermaTarlaScreen.tsx` → `FarmMap`): buton **„🖨️ Printează harta"** (sub comutatorul Stradă/Satelit). Rasterizează harta Leaflet (satelit + parcele colorate + etichete) ca imagine PNG cu `html2canvas`, apoi deschide o previzualizare de print.
- `components/PrintHartaFerma.tsx` (nou): overlay randat în `<body>` prin portal — imaginea hărții + tabel cu parcelele (Parcela, Suprafață mp/ha, Cultură=`tip_gazon`, An=anul ciclului curent din `parcele_cicluri.data_start`), rând Total jos. `@media print` ascunde restul aplicației (`body > *:not(.print-harta-root)`) și scoate o pagină A4 curată.
- CORS: adăugat `crossOrigin="anonymous"` pe TileLayer-ele OSM + Esri, ca `html2canvas` să rasterizeze plăcile fără să „păteze" canvas-ul (Esri World Imagery trimite ACAO:*).
- `FermaTarlaScreen` încarcă acum și ciclul curent pe parcelă (cel mai recent `data_start` din `parcele_cicluri`, filtrat pe fermă) și pasează `fermaNume` + `cicluPeParcela` la `FarmMap`.
- Dependență nouă: `html2canvas@^1.4.1` (package.json + package-lock.json).

### 2026-12-04 (fix) — Umplerea parcelelor în printul hărții
- `html2canvas` nu reda umplerile SVG semi-transparente ale Leaflet (ieșeau doar contururile peste imagine). Acum excludem din rasterizare stratul vectorial `svg` + `leaflet-marker-pane` și desenăm parcelele direct pe canvas (umplere `PARCELA_COLORS` + contur + etichetă albă) cu `map.latLngToContainerPoint`, scalat cu factorul html2canvas. Imaginea suprapusă (`RotatedImageOverlay`, un `<img>` în overlay-pane) rămâne — excludem doar `svg`, nu tot overlay-pane.

### 2026-12-04 (fix 2) — Aliniere parcele în printul hărții
- Desenul manual al parcelelor pe canvas (fix 1) ieșea nealiniat (scară/offset greșit față de plăcile rasterizate de html2canvas). Revenit la abordarea simplă: `html2canvas` fotografiază harta întreagă (aliniere identică cu ecranul), iar parcelele se randează pe **canvasul Leaflet** prin `preferCanvas` pe `MapContainer` — așa html2canvas le prinde cu tot cu umplere, fără proiecție manuală.

## 2026-12-10 — Raport nou „Consum pe parcelă" în secțiunea Rapoarte
- `components/RaportConsumParcela.tsx` (nou) + selector de raport în `RapoarteScreen` („Listing parcele" / „Consum pe parcelă"). Doar admin_central (ca toată pagina).
- Flux: fermă → parcelă → interval → tip consum (motorină / substanțe solide kg / substanțe lichide l / semințe) → cât s-a consumat, defalcat pe produs + cost, cu total pe interval.
- Surse: substanțe = `operatiuni_substante` × `substante`, filtrate pe `unitate_masura` (kg=solid, l=lichid — include îngrășăminte ȘI fitosanitare, decizie Radu 10.12); semințe = `operatiuni_materii_prime` × `materii_prime`; ambele legate de `operatiuni(parcela_id,data)`. Motorină = funcția edge `get-combustibil-parcele` (litri din sesiuni GPS confirmate) × preț mediu ponderat `rezervor_alimentari.pret_litru` (până la sfârșitul intervalului).
- Cost/linie: `pret_unitar_consum`, fallback pe prețul curent al articolului (marcat „~"). Momentan toate consumurile au prețul nefixat → apar cu „~".
- Rezultatul e o secțiune `.raport-lst` (ca listingul) → se poate tipări A4 cu Cmd+P. Substanțele în `buc` nu intră în solid/lichid (doar kg/l).

### 2026-12-10 (add) — Raport „Consum pe parcelă": buton print + tip „buc"
- Adăugat buton „Tipărește (A4)" (apare după generare, ascuns la print fiindcă e în afara `.raport-lst`).
- Adăugat tip de consum „Substanțe la bucată (buc)" — substanțele cu `unitate_masura='buc'` (CORAGEN, TELDOR, folie etc.), care nu intrau în solid/lichid.

### 2026-12-10 (add 2) — Card dashboard „Consum pe parcelă"
- Card nou în Dashboard (grup Rapoarte, admin_central): „Consum pe parcelă" → `/rapoarte?r=consum`.
- `RapoarteScreen` citește `?r=consum` din URL (via window.location, fără useSearchParams → fără Suspense) și deschide direct tabul „Consum pe parcelă".

### 2026-12-10 (fix) — Consum motorină pe interval lung
- `get-combustibil-parcele` depășea limita de timp a edge-function-ului pe intervale lungi (ex. 1 sept → azi) → raportul de motorină pica cu eroare generică. Fix în `RaportConsumParcela.tsx`: intervalul se împarte pe luni calendaristice (`intervaleLunare`) și se însumează. Funcția selectează sesiunile după `sesiune_inceput` (gte/lt), deci fiecare sesiune cade exact într-o lună → fără dublare/pierdere la totalul confirmat. Eroarea per-lună e acum mai clară (spune ce lună a eșuat).

### 2026-12-10 (fix 2) — Motorină pe parcelă: apel per utilaj (consistență cu Consumuri lunare)
- Raportul „Consum pe parcelă" cerea motorina pentru TOATE utilajele odată → funcția `get-combustibil-parcele` depășea limita de CPU și întorcea rezultate parțiale (mai puțini litri decât „Consumuri lunare"). Acum apelul se face PER UTILAJ (4 în paralel, 1 reîncercare), pe fiecare lună — exact tiparul din `consumuriLunare.ts`. Litrii = suma `litri_total` din senzor pe sesiunile confirmate (fără aproximare, ca în Consumuri lunare pentru utilaje cu senzor). Utilajele care eșuează sunt raportate ca notă, nu mai aruncă eroare.

### 2026-12-10 (v2) — „Consum pe parcelă": pe lună, toate consumurile
- Schimbat din interval arbitrar în selector de LUNĂ (`<input type="month">`) și din „un tip" în TOATE consumurile parcelei pe luna aleasă: Motorină, Substanțe solide (kg), Substanțe lichide (l), Substanțe la bucată (buc), Semințe — fiecare cu defalcare pe produs, subtotal, plus un Total general (cost). Motorina rămâne per-utilaj (4 paralel). Textele intro + card dashboard actualizate („pe lună").

### 2026-12-10 (v2.1) — Consum pe parcelă: include și sesiunile GPS neconfirmate
- La motorină, pe lângă linia „sesiuni confirmate" apare acum și „sesiuni GPS neconfirmate (reper)" — litri + cost incluse în subtotalul motorinei, marcate „~" (se pot schimba până sunt confirmate în /activitati-parcele). Orele se raportează separat: confirmate + neconfirmate.
