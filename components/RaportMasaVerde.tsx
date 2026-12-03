'use client';

// 2026-10-30 (Radu): raport „Inventar masă verde” — pe fiecare parcelă, desenul
// conturului inițial (gri) cu conturul măsurat al gazonului rămas (verde)
// suprapus exact pe conturul din SW Maps, și lângă el legenda: suprafața totală
// și masa verde (mp). Pagină de sinteză + câte o secțiune per parcelă, A4 portret.
// Același mecanism de tipărire ca la raportul de stoc substanțe.

import {
  formatDataLunga,
  formatDataScurta,
  formatHa,
  formatMp,
  grupeazaPeParcela,
  lungimeScara,
  pregatesteDesen,
  type ComparatieParcela,
  type GrupParcela,
  type RandInventar,
} from '../lib/inventarMasaVerde';

// 2026-11-13 (Radu): „să-mi treci și cantitatea de rulouri în mp recoltată de la
// data ultimului inventar din fiecare parcelă (dacă există) [...] să știu dacă
// există furt" — coloane noi în tabelul de sinteză (doar dacă măcar o parcelă
// are un inventar anterior): inventar anterior, recoltat înregistrat de atunci,
// diferență nejustificată = anterior − actual − recoltat.
// 2026-11-22 (Radu): zonele calamitate se măsoară separat (poligoane în interiorul
// conturului verde) și se scad din masa verde. Calamitat nou = zonele de acum minus
// cele de la inventarul anterior (o zonă deja existentă nu justifică a doua oară).
// Diferență nejustificată = anterior − actual − recoltat − calamitat nou.
function calamitatNou(g: GrupParcela, c: ComparatieParcela): number {
  return Math.max(0, g.calamitateMp - c.calamitateAnteriorMp);
}

function diferentaNejustificata(g: GrupParcela, c: ComparatieParcela): number {
  return c.masaVerdeAnteriorMp - g.masaVerdeMp - c.recoltatMp - calamitatNou(g, c);
}

// Semnalăm doar diferențele peste toleranța de măsurare (2% din inventarul anterior, minimum 20 mp).
function eSemnificativa(dif: number, c: ComparatieParcela): boolean {
  return dif > Math.max(20, c.masaVerdeAnteriorMp * 0.02);
}

const VERDE = '#2e9e4f';
const VERDE_MARGINE = '#1b6e32';
const GRI = '#d9d9d9';
const GRI_MARGINE = '#555';
const PORTOCALIU = '#f0a04b';
const PORTOCALIU_MARGINE = '#a35a00';

