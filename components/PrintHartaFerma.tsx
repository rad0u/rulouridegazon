'use client';

// 2026-12-04 (Radu): print al hărții fermei — harta satelit (rasterizată ca
// imagine cu html2canvas în FarmMap) + tabel cu parcelele dedesubt (suprafață,
// cultură, an). Overlay randat în <body> prin portal, ca @media print să ascundă
// restul aplicației și să lase doar foaia de print.

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Parcela } from '../lib/parcelaTypes';

const fmtMp = (n: number) => Math.round(n).toLocaleString('ro-RO');
const fmtHa = (mp: number) => (mp / 10000).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function anDin(dataStart: string | null | undefined): string {
  if (!dataStart) return '—';
  const an = dataStart.slice(0, 4);
  return /^\d{4}$/.test(an) ? an : '—';
}

export default function PrintHartaFerma({
  fermaNume,
  imgUrl,
  parcele,
  cicluPeParcela,
  onClose,
}: {
  fermaNume: string;
  imgUrl: string;
  parcele: Parcela[];
  cicluPeParcela: Record<string, string | null>;
  onClose: () => void;
}) {
  // Esc închide previzualizarea.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const dataText = new Date().toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' });
  const totalSuprafata = parcele.reduce((s, p) => s + (p.suprafata_mp ?? 0), 0);

  const overlay = (
    <div className="print-harta-root">
      <style>{STIL_PRINT_HARTA}</style>
      <div className="ph-foaie">
        <div className="ph-bara">
          <strong>Previzualizare print — {fermaNume}</strong>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={() => window.print()} style={{ padding: '0.5rem 1rem', fontWeight: 600, cursor: 'pointer' }}>
              🖨️ Printează
            </button>
            <button onClick={onClose} style={{ padding: '0.5rem 1rem', cursor: 'pointer' }}>
              Închide
            </button>
          </div>
        </div>

        <div className="ph-continut">
          <h2 className="ph-titlu">Harta fermei {fermaNume}</h2>
          <div className="ph-subtitlu">Împărțirea pe parcele · {dataText}</div>

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgUrl} alt={`Harta fermei ${fermaNume}`} className="ph-img" />
          <div className="ph-sursa">Imagine satelit: Esri World Imagery — Maxar, Earthstar Geographics, GIS User Community.</div>

          <table className="ph-tabel">
            <thead>
              <tr>
                <th>Parcela</th>
                <th className="ph-dr">Suprafață</th>
                <th>Cultură</th>
                <th className="ph-dr">An</th>
              </tr>
            </thead>
            <tbody>
              {parcele.map((p) => (
                <tr key={p.id}>
                  <td>{p.nume}</td>
                  <td className="ph-dr">
                    {p.suprafata_mp != null ? (
                      <>
                        {fmtMp(p.suprafata_mp)} mp<span className="ph-mic"> · {fmtHa(p.suprafata_mp)} ha</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{p.tip_gazon?.trim() || '—'}</td>
                  <td className="ph-dr">{anDin(cicluPeParcela[p.id])}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>
                  <strong>Total ({parcele.length} parcele)</strong>
                </td>
                <td className="ph-dr">
                  <strong>
                    {fmtMp(totalSuprafata)} mp · {fmtHa(totalSuprafata)} ha
                  </strong>
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}

const STIL_PRINT_HARTA = `
  .print-harta-root { position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.55); overflow: auto; padding: 20px; }
  .print-harta-root .ph-foaie { max-width: 820px; margin: 0 auto; background: #fff; border-radius: 8px; padding: 16px; color: #000; }
  .print-harta-root .ph-bara { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 14px; flex-wrap: wrap; }
  .print-harta-root .ph-titlu { margin: 0; font-size: 16pt; text-align: center; }
  .print-harta-root .ph-subtitlu { text-align: center; font-size: 10pt; color: #444; margin: 2px 0 10px; }
  .print-harta-root .ph-img { display: block; width: 100%; height: auto; border: 1px solid #999; }
  .print-harta-root .ph-sursa { font-size: 7.5pt; color: #777; margin: 3px 0 12px; }
  .print-harta-root .ph-tabel { width: 100%; border-collapse: collapse; }
  .print-harta-root .ph-tabel th, .print-harta-root .ph-tabel td { border: 1px solid #000; padding: 4px 8px; font-size: 10.5pt; text-align: left; }
  .print-harta-root .ph-tabel th { background: #eee; }
  .print-harta-root .ph-tabel .ph-dr { text-align: right; }
  .print-harta-root .ph-tabel .ph-mic { color: #555; font-size: 8.5pt; }
  .print-harta-root .ph-img, .print-harta-root .ph-tabel th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    body { background: #fff !important; }
    body > *:not(.print-harta-root) { display: none !important; }
    .print-harta-root { position: static !important; inset: auto !important; background: #fff !important; padding: 0 !important; overflow: visible !important; }
    .print-harta-root .ph-foaie { max-width: none !important; margin: 0 !important; border-radius: 0 !important; padding: 0 !important; }
    .print-harta-root .ph-bara { display: none !important; }
    .print-harta-root .ph-img { max-height: 150mm; width: auto; max-width: 100%; margin: 0 auto; }
    .print-harta-root .ph-tabel tr { page-break-inside: avoid; }
  }
`;
