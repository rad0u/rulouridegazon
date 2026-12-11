'use client';

// 2026-12-10 (Radu): raport în secțiunea Rapoarte — pentru o parcelă și o LUNĂ
// selectată, TOATE consumurile din acea lună: motorină, substanțe (solide kg /
// lichide l / la bucată), semințe — defalcate pe produs, cu cost și total.
// (10.12 v2: trecut de la interval arbitrar la o singură lună, cu toate tipurile.)
//
// Surse:
//  - motorină: funcția edge `get-combustibil-parcele`, apelată PER UTILAJ (4 în
//    paralel, cu reîncercare — toată ferma odată depășește limita de CPU), litri
//    din sesiunile GPS CONFIRMATE × preț mediu ponderat `rezervor_alimentari`.
//    Identic cu raportul „Consumuri lunare".
//  - substanțe/semințe: `operatiuni_substante` / `operatiuni_materii_prime`
//    legate de `operatiuni` (parcela_id, data). Substanțele se împart după
//    unitate: kg = solide, l = lichide, buc = la bucată.
// Cost/linie: `pret_unitar_consum`; dacă lipsește → prețul curent al articolului,
// marcat „~".

import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseUrl } from '../lib/supabaseClient';

type Ferma = { id: string; nume: string };
type ParcelaScurt = { id: string; ferma_id: string; nume: string };

type Linie = { nume: string; um: string; cantitate: number; cost: number | null; aproximativ: boolean };
type Categorie = {
  cheie: string;
  titlu: string;
  linii: Linie[];
  subtotalCost: number | null;
  aproximativ: boolean;
  cantitatiPeUm: [string, number][];
  nota: string | null;
};
type Rezultat = {
  categorii: Categorie[];
  totalCost: number | null;
  totalAproximativ: boolean;
  oreMotorinaConf: number;
  oreMotorinaNeconf: number;
};

const nf2 = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 3 });

function lunaCurenta(): string {
  const a = new Date();
  return `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}`;
}
function textLuna(luna: string): string {
  const [Y, M] = luna.split('-').map(Number);
  return new Date(Y, M - 1, 1).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' });
}
function intervalLuna(luna: string): { deLa: string; panaLa: string } {
  const [Y, M] = luna.split('-').map(Number);
  const ultima = new Date(Y, M, 0).getDate();
  return { deLa: `${luna}-01`, panaLa: `${luna}-${String(ultima).padStart(2, '0')}` };
}
const lei = (n: number | null) => (n === null ? '—' : `${nf2.format(n)} lei`);

type RandConsum = {
  cantitate: number | null;
  pret_unitar_consum: number | null;
  articol: { nume: string; unitate_masura: string | null; pret_unitar: number | null } | null;
  operatiuni: { parcela_id: string; data: string } | null;
};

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
    const aprox = r.pret_unitar_consum === null;
    const cost = pret === null ? null : cant * Number(pret);
    const cheie = `${art.nume}::${um}`;
    const ex = map.get(cheie);
    if (ex) {
      ex.cantitate += cant;
      ex.cost = cost === null ? ex.cost : (ex.cost ?? 0) + cost;
      ex.aproximativ = ex.aproximativ || aprox || cost === null;
    } else {
      map.set(cheie, { nume: art.nume, um, cantitate: cant, cost, aproximativ: aprox || cost === null });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.nume.localeCompare(b.nume, 'ro'));
}

function faCategorie(cheie: string, titlu: string, linii: Linie[], nota: string | null = null): Categorie {
  const subtotalCost = linii.reduce<number | null>((s, l) => (l.cost === null ? s : (s ?? 0) + l.cost), null);
  const umMap = new Map<string, number>();
  for (const l of linii) umMap.set(l.um, (umMap.get(l.um) ?? 0) + l.cantitate);
  return {
    cheie,
    titlu,
    linii,
    subtotalCost,
    aproximativ: linii.some((l) => l.aproximativ),
    cantitatiPeUm: Array.from(umMap.entries()),
    nota,
  };
}

