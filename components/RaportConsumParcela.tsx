'use client';

// 2026-12-10 (Radu): raport nou în secțiunea Rapoarte — pentru o parcelă, un
// interval și un tip de consum (motorină / substanțe solide / substanțe lichide
// / semințe), cât s-a consumat în interval, cu defalcare pe produs și cost.
//
// Surse:
//  - motorină: funcția edge `get-combustibil-parcele` (litri alocați pe parcelă
//    din sesiunile GPS CONFIRMATE), × prețul mediu ponderat al motorinei
//    cumpărate de fermă (`rezervor_alimentari.pret_litru`) până la sfârșitul
//    intervalului — aceeași logică de preț ca în raportul „Consumuri lunare".
//  - substanțe (solide = kg, lichide = l) și semințe: `operatiuni_substante` /
//    `operatiuni_materii_prime` legate de `operatiuni` (parcela_id, data).
//    „Substanțe solide/lichide" = TOT ce e în kg / litri (îngrășăminte +
//    fitosanitare), împărțit după unitatea de măsură (decizie Radu, 10.12.2026).
// Cost pe linie: `pret_unitar_consum` (prețul la momentul consumului); dacă
// lipsește, se folosește prețul curent al articolului și linia e marcată „~".

import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseUrl } from '../lib/supabaseClient';

type Ferma = { id: string; nume: string };
type ParcelaScurt = { id: string; ferma_id: string; nume: string };
type TipConsum = 'motorina' | 'solid' | 'lichid' | 'buc' | 'seminte';

type Linie = { nume: string; um: string; cantitate: number; cost: number | null; aproximativ: boolean };
type Rezultat = {
  tip: TipConsum;
  linii: Linie[];
  totalCost: number | null;
  costAproximativ: boolean;
  ore: number | null; // doar motorină
  pretUnitar: number | null; // doar motorină (lei/L folosit)
  neconfirmatInfo: string | null;
};

const ETICHETE: Record<TipConsum, string> = {
  motorina: 'Motorină',
  solid: 'Substanțe solide (kg)',
  lichid: 'Substanțe lichide (l)',
  buc: 'Substanțe la bucată (buc)',
  seminte: 'Semințe',
};

const nf0 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 3 });