function DesenParcela({ grup }: { grup: GrupParcela }) {
  const toate = [
    ...(grup.poligonParcela ? [grup.poligonParcela] : []),
    ...grup.poligoaneMasaVerde,
    ...grup.poligoaneCalamitate,
  ];
  const desen = pregatesteDesen(toate);
  if (!desen) return <div className="mv-fara-desen">Contur indisponibil</div>;

  const scara = lungimeScara(desen.latimeM);
  const u = desen.unit;
  const xScara = desen.x0;
  const yScara = desen.yJos + u * 0.5;
  const fontSize = u * 3.2;
  const idHasura = `hc-${grup.cheie.replace(/[^a-zA-Z0-9]/g, '')}`;
  const tileHasura = u * 1.6;

  return (
    <svg viewBox={desen.viewBox} className="mv-svg" role="img" aria-label={`Parcela ${grup.nume}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id={idHasura} patternUnits="userSpaceOnUse" width={tileHasura} height={tileHasura} patternTransform="rotate(45)">
          <rect width={tileHasura} height={tileHasura} fill={PORTOCALIU} fillOpacity={0.28} />
          <line x1={0} y1={0} x2={0} y2={tileHasura} stroke={PORTOCALIU_MARGINE} strokeWidth={tileHasura * 0.26} />
        </pattern>
      </defs>
      {grup.poligonParcela && (
        <path d={desen.cale(grup.poligonParcela)} fill={GRI} stroke={GRI_MARGINE} strokeWidth={1.4} vectorEffect="non-scaling-stroke" fillRule="evenodd" />
      )}
      {grup.poligoaneMasaVerde.map((p, i) => (
        <path key={i} d={desen.cale(p)} fill={VERDE} stroke={VERDE_MARGINE} strokeWidth={1.2} vectorEffect="non-scaling-stroke" fillRule="evenodd" />
      ))}
      {grup.poligoaneCalamitate.map((p, i) => (
        <path key={`c${i}`} d={desen.cale(p)} fill={`url(#${idHasura})`} stroke={PORTOCALIU_MARGINE} strokeWidth={1.6} vectorEffect="non-scaling-stroke" fillRule="evenodd" />
      ))}
      {/* bară de scară */}
      <g>
        <line x1={xScara} y1={yScara} x2={xScara + scara} y2={yScara} stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <line x1={xScara} y1={yScara - u} x2={xScara} y2={yScara + u} stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <line x1={xScara + scara} y1={yScara - u} x2={xScara + scara} y2={yScara + u} stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <text x={xScara + scara + u} y={yScara + fontSize * 0.35} fontSize={fontSize} fill="#000">
          {scara} m
        </text>
      </g>
      {/* nord */}
      <g>
        <text x={desen.latimeM - u * 4} y={u * 6} fontSize={fontSize * 1.3} fontWeight="bold" textAnchor="middle" fill="#000">
          N
        </text>
        <line x1={desen.latimeM - u * 4} y1={u * 9} x2={desen.latimeM - u * 4} y2={u * 6.8} stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

export default function RaportMasaVerde({
  fermaNume,
  dataInventar,
  randuri,
  nota,
  comparatie,
}: {
  fermaNume: string;
  dataInventar: string;
  randuri: RandInventar[];
  nota?: string | null;
  // cheie = GrupParcela.cheie (id-ul parcelei); lipsește pentru parcelele fără inventar anterior
  comparatie?: Record<string, ComparatieParcela>;
}) {
  const grupuri = grupeazaPeParcela(randuri);
  const totalMasaVerde = grupuri.reduce((s, g) => s + g.masaVerdeMp, 0);
  const totalSuprafata = grupuri.reduce((s, g) => s + (g.totalMp ?? 0), 0);
  const dataText = formatDataLunga(dataInventar);
  const cuComparatie = grupuri.filter((g) => comparatie?.[g.cheie]);
  const areComparatie = cuComparatie.length > 0;
  const totalAnterior = cuComparatie.reduce((s, g) => s + comparatie![g.cheie].masaVerdeAnteriorMp, 0);
  const totalRecoltat = cuComparatie.reduce((s, g) => s + comparatie![g.cheie].recoltatMp, 0);
  const totalDiferenta = cuComparatie.reduce((s, g) => s + diferentaNejustificata(g, comparatie![g.cheie]), 0);
  const totalCalamitatNou = cuComparatie.reduce((s, g) => s + calamitatNou(g, comparatie![g.cheie]), 0);
  const totalCalamitat = grupuri.reduce((s, g) => s + g.calamitateMp, 0);
  const areCalamitate = totalCalamitat > 0 || cuComparatie.some((g) => comparatie![g.cheie].calamitateAnteriorMp > 0);

  return (
    <section className="raport-mv">
      <div className="mv-pagina">
        <h2>INVENTAR MASĂ VERDĂ</h2>
        <div className="mv-antet">
          <div>
            <strong>Fermă:</strong> {fermaNume}
          </div>
          <div>
            <strong>Inventar la data de:</strong> {dataText}
          </div>
          <div className="mv-mic" style={{ gridColumn: '1 / -1' }}>
            SC Rulouri de Gazon SRL · {grupuri.length} {grupuri.length === 1 ? 'parcelă măsurată' : 'parcele măsurate'} · suprafețele
            „masă verde” sunt calculate din conturul măsurat în teren (SW Maps).{nota ? ` ${nota}` : ''}
          </div>
        </div>
        <table className={areComparatie ? 'mv-tabel mv-tabel-lat' : 'mv-tabel'}>
          <thead>
            <tr>
              <th>Parcela</th>
              <th className="mv-dr">Suprafață totală (mp)</th>
              <th className="mv-dr">Masă verde (mp)</th>
              <th className="mv-dr">Masă verde (ha)</th>
              <th className="mv-dr">% din parcelă</th>
              {areCalamitate && <th className="mv-dr">Zone calamitate (mp)</th>}
              {areComparatie && (
                <>
                  <th className="mv-dr">Inventar anterior (mp)</th>
                  <th className="mv-dr">Recoltat înregistrat de atunci (mp)</th>
                  {areCalamitate && <th className="mv-dr">Calamitat nou (mp)</th>}
                  <th className="mv-dr">Diferență nejustificată (mp)</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {grupuri.map((g) => (
              <tr key={g.cheie}>
                <td>{g.nume}</td>
                <td className="mv-dr">{g.totalMp !== null ? formatMp(g.totalMp) : '—'}</td>
                <td className="mv-dr">{formatMp(g.masaVerdeMp)}</td>
                <td className="mv-dr">{formatHa(g.masaVerdeMp)}</td>
                <td className="mv-dr">{g.totalMp ? `${Math.round((g.masaVerdeMp / g.totalMp) * 100)}%` : '—'}</td>
                {areCalamitate && <td className="mv-dr">{g.calamitateMp > 0 ? formatMp(g.calamitateMp) : '—'}</td>}
                {areComparatie &&
                  (() => {
                    const c = comparatie?.[g.cheie];
                    if (!c) {
                      return (
                        <>
                          <td className="mv-dr">—</td>
                          <td className="mv-dr">—</td>
                          {areCalamitate && <td className="mv-dr">—</td>}
                          <td className="mv-dr">—</td>
                        </>
                      );
                    }
                    const dif = diferentaNejustificata(g, c);
                    return (
                      <>
                        <td className="mv-dr">
                          {formatMp(c.masaVerdeAnteriorMp)}
                          <div className="mv-sub">{formatDataScurta(c.dataAnterior)}</div>
                        </td>
                        <td className="mv-dr">{formatMp(c.recoltatMp)}</td>
                        {areCalamitate && <td className="mv-dr">{formatMp(calamitatNou(g, c))}</td>}
                        <td className={eSemnificativa(dif, c) ? 'mv-dr mv-avert' : 'mv-dr'}>{formatMp(dif)}</td>
                      </>
                    );
                  })()}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>
                <strong>TOTAL</strong>
              </td>
              <td className="mv-dr">
                <strong>{formatMp(totalSuprafata)}</strong>
              </td>
              <td className="mv-dr">
                <strong>{formatMp(totalMasaVerde)}</strong>
              </td>
              <td className="mv-dr">
                <strong>{formatHa(totalMasaVerde)}</strong>
              </td>
              <td className="mv-dr">
                <strong>{totalSuprafata > 0 ? `${Math.round((totalMasaVerde / totalSuprafata) * 100)}%` : '—'}</strong>
              </td>
              {areCalamitate && (
                <td className="mv-dr">
                  <strong>{formatMp(totalCalamitat)}</strong>
                </td>
              )}
              {areComparatie && (
                <>
                  <td className="mv-dr">
                    <strong>{formatMp(totalAnterior)}</strong>
                  </td>
                  <td className="mv-dr">
                    <strong>{formatMp(totalRecoltat)}</strong>
                  </td>
                  {areCalamitate && (
                    <td className="mv-dr">
                      <strong>{formatMp(totalCalamitatNou)}</strong>
                    </td>
                  )}
                  <td className="mv-dr">
                    <strong>{formatMp(totalDiferenta)}</strong>
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
        {areComparatie && (
          <p className="mv-mic" style={{ margin: '6px 0 0' }}>
            Inventar anterior = ultimul inventar al parcelei dinaintea acestei date. Recoltat înregistrat = suprafața (mp) de
            rulouri confirmată ca recoltată în „Activități parcele”, după data inventarului anterior și până la data acestui
            inventar inclusiv.
            {areCalamitate &&
              ' Zone calamitate = poligoanele măsurate separat în interiorul conturului verde (se scad din masa verde); calamitat nou = zonele de acum minus cele de la inventarul anterior. La primul inventar cu zone măsurate separat, „calamitat nou” poate include și zone mai vechi, ocolite atunci în contur.'}{' '}
            Diferență nejustificată = inventar anterior − masă verde actuală − recoltat înregistrat{areCalamitate ? ' − calamitat nou' : ''}: valoarea
            pozitivă e gazon dispărut fără recoltare înregistrată (calamitate — inundație, uscare etc. — sau lipsă); cu roșu,
            diferențele peste toleranța de măsurare (2%, minimum 20 mp). „—” = parcela nu are un inventar anterior.
          </p>
        )}
      </div>

      {grupuri.map((g) => (
        <div key={g.cheie} className="mv-bloc">
          <div className="mv-bloc-titlu">
            <span>
              {fermaNume} — Parcela {g.nume}
            </span>
            <span>Inventar la {dataText}</span>
          </div>
          <div className="mv-bloc-corp">
            <div className="mv-desen">
              <DesenParcela grup={g} />
            </div>
            <div className="mv-legenda">
              <div className="mv-leg-rand">
                <span className="mv-leg-patrat" style={{ background: GRI, borderColor: GRI_MARGINE }} />
                <div>
                  <div className="mv-leg-eticheta">Suprafață totală</div>
                  <div className="mv-leg-valoare">{g.totalMp !== null ? `${formatMp(g.totalMp)} mp` : 'necunoscută'}</div>
                  {g.totalMp !== null && <div className="mv-leg-mic">{formatHa(g.totalMp)} ha</div>}
                </div>
              </div>
              <div className="mv-leg-rand">
                <span className="mv-leg-patrat" style={{ background: VERDE, borderColor: VERDE_MARGINE }} />
                <div>
                  <div className="mv-leg-eticheta">Masă verde</div>
                  <div className="mv-leg-valoare">{formatMp(g.masaVerdeMp)} mp</div>
                  <div className="mv-leg-mic">
                    {formatHa(g.masaVerdeMp)} ha
                    {g.totalMp ? ` · ${Math.round((g.masaVerdeMp / g.totalMp) * 100)}% din parcelă` : ''}
                  </div>
                </div>
              </div>
              {g.calamitateMp > 0 && (
                <div className="mv-leg-rand">
                  <span
                    className="mv-leg-patrat"
                    style={{
                      background: `repeating-linear-gradient(45deg, ${PORTOCALIU_MARGINE} 0, ${PORTOCALIU_MARGINE} 2px, ${PORTOCALIU}66 2px, ${PORTOCALIU}66 5px)`,
                      borderColor: PORTOCALIU_MARGINE,
                    }}
                  />
                  <div>
                    <div className="mv-leg-eticheta">Zone calamitate (scăzute)</div>
                    <div className="mv-leg-valoare">{formatMp(g.calamitateMp)} mp</div>
                    <div className="mv-leg-mic">
                      {g.cauze.map((c) => `${c.cauza}: ${formatMp(c.mp)} mp`).join(' · ')}
                    </div>
                    <div className="mv-leg-mic">Contur verde măsurat: {formatMp(g.conturVerdeMp)} mp</div>
                  </div>
                </div>
              )}
              {comparatie?.[g.cheie] && (
                <div className="mv-leg-mic">
                  De la inventarul din {formatDataScurta(comparatie[g.cheie].dataAnterior)} (
                  {formatMp(comparatie[g.cheie].masaVerdeAnteriorMp)} mp): recoltat înregistrat{' '}
                  <strong>{formatMp(comparatie[g.cheie].recoltatMp)} mp</strong>
                  {areCalamitate && (
                    <>
                      , calamitat nou <strong>{formatMp(calamitatNou(g, comparatie[g.cheie]))} mp</strong>
                    </>
                  )}
                  , diferență nejustificată{' '}
                  <strong className={eSemnificativa(diferentaNejustificata(g, comparatie[g.cheie]), comparatie[g.cheie]) ? 'mv-avert' : undefined}>
                    {formatMp(diferentaNejustificata(g, comparatie[g.cheie]))} mp
                  </strong>
                  .
                </div>
              )}
              {g.poligonParcela === null && (
                <div className="mv-leg-mic">Parcela nu avea contur desenat la data inventarului — se vede doar masa verde.</div>
              )}
              {g.poligoaneMasaVerde.length > 1 && (
                <div className="mv-leg-mic">Masa verde e formată din {g.poligoaneMasaVerde.length} contururi măsurate.</div>
              )}
              {g.totalMp !== null && g.masaVerdeMp > g.totalMp * 1.02 && (
                <div className="mv-leg-mic mv-avert">Atenție: masa verde măsurată depășește suprafața totală a parcelei.</div>
              )}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

// Stiluri: pe ecran raportul se vede ca o previzualizare; la tipărire (@media print)
// se ascunde tot restul paginii (clasa .inventar-ecran e pe containerul ecranului).
export const STIL_RAPORT_MASA_VERDE = `
  .raport-mv { color: #000; background: #fff; border: 1px solid #ddd; border-radius: 8px; padding: 1rem; margin-top: 1rem; }
  .raport-mv h2 { margin: 0; font-size: 16pt; text-align: center; }
  .raport-mv .mv-antet { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; margin: 8px 0 10px; font-size: 10pt; }
  .raport-mv .mv-mic { font-size: 8.5pt; color: #333; }
  .raport-mv .mv-tabel { width: 100%; border-collapse: collapse; }
  .raport-mv .mv-tabel th, .raport-mv .mv-tabel td { border: 1px solid #000; padding: 3px 6px; font-size: 10pt; text-align: left; }
  .raport-mv .mv-tabel th { background: #eee; }
  .raport-mv .mv-dr { text-align: right !important; }
  .raport-mv .mv-tabel-lat th, .raport-mv .mv-tabel-lat td { font-size: 8.5pt; padding: 3px 4px; }
  .raport-mv .mv-sub { font-size: 7.5pt; color: #444; font-weight: normal; }
  .raport-mv .mv-bloc { border: 1px solid #000; margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
  .raport-mv .mv-bloc-titlu { display: flex; justify-content: space-between; gap: 8px; background: #eee; padding: 4px 8px; font-weight: bold; font-size: 11pt; border-bottom: 1px solid #000; }
  .raport-mv .mv-bloc-corp { display: flex; gap: 12px; padding: 8px; align-items: stretch; }
  .raport-mv .mv-desen { flex: 1 1 64%; min-width: 0; display: flex; align-items: center; justify-content: center; }
  .raport-mv .mv-svg { width: 100%; height: auto; max-height: 112mm; display: block; }
  .raport-mv .mv-fara-desen { color: #777; font-size: 10pt; padding: 2rem; }
  .raport-mv .mv-legenda { flex: 0 0 34%; display: flex; flex-direction: column; justify-content: center; gap: 14px; font-size: 10pt; }
  .raport-mv .mv-leg-rand { display: flex; gap: 8px; align-items: flex-start; }
  .raport-mv .mv-leg-patrat { flex: 0 0 auto; width: 16px; height: 16px; border: 1.5px solid #000; margin-top: 3px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .raport-mv .mv-leg-eticheta { font-size: 9.5pt; color: #333; }
  .raport-mv .mv-leg-valoare { font-size: 14pt; font-weight: bold; }
  .raport-mv .mv-leg-mic { font-size: 8.5pt; color: #444; }
  .raport-mv .mv-avert { color: #c00000; font-weight: bold; }
  .raport-mv svg path, .raport-mv svg line, .raport-mv svg text, .raport-mv svg rect { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    body { background: #fff !important; }
    header { display: none !important; }
    body div:has(> header) { display: block !important; min-height: 0 !important; }
    main { display: block !important; min-height: 0 !important; padding: 0 !important; }
    .inventar-ecran > *:not(.raport-mv) { display: none !important; }
    .raport-mv { border: none; padding: 0 2px 0 0; margin: 0; border-radius: 0; box-sizing: border-box; width: 100%; }
    .raport-mv .mv-bloc { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .raport-mv .mv-tabel th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .raport-mv .mv-svg { max-height: 108mm; }
  }
`;