export default function RaportConsumParcela() {
  const [ferme, setFerme] = useState<Ferma[]>([]);
  const [parcele, setParcele] = useState<ParcelaScurt[]>([]);
  const [fermaId, setFermaId] = useState('');
  const [parcelaId, setParcelaId] = useState('');
  const [luna, setLuna] = useState(lunaCurenta());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rezultat, setRezultat] = useState<Rezultat | null>(null);
  const [context, setContext] = useState<{ ferma: string; parcela: string; luna: string } | null>(null);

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
    setLoading(true);
    setError(null);
    setRezultat(null);
    try {
      const { deLa, panaLa } = intervalLuna(luna);

      const [substante, seminteRanduri, motorina] = await Promise.all([
        fetchArticole('operatiuni_substante', 'substante', deLa, panaLa),
        fetchArticole('operatiuni_materii_prime', 'materii_prime', deLa, panaLa),
        consumMotorina(deLa, panaLa),
      ]);

      const categorii: Categorie[] = [
        faCategorie('motorina', 'Motorină', motorina.linii, motorina.nota),
        faCategorie('solid', 'Substanțe solide (kg)', grupeaza(substante, (u) => u === 'kg')),
        faCategorie('lichid', 'Substanțe lichide (l)', grupeaza(substante, (u) => u === 'l')),
        faCategorie('buc', 'Substanțe la bucată (buc)', grupeaza(substante, (u) => u === 'buc')),
        faCategorie('seminte', 'Semințe', grupeaza(seminteRanduri)),
      ];

      const totalCost = categorii.reduce<number | null>(
        (s, c) => (c.subtotalCost === null ? s : (s ?? 0) + c.subtotalCost),
        null,
      );
      const totalAproximativ = categorii.some((c) => c.aproximativ);

      setRezultat({ categorii, totalCost, totalAproximativ, oreMotorinaConf: motorina.oreConf, oreMotorinaNeconf: motorina.oreNeconf });
      setContext({
        ferma: ferme.find((f) => f.id === fermaId)?.nume ?? '',
        parcela: parcele.find((p) => p.id === parcelaId)?.nume ?? '',
        luna,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Eroare la generarea raportului.');
    } finally {
      setLoading(false);
    }
  }

  async function fetchArticole(
    tabel: 'operatiuni_substante' | 'operatiuni_materii_prime',
    articolTabel: 'substante' | 'materii_prime',
    deLa: string,
    panaLa: string,
  ): Promise<RandConsum[]> {
    const { data, error: err } = await supabase
      .from(tabel)
      .select(
        `cantitate,pret_unitar_consum,articol:${articolTabel}(nume,unitate_masura,pret_unitar),operatiuni!inner(parcela_id,data)`,
      )
      .eq('operatiuni.parcela_id', parcelaId)
      .gte('operatiuni.data', deLa)
      .lte('operatiuni.data', panaLa);
    if (err) throw new Error(err.message);
    return (data as unknown as RandConsum[]) ?? [];
  }

  // Motorină: litri alocați pe parcelă (sesiuni confirmate) × preț mediu ponderat.
  // Apel PER UTILAJ (4 în paralel, reîncercare) — toată ferma odată depășește
  // limita de CPU a funcției și dă rezultate parțiale.
  async function consumMotorina(
    deLa: string,
    panaLa: string,
  ): Promise<{ linii: Linie[]; oreConf: number; oreNeconf: number; nota: string | null }> {
    type PL = { parcela_id: string; ore_total: number; litri_total: number | null; confirmat: boolean };
    type RU = { utilaj_id?: string; nume: string; eroare?: string; parcele: PL[] };

    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    const { data: utRaw } = await supabase.from('utilaje').select('id,nume').eq('ferma_id', fermaId).eq('activ', true);
    const utilaje = (utRaw as { id: string; nume: string }[]) ?? [];

    let litri = 0;
    let oreConf = 0;
    let litriNeconf = 0;
    let oreNeconf = 0;
    let areLitriNull = false;
    const esuate = new Set<string>();

    const aduna = (ru: RU) => {
      for (const pl of ru.parcele ?? []) {
        if (pl.parcela_id !== parcelaId) continue;
        if (pl.confirmat) {
          oreConf += Number(pl.ore_total ?? 0);
          if (pl.litri_total === null) areLitriNull = true;
          else litri += Number(pl.litri_total);
        } else {
          oreNeconf += Number(pl.ore_total ?? 0);
          if (pl.litri_total !== null) litriNeconf += Number(pl.litri_total);
        }
      }
    };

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
              de_la: deLa,
              pana_la: panaLa,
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

    const pret = await pretMediuMotorina(panaLa);
    const costConf = pret === null ? null : litri * pret;
    const costNeconf = pret === null ? null : litriNeconf * pret;
    const linii: Linie[] = [
      { nume: 'Motorină — sesiuni confirmate', um: 'L', cantitate: Math.round(litri * 10) / 10, cost: costConf, aproximativ: false },
    ];
    if (litriNeconf > 0 || oreNeconf > 0) {
      linii.push({
        nume: 'Motorină — sesiuni GPS neconfirmate (reper)',
        um: 'L',
        cantitate: Math.round(litriNeconf * 10) / 10,
        cost: costNeconf,
        aproximativ: true,
      });
    }

    const note: string[] = [];
    if (pret !== null) note.push(`Preț: ${nf2.format(pret)} lei/L (media ponderată a achizițiilor fermei).`);
    else note.push('Fără preț de achiziție pentru fermă — apar doar litrii.');
    if (oreNeconf > 0 || litriNeconf > 0)
      note.push('Sesiunile GPS neconfirmate sunt un reper (se pot schimba până le confirmi în /activitati-parcele) — incluse în subtotal, marcate „~".');
    if (areLitriNull) note.push('Un utilaj nu are citiri de senzor pentru unele sesiuni — litrii lui nu intră în total.');
    if (esuate.size > 0) note.push(`Nu s-a putut calcula pentru: ${Array.from(esuate).join(', ')} — reîncearcă.`);

    return {
      linii,
      oreConf: Math.round(oreConf * 10) / 10,
      oreNeconf: Math.round(oreNeconf * 10) / 10,
      nota: note.join(' '),
    };
  }

  async function pretMediuMotorina(panaLa: string): Promise<number | null> {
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
          Luna
          <input type="month" value={luna} onChange={(e) => setLuna(e.target.value)} style={{ display: 'block', padding: '0.4rem', marginTop: '0.2rem' }} />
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

      {rezultat && context && (
        <section className="raport-lst">
          <h2>CONSUMURI — PARCELA {context.parcela.toUpperCase()}</h2>
          <div className="lst-antet">
            <span>
              <strong>{context.ferma}</strong> · Parcela {context.parcela}
            </span>
            <span>{textLuna(context.luna)}</span>
          </div>

          {rezultat.categorii.map((c) => (
            <div className="lst-bloc" key={c.cheie}>
              <div className="lst-bloc-titlu">{c.titlu}</div>
              {c.linii.length === 0 ? (
                <p className="mic" style={{ margin: '4px 2px' }}>
                  Niciun consum în luna aleasă.
                </p>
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
                    {c.linii.map((l, i) => (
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
                    <tr className="total">
                      <td>
                        Subtotal
                        {c.cantitatiPeUm.length > 0 && (
                          <> ({c.cantitatiPeUm.map(([um, q]) => `${nf3.format(q)} ${um}`).join(' + ')})</>
                        )}
                      </td>
                      <td className="dr" />
                      <td className="dr">
                        {c.aproximativ && c.subtotalCost !== null ? '~' : ''}
                        {lei(c.subtotalCost)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}
              {c.nota && (
                <p className="mic" style={{ margin: '4px 2px' }}>
                  {c.nota}
                </p>
              )}
            </div>
          ))}

          <div className="lst-bloc">
            <div className="lst-bloc-titlu">Total general (parcela {context.parcela})</div>
            <table>
              <tbody>
                <tr className="total">
                  <td>Cost total consumuri {textLuna(context.luna)}</td>
                  <td className="dr">
                    {rezultat.totalAproximativ && rezultat.totalCost !== null ? '~' : ''}
                    {lei(rezultat.totalCost)}
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mic">
              Ore utilaje pe parcelă: <strong>{rezultat.oreMotorinaConf} h</strong> confirmate
              {rezultat.oreMotorinaNeconf > 0 ? ` + ${rezultat.oreMotorinaNeconf} h neconfirmate (reper)` : ''}. Costurile cu „~"
              folosesc prețul curent al articolului sau includ sesiuni GPS neconfirmate.
            </p>
          </div>
        </section>
      )}
    </>
  );
}
