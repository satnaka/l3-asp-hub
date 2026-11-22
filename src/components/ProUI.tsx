import { useId, useMemo, type ReactNode } from 'react';
import { Gauge, Search, type LucideIcon } from 'lucide-react';
import { Button } from './beui/motion/button';
import { cn } from './beui/lib/utils';
import {
  MorphicCommandPalette, MorphicCommandPaletteContent, MorphicCommandPaletteTrigger,
  type MorphicCommandItem,
} from './beui/premium/command-palette/morphic-command-palette';
import { MorphicTooltip } from './beui/premium/morphic-tooltip';
import { KpiSummaryCard, type KpiSummaryMetric } from './beui/premium/dashboard/kpi-summary-card';
import {
  Questionnaire, QuestionnaireItem, QuestionnaireChoice, QuestionnaireChoices, QuestionnaireTitle,
} from './beui/premium/questionnaire';
import './pro-ui.css';

export { Button as ActionButton };
export { ButtonLink as ActionLink, StatefulButton } from './beui/motion/button';
export { Input as SearchInput } from './beui/motion/input';
export { SidebarRailLink as RailItem } from './beui/premium/sidebar-blocks/sidebar-rail';
export { AnimatedModal as PanelDialog, AnimatedModalTitle as PanelDialogTitle,
  AnimatedModalDescription as PanelDialogDescription } from './beui/motion/animated-modal';
export { MorphicTooltipProvider as TipProvider } from './beui/premium/morphic-tooltip';

export function Tip({ label, children, side = 'top' }: {
  label: string; children: ReactNode; side?: 'top'|'bottom'|'left'|'right';
}) {
  return <MorphicTooltip content={label} side={side}>{children}</MorphicTooltip>;
}

export function CommandLauncher({ actions, className, onHighlightChange, previewingLocation }: {
  actions: readonly MorphicCommandItem[]; className?: string; previewingLocation?: boolean; onHighlightChange?: (id:string | null) => void;
}) {
  const shortcut = typeof navigator !== 'undefined' && /Mac|iPad|iPhone/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  return (
    <MorphicCommandPalette items={actions} shortcut="k" onHighlightChange={onHighlightChange}>
      <MorphicCommandPaletteTrigger aria-label="Search workspace" className={cn('studio-search-trigger', className)}>
        <Search size={15} aria-hidden />
        <span className="studio-search-caption">Search Workspace</span>
        <kbd aria-hidden>{shortcut}</kbd>
      </MorphicCommandPaletteTrigger>
      <MorphicCommandPaletteContent title="Search Workspace" placeholder="Search P12, RA6, 3F1 PF1 or a mission…"
        emptyMessage="No matches. Try a station, mission number or action." clearBackdrop={previewingLocation} className={cn("studio-command-panel", previewingLocation && "is-location-preview")} />
    </MorphicCommandPalette>
  );
}

export function ScenarioMetrics({ title='Scenario summary', metrics, className }: {
  title?:string; metrics:readonly KpiSummaryMetric[]; className?:string;
}) {
  return <KpiSummaryCard title={title} metrics={metrics} icon={<Gauge />} className={cn('studio-kpi-card',className)} />;
}

export type Choice = { id: string; label: string; description?: string };
export function ChoiceList({ items, value, onChange, label, className, icon: Icon }: {
  items: readonly Choice[]; value: readonly string[];
  onChange:(ids:string[])=>void; label:string; className?:string; icon?:LucideIcon;
}) {
  const name=useId();
  const choices=useMemo(()=>[{ name, choices:items.map(item=>({ value:item.id,label:item.label })) }], [name,items]);
  return (
    <Questionnaire items={choices} defaultItem={name} onSubmit={event=>event.preventDefault()}
      className={cn('studio-choice-form',className)}>
      <QuestionnaireItem name={name} multiple>
        <QuestionnaireTitle className="sr-only">{label}</QuestionnaireTitle>
        <QuestionnaireChoices className="studio-choice-grid">
          {items.map(item=>(
            <QuestionnaireChoice key={item.id} value={item.id} variant="control"
              checked={value.includes(item.id)} className="studio-choice" title={Icon ? [item.label,item.description].filter(Boolean).join(' · ') : undefined}
              onChange={event=>onChange(event.target.checked ? [...value.filter(id=>id!==item.id),item.id] : value.filter(id=>id!==item.id))}>
              <span className="studio-choice-title">{Icon && <Icon className="sc-choice-icon" size={14} aria-hidden/>}{item.label}</span>
              {item.description && <span className="studio-choice-note">{item.description}</span>}
            </QuestionnaireChoice>
          ))}
        </QuestionnaireChoices>
      </QuestionnaireItem>
    </Questionnaire>
  );
}
