import { ExternalLink, X } from "lucide-react";
import type { ReactNode } from "react";
import { useSheetFolded } from "../../hooks/useSheetFolded";
import { useStellarStore } from "../../stores/stellarStore";
import { SheetFoldButton } from "../layout/SheetFoldButton";

export interface Fact { label: string; value: string }

export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="physical-grid star-facts">
      {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
    </dl>
  );
}

export function Reference({ bibcode }: { bibcode: string }) {
  if (!/^\d{4}[A-Za-z&.]/.test(bibcode)) return <>{bibcode}</>;
  return (
    <a className="text-link" href={`https://ui.adsabs.harvard.edu/abs/${encodeURIComponent(bibcode)}/abstract`} target="_blank" rel="noopener noreferrer">
      {bibcode} <ExternalLink size={10} aria-hidden="true" />
    </a>
  );
}

export function Panel({ eyebrow, title, subtitle, children, label }: { eyebrow: string; title: string; subtitle: string; label: string; children: ReactNode }) {
  const folded = useSheetFolded();
  return (
    <section data-hud="" className={`object-information is-expanded glass star-information deep-information${folded ? " is-folded" : ""}`} aria-label={`${label} information`}>
      <div className="panel-eyebrow">
        <span>{eyebrow}</span>
        <SheetFoldButton name={label} />
        <button className="icon-button" aria-label="Close information" onClick={() => useStellarStore.getState().selectDeep(null)}>
          <X size={14} />
        </button>
      </div>
      <h2>{title}</h2>
      <p className="star-designations">{subtitle}</p>
      {children}
    </section>
  );
}