function primaZiLuniiCurente(): string {
  const a = new Date();
  return `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}-01`;
}
function aziStr(): string {
  const a = new Date();
  return `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}-${String(a.getDate()).padStart(2, '0')}`;
}
function dataScurta(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
const lei = (n: number | null) => (n === null ? '—' : `${nf2.format(n)} lei`);

// Împarte [deLa, panaLa] (YYYY-MM-DD) pe luni calendaristice — funcția
// get-combustibil-parcele procesează greu (bilanț de masă + detecție GPS) și
// depășește limita de timp a edge-function-ului pe intervale lungi; o rulăm pe
// fiecare lună și însumăm (o sesiune aparține lunii în care începe).
function intervaleLunare(deLa: string, panaLa: string): { de_la: string; pana_la: string }[] {
  const out: { de_la: string; pana_la: string }[] = [];
  let cursor = deLa;
  let garda = 0;
  while (cursor <= panaLa && garda < 120) {
    garda++;
    const Y = Number(cursor.slice(0, 4));
    const M = Number(cursor.slice(5, 7)); // 1-based
    const ultimaZi = new Date(Y, M, 0).getDate();
    const sfLuna = `${Y}-${String(M).padStart(2, '0')}-${String(ultimaZi).padStart(2, '0')}`;
    out.push({ de_la: cursor, pana_la: sfLuna < panaLa ? sfLuna : panaLa });
    const next = new Date(Y, M, 1); // prima zi a lunii următoare
    cursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
  }
  return out;
}

type RandConsum = {
  cantitate: number | null;
  pret_unitar_consum: number | null;
  articol: { nume: string; unitate_masura: string | null; pret_unitar: number | null } | null;
  operatiuni: { parcela_id: string; data: string } | null;
};

// Grupează rândurile de consum (substanțe/semințe) pe produs, cu cost și flag aproximativ.
function grupeaza(randuri: RandConsum[], filtruUm?: (um: string) => boolean): Linie[] {
  const map = new Map<string, Linie>();
  for (const r of randuri) {
    const art = r.articol;
    if (!art) continue;
    const um = (art.unitate_masura ?? '').trim();
    if (filtruUm && !filtruUm(um.toLowerCase())) continue;
    const cant = Number(r.cantitate ?? 0);
    if (!(cant > 0)) continue;
    const pret = r.pret_unitar_consum ?? art.pret_unitar;
    const aprox = r.pret_unitar_consum === null && art.pret_unitar !== null;
    const cost = pret === null ? null : cant * Number(pret);
    const cheie = `${art.nume}::${um}`;
    const ex = map.get(cheie);
    if (ex) {
      ex.cantitate += cant;
      if (cost === null) ex.cost = ex.cost; // rămâne ce era (poate null handled mai jos)
      else ex.cost = (ex.cost ?? 0) + cost;
      if (cost === null) ex.aproximativ = true;
      ex.aproximativ = ex.aproximativ || aprox;
    } else {
      map.set(cheie, { nume: art.nume, um, cantitate: cant, cost, aproximativ: aprox || cost === null });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.nume.localeCompare(b.nume, 'ro'));
}

export default function RaportConsumParcela() {
  const [ferme, setFerme] = useState<Ferma[]>([]);
  const [parcele, setParcele] = useState<ParcelaScurt[]>([]);
  const [fermaId, setFermaId] = useState('');
  const [parcelaId, setParcelaId] = useState('');
  const [deLa, setDeLa] = useState(primaZiLuniiCurente());
  const [panaLa, setPanaLa] = useState(aziStr());
  const [tip, setTip] = useState<TipConsum>('motorina');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rezultat, setRezultat] = useState<Rezultat | null>(null);
  const [contextRaport, setContextRaport] = useState<{ ferma: string; parcela: string; deLa: string; panaLa: string } | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ data: f }, { data: p }] = await Promise.all([
        supabase.from('ferme').select('id,nume').order('nume'),
        supabase.from('parcele').select('id,ferma_id,nume').order('nume'),
      ]);
      setFerme((f as Ferma[]) ?? []);
      setParcele((p as ParcelaScurt[]) ?? []);
    })();
  }, []);

  const parceleFerma = useMemo(
    () =>
      parcele
        .filter((p) => p.ferma_id === fermaId)
        .sort((a, b) => a.nume.localeCompare(b.nume, 'ro', { numeric: true, sensitivity: 'base' })),
    [parcele, fermaId],
  );

  async function genereaza() {
    if (!parcelaId) {
      setError('Alege o parcelă.');
      return;
    }
    if (panaLa < deLa) {
      setError('Intervalul e invalid: data de sfârșit e înaintea celei de început.');
      return;
    }
    setLoading(true);
    setError(null);
    setRezultat(null);

    try {
      let rez: Rezultat;
      if (tip === 'motorina') {
        rez = await consumMotorina();
      } else if (tip === 'seminte') {
        rez = await consumArticole('operatiuni_materii_prime', 'materii_prime');
      } else {
        const um = tip === 'solid' ? 'kg' : tip === 'lichid' ? 'l' : 'buc';
        rez = await consumArticole('operatiuni_substante', 'substante', um);
      }
      setRezultat(rez);
      const ferma = ferme.find((f) => f.id === fermaId)?.nume ?? '';
      const parcela = parcele.find((p) => p.id === parcelaId)?.nume ?? '';
      setContextRaport({ ferma, parcela, deLa, panaLa });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Eroare la generarea raportului.');
    } finally {
      setLoading(false);
    }
  }

  // Substanțe / semințe: consum legat de operațiunile de pe parcelă în interval.
  async function consumArticole(
    tabel: 'operatiuni_substante' | 'operatiuni_materii_prime',
    articolTabel: 'substante' | 'materii_prime',
    um?: 'kg' | 'l' | 'buc',
  ): Promise<Rezultat> {
    const { data, error: err } = await supabase
      .from(tabel)
      .select(
        `cantitate,pret_unitar_consum,articol:${articolTabel}(nume,unitate_masura,pret_unitar),operatiuni!inner(parcela_id,data)`,
      )
      .eq('operatiuni.parcela_id', parcelaId)
      .gte('operatiuni.data', deLa)
      .lte('operatiuni.data', panaLa);
    if (err) throw new Error(err.message);

    const randuri = (data as unknown as RandConsum[]) ?? [];
    const linii = grupeaza(randuri, um ? (u) => u === um : undefined);
    const totalCost = linii.reduce<number | null>((s, l) => (l.cost === null ? s : (s ?? 0) + l.cost), null);
    const costAproximativ = linii.some((l) => l.aproximativ);
    return { tip, linii, totalCost, costAproximativ, ore: null, pretUnitar: null, neconfirmatInfo: null };
  }

  // Motorină: litri alocați pe parcelă (sesiuni confirmate) × preț mediu ponderat fermă.
  async function consumMotorina(): Promise<Rezultat> {
    type PL = { parcela_id: string; ore_total: number; litri_total: number | null; confirmat: boolean };
    type RU = { utilaj_id?: string; nume: string; eroare?: string; parcele: PL[] };

    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;

    // Apelul se face PER UTILAJ (câte 4 în paralel, cu o reîncercare): toată ferma
    // odată depășește limita de CPU a funcției get-combustibil-parcele și întoarce
    // rezultate parțiale (mai puțini litri). Exact ca raportul „Consumuri lunare".
    const { data: utRaw } = await supabase.from('utilaje').select('id,nume').eq('ferma_id', fermaId).eq('activ', true);
    const utilaje = (utRaw as { id: string; nume: string }[]) ?? [];

    let litri = 0;
    let ore = 0;
    let areLitriNull = false;
    let neconfirmatLitri = 0;
    const esuate = new Set<string>();

    const aduna = (ru: RU) => {
      for (const pl of ru.parcele ?? []) {
        if (pl.parcela_id !== parcelaId) continue;
        if (pl.confirmat) {
          ore += Number(pl.ore_total ?? 0);
          if (pl.litri_total === null) areLitriNull = true;
          else litri += Number(pl.litri_total);
        } else if (pl.litri_total !== null) {
          neconfirmatLitri += Number(pl.litri_total);
        }
      }
    };

    // Fiecare lună (interval scurt) × fiecare utilaj (apel ușor), 4 în paralel.
    for (const seg of intervaleLunare(deLa, panaLa)) {
      let idx = 0;
      const lucrator = async () => {
        while (idx < utilaje.length) {
          const u = utilaje[idx++];
          let ok = false;
          for (let inc = 0; inc < 2 && !ok; inc++) {
            try {
              const params = new URLSearchParams({
                ferma_id: fermaId,
                utilaj_id: u.id,
                de_la: seg.de_la,
                pana_la: seg.pana_la,
                fara_zilnic: '1',
              });
              const res = await fetch(`${supabaseUrl}/functions/v1/get-combustibil-parcele?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
              });
              const json = (await res.json().catch(() => null)) as { rezultate?: RU[] } | null;
              if (res.ok && json) {
                for (const ru of json.rezultate ?? []) aduna(ru);
                ok = true;
              }
            } catch {
              /* reîncercăm o dată */
            }
          }
          if (!ok) esuate.add(u.nume);
        }
      };
      await Promise.all([lucrator(), lucrator(), lucrator(), lucrator()]);
    }

    const pretUnitar = await pretMediuMotorina();
    const cost = pretUnitar === null ? null : litri * pretUnitar;
    const linii: Linie[] = [
      { nume: 'Motorină (sesiuni confirmate)', um: 'L', cantitate: Math.round(litri * 10) / 10, cost, aproximativ: false },
    ];
    const bucatiInfo: string[] = [];
    if (neconfirmatLitri > 0)
      bucatiInfo.push(`Plus ~${nf0.format(Math.round(neconfirmatLitri))} L din sesiuni GPS încă neconfirmate (reper, neincluse în total).`);
    if (areLitriNull)
      bucatiInfo.push('Cel puțin un utilaj nu are citiri de senzor pentru sesiunile din interval — litrii lui nu intră în total.');
    if (esuate.size > 0)
      bucatiInfo.push(`Nu s-a putut calcula pentru: ${Array.from(esuate).join(', ')} — reîncearcă peste câteva minute.`);
    return {
      tip: 'motorina',
      linii,
      totalCost: cost,
      costAproximativ: false,
      ore: Math.round(ore * 10) / 10,
      pretUnitar,
      neconfirmatInfo: bucatiInfo.length > 0 ? bucatiInfo.join(' ') : null,
    };
  }

  // Preț mediu ponderat al motorinei cumpărate de fermă până la sfârșitul intervalului.
  async function pretMediuMotorina(): Promise<number | null> {
    const { data } = await supabase
      .from('rezervor_alimentari')
      .select('cantitate_litri,pret_litru')
      .eq('ferma_id', fermaId)
      .not('pret_litru', 'is', null)
      .lte('data_ora', `${panaLa}T23:59:59`);
    const randuri = (data as { cantitate_litri: number | null; pret_litru: number | null }[]) ?? [];
    let litri = 0;
    let valoare = 0;
    for (const r of randuri) {
      const c = Number(r.cantitate_litri ?? 0);
      const p = Number(r.pret_litru ?? 0);
      if (c > 0 && p > 0) {
        litri += c;
        valoare += c * p;
      }
    }
    return litri > 0 ? valoare / litri : null;
  }

  const totalCantitatePeUm = useMemo(() => {
    if (!rezultat) return [];
    const m = new Map<string, number>();
    for (const l of rezultat.linii) m.set(l.um, (m.get(l.um) ?? 0) + l.cantitate);
    return Array.from(m.entries());
  }, [rezultat]);

  return (
    <>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end', marginTop: '0.5rem' }}>
        <label style={{ fontSize: '0.9rem' }}>
          Ferma
          <select
            value={fermaId}
            onChange={(e) => {
              setFermaId(e.target.value);
              setParcelaId('');
            }}
            style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem', minWidth: '180px' }}
          >
            <option value="">— alege ferma —</option>
            {ferme.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nume}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: '0.9rem' }}>
          Parcela
          <select
            value={parcelaId}
            onChange={(e) => setParcelaId(e.target.value)}
            disabled={!fermaId}
            style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem', minWidth: '140px' }}
          >
            <option value="">— alege parcela —</option>
            {parceleFerma.map((p) => (
              <option key={p.id} value={p.id}>
                Parcela {p.nume}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: '0.9rem' }}>
          De la
          <input type="date" value={deLa} onChange={(e) => setDeLa(e.target.value)} style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem' }} />
        </label>
        <label style={{ fontSize: '0.9rem' }}>
          Până la
          <input type="date" value={panaLa} onChange={(e) => setPanaLa(e.target.value)} style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem' }} />
        </label>
        <label style={{ fontSize: '0.9rem' }}>
          Consum
          <select value={tip} onChange={(e) => setTip(e.target.value as TipConsum)} style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem' }}>
            <option value="motorina">Motorină</option>
            <option value="solid">Substanțe solide (kg)</option>
            <option value="lichid">Substanțe lichide (l)</option>
            <option value="buc">Substanțe la bucată (buc)</option>
            <option value="seminte">Semințe</option>
          </select>
        </label>
        <button
          onClick={() => void genereaza()}
          disabled={loading || !parcelaId}
          style={{ padding: '0.55rem 1.1rem', fontWeight: 600, borderRadius: '6px', border: '1px solid #ccc', background: '#eaf7ea' }}
        >
          {loading ? 'Se calculează...' : 'Generează'}
        </button>
      </div>

      {error && <p style={{ color: '#b00020' }}>{error}</p>}

      {rezultat && (
        <div style={{ margin: '0.5rem 0' }}>
          <button
            onClick={() => window.print()}
            style={{ padding: '0.5rem 1rem', fontWeight: 600, borderRadius: '6px', border: '1px solid #ccc', background: '#f5f5f5' }}
          >
            Tipărește (A4)
          </button>
        </div>
      )}

      {rezultat && contextRaport && (
        <section className="raport-lst">
          <h2>CONSUM {ETICHETE[rezultat.tip].toUpperCase()}</h2>
          <div className="lst-antet">
            <span>
              <strong>{contextRaport.ferma}</strong> · Parcela {contextRaport.parcela}
            </span>
            <span>
              {dataScurta(contextRaport.deLa)} – {dataScurta(contextRaport.panaLa)}
            </span>
          </div>

          {rezultat.linii.length === 0 ? (
            <p className="mic">Niciun consum de acest tip pe parcela și intervalul alese.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Produs</th>
                  <th className="dr">Cantitate</th>
                  <th className="dr">Cost</th>
                </tr>
              </thead>
              <tbody>
                {rezultat.linii.map((l, i) => (
                  <tr key={i}>
                    <td>{l.nume}</td>
                    <td className="dr">
                      {nf3.format(l.cantitate)} {l.um}
                    </td>
                    <td className="dr">
                      {l.aproximativ && l.cost !== null ? '~' : ''}
                      {lei(l.cost)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="total">
                  <td>
                    TOTAL
                    {totalCantitatePeUm.length > 0 && (
                      <> ({totalCantitatePeUm.map(([um, c]) => `${nf3.format(c)} ${um}`).join(' + ')})</>
                    )}
                  </td>
                  <td className="dr" />
                  <td className="dr">
                    {rezultat.costAproximativ && rezultat.totalCost !== null ? '~' : ''}
                    {lei(rezultat.totalCost)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          <div className="mic">
            {rezultat.tip === 'motorina' && (
              <>
                Ore lucrate pe parcelă (confirmate): <strong>{rezultat.ore ?? 0} h</strong>.{' '}
                {rezultat.pretUnitar !== null
                  ? `Preț motorină folosit: ${nf2.format(rezultat.pretUnitar)} lei/L (media ponderată a achizițiilor fermei).`
                  : 'Fără preț de achiziție pentru fermă — costul nu poate fi calculat, apare doar cantitatea.'}
                {rezultat.neconfirmatInfo ? ` ${rezultat.neconfirmatInfo}` : ''}
              </>
            )}
            {rezultat.tip !== 'motorina' && rezultat.costAproximativ && (
              <>Liniile marcate cu „~" au cel puțin un consum fără preț fixat la momentul aplicării — s-a folosit prețul curent al articolului (sau lipsește).</>
            )}
          </div>
        </section>
      )}
    </>
  );
}
