// @refresh reset
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectsApi, Project } from '../../services/projects';
import { phaseScheduleApi, PhaseCode, PhaseScheduleItem, ProvisionalPhaseCode, ProvisionalPhaseCodeInput, PendingReconciliation } from '../../services/phaseSchedule';
import { projectLaborRatesApi, ProjectLaborRate } from '../../services/projectLaborRates';
import { vistaDataService } from '../../services/vistaData';
import { scheduleSegmentsService, SEGMENT_DEFINITIONS } from '../../services/scheduleSegments';
import PhaseGCLinkChips, { UnlinkAllButton } from '../../components/phaseSchedule/PhaseGCLinkChips';
import WeeklyProductionGrid from '../../components/phaseSchedule/WeeklyProductionGrid';
import { ContourType, contourOptions, getContourMultipliers, ContourVisual } from '../../utils/contours';
import { format, addMonths, addDays, addWeeks, addQuarters, startOfMonth, startOfWeek, startOfQuarter, startOfYear, getQuarter, differenceInMonths, differenceInCalendarDays, startOfDay, eachDayOfInterval, isWeekend } from 'date-fns';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Filler, Tooltip, Legend } from 'chart.js';
import { Line, Bar, Doughnut, Chart as ReactChart } from 'react-chartjs-2';
import { CopyChartCard } from '../../components/shared/CopyChartCard';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import '../../styles/SalesPipeline.css';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Filler, Tooltip, Legend);

// Cost type constants
const COST_TYPE_NAMES: Record<number, string> = {
  1: 'Labor', 2: 'Material', 3: 'Subcontracts', 4: 'Rentals', 5: 'MEP Equipment', 6: 'General Conditions'
};
const COST_TYPE_COLORS: Record<number, string> = {
  1: '#3b82f6', 2: '#10b981', 3: '#f59e0b', 4: '#8b5cf6', 5: '#ef4444', 6: '#6b7280'
};
const UOM_OPTIONS = ['EA', 'LF', 'LS'];

// Column definitions for hide/unhide feature
interface ColumnDef { key: string; label: string; group?: string; hideable: boolean; }

const GANTT_COLUMN_DEFS: ColumnDef[] = [
  { key: 'rowNum', label: 'ID', hideable: false },
  { key: 'phase', label: 'Phase Code', hideable: false },
  { key: 'ct', label: 'CT', hideable: true },
  { key: 'estHrs', label: 'Rem Hrs', hideable: true },
  { key: 'estCost', label: 'Rem $', hideable: true },
  { key: 'start', label: 'Start', hideable: true },
  { key: 'end', label: 'End', hideable: true },
  { key: 'dur', label: 'Duration', hideable: true },
  { key: 'pred', label: 'Predecessor', hideable: true },
  { key: 'contour', label: 'Contour', hideable: true },
];

const GRID_COLUMN_DEFS: ColumnDef[] = [
  { key: 'sel', label: '', group: '', hideable: false },
  { key: 'rowNum', label: 'ID', group: '', hideable: false },
  { key: 'phase', label: 'Phase', group: '', hideable: false },
  { key: 'ct', label: 'CT', group: '', hideable: true },
  { key: 'estQty', label: 'Qty', group: 'Estimated', hideable: true },
  { key: 'estLf', label: 'LF', group: 'Estimated', hideable: true },
  { key: 'uom', label: 'UOM', group: 'Estimated', hideable: true },
  { key: 'estHrs', label: 'Hrs', group: 'Estimated', hideable: true },
  { key: 'estCost', label: 'Cost', group: 'Estimated', hideable: true },
  { key: 'estRate', label: 'Rate', group: 'Estimated', hideable: true },
  { key: 'estPi', label: 'PI', group: 'Estimated', hideable: true },
  { key: 'pctComp', label: '%Comp', group: 'JTD', hideable: true },
  { key: 'jtdQty', label: 'Qty', group: 'JTD', hideable: true },
  { key: 'jtdLf', label: 'LF', group: 'JTD', hideable: true },
  { key: 'jtdHrs', label: 'Hrs', group: 'JTD', hideable: true },
  { key: 'jtdCost', label: 'Cost', group: 'JTD', hideable: true },
  { key: 'jtdRate', label: 'Rate', group: 'JTD', hideable: true },
  { key: 'jtdPi', label: 'PI', group: 'JTD', hideable: true },
  { key: 'projQty', label: 'Qty', group: 'Projected', hideable: true },
  { key: 'projLf', label: 'LF', group: 'Projected', hideable: true },
  { key: 'projHrs', label: 'Hrs', group: 'Projected', hideable: true },
  { key: 'projCostField', label: 'Cost (Field)', group: 'Projected', hideable: true },
  { key: 'projCostVista', label: 'Cost (Vista)', group: 'Projected', hideable: true },
  { key: 'projPi', label: 'PI', group: 'Projected', hideable: true },
  { key: 'remQty', label: 'Qty', group: 'Remaining', hideable: true },
  { key: 'remLf', label: 'LF', group: 'Remaining', hideable: true },
  { key: 'remHrs', label: 'Hrs', group: 'Remaining', hideable: true },
  { key: 'remCost', label: 'Cost', group: 'Remaining', hideable: true },
  { key: 'remRate', label: 'Rate', group: 'Remaining', hideable: true },
  { key: 'unalloc', label: 'Unalloc', group: 'Remaining', hideable: true },
  { key: 'rate', label: 'Rate', group: 'Billing', hideable: true },
  { key: 'start', label: 'Start', group: 'Schedule', hideable: true },
  { key: 'end', label: 'End', group: 'Schedule', hideable: true },
  { key: 'dur', label: 'Days', group: 'Schedule', hideable: true },
  { key: 'pred', label: 'Pred', group: 'Schedule', hideable: true },
  { key: 'contour', label: 'Contour', group: 'Schedule', hideable: true },
];

// Column context menu (right-click on header)
const ColumnContextMenu: React.FC<{
  x: number; y: number; colKey: string; colLabel: string;
  isGroup?: boolean;
  onHide: () => void; onChooser: () => void; onClose: () => void;
}> = ({ x, y, colLabel, isGroup, onHide, onChooser, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', esc); };
  }, [onClose]);

  return (
    <div ref={ref} style={{
      position: 'fixed', left: x, top: y, zIndex: 9999, background: 'white',
      border: '1px solid #e2e8f0', borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      minWidth: '160px', padding: '4px 0', fontSize: '0.8rem'
    }}>
      <div onClick={() => { onHide(); onClose(); }}
        style={{ padding: '6px 14px', cursor: 'pointer', color: '#1e293b' }}
        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
        onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
        {isGroup ? `Hide All "${colLabel}"` : `Hide "${colLabel}"`}
      </div>
      <div style={{ borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
      <div onClick={() => { onChooser(); onClose(); }}
        style={{ padding: '6px 14px', cursor: 'pointer', color: '#1e293b' }}
        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
        onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
        Column Chooser...
      </div>
    </div>
  );
};

// Column chooser dialog (shows hidden columns with checkboxes)
const ColumnChooserDialog: React.FC<{
  columnDefs: ColumnDef[];
  hiddenCols: Set<string>;
  onToggle: (key: string) => void;
  onToggleGroup: (group: string) => void;
  onShowAll: () => void;
  onClose: () => void;
}> = ({ columnDefs, hiddenCols, onToggle, onToggleGroup, onShowAll, onClose }) => {
  const hideableCols = columnDefs.filter(c => c.hideable);
  const groups = [...new Set(hideableCols.map(c => c.group).filter(Boolean))];
  const ungrouped = hideableCols.filter(c => !c.group);

  const renderCol = (col: ColumnDef) => (
    <label key={col.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0 3px 18px', cursor: 'pointer', fontSize: '0.82rem' }}>
      <input type="checkbox" checked={!hiddenCols.has(col.key)} onChange={() => onToggle(col.key)} style={{ cursor: 'pointer' }} />
      <span style={{ color: hiddenCols.has(col.key) ? '#94a3b8' : '#1e293b' }}>{col.label}</span>
    </label>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.3)', zIndex: 10000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ backgroundColor: 'white', borderRadius: '10px', width: '340px', maxHeight: '70vh', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 30px rgba(0,0,0,0.2)' }}>
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1rem', color: '#1e293b' }}>Column Chooser</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '0.75rem 1.25rem' }}>
          {hiddenCols.size > 0 && (
            <button onClick={onShowAll} style={{
              marginBottom: '0.75rem', padding: '0.35rem 0.75rem', border: '1px solid #e2e8f0',
              borderRadius: '5px', backgroundColor: '#f8fafc', cursor: 'pointer', fontSize: '0.78rem', color: '#3b82f6', fontWeight: 500
            }}>
              Show All Columns
            </button>
          )}
          {ungrouped.map(renderCol)}
          {groups.map(group => {
            const groupCols = hideableCols.filter(c => c.group === group);
            const visibleCount = groupCols.filter(c => !hiddenCols.has(c.key)).length;
            const allVisible = visibleCount === groupCols.length;
            const someVisible = visibleCount > 0 && !allVisible;
            return (
              <div key={group} style={{ marginTop: ungrouped.length > 0 || groups.indexOf(group!) > 0 ? '0.5rem' : 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: '2px 0' }}>
                  <input
                    type="checkbox"
                    checked={allVisible}
                    ref={el => { if (el) el.indeterminate = someVisible; }}
                    onChange={() => onToggleGroup(group!)}
                    style={{ cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{group}</span>
                </label>
                {groupCols.map(renderCol)}
              </div>
            );
          })}
        </div>
        <div style={{ padding: '0.75rem 1.25rem', borderTop: '1px solid #e2e8f0', textAlign: 'right' }}>
          <button onClick={onClose} style={{ padding: '0.4rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: 'pointer', fontSize: '0.85rem' }}>Close</button>
        </div>
      </div>
    </div>
  );
};

// CT multi-select filter dropdown
const CTFilterDropdown: React.FC<{
  selected: Set<number>;
  onToggle: (ct: number) => void;
  onClear: () => void;
  style?: React.CSSProperties;
}> = ({ selected, onToggle, onClear, style }) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      if (!triggerRef.current) return;
      const r = triggerRef.current.getBoundingClientRect();
      setMenuPos({ top: r.bottom + 2, left: r.left + r.width / 2 });
    };
    updatePos();
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  const active = selected.size > 0;
  const label = active
    ? [...selected].sort().map(ct => COST_TYPE_NAMES[ct]?.charAt(0)).join('')
    : 'CT ▾';

  return (
    <div ref={triggerRef} style={{ position: 'relative', width: '100%', height: '100%', ...style }}>
      <div onClick={() => setOpen(prev => !prev)}
        style={{
          width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', fontSize: '0.65rem', fontWeight: 700,
          color: active ? '#3b82f6' : 'inherit', userSelect: 'none'
        }}>
        {label}
      </div>
      {open && menuPos && createPortal(
        <div ref={menuRef} style={{
          position: 'fixed', top: menuPos.top, left: menuPos.left, transform: 'translateX(-50%)',
          zIndex: 9999, background: 'white', border: '1px solid #e2e8f0', borderRadius: '6px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)', minWidth: '160px', padding: '4px 0', fontSize: '0.75rem', whiteSpace: 'nowrap'
        }}>
          {active && (
            <>
              <div onClick={() => { onClear(); setOpen(false); }}
                style={{ padding: '4px 10px', cursor: 'pointer', color: '#ef4444', fontSize: '0.7rem' }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#fef2f2'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
                Clear filter
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
            </>
          )}
          {[1, 2, 3, 4, 5, 6].map(ct => (
            <label key={ct}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
              <input type="checkbox" checked={selected.has(ct)} onChange={() => onToggle(ct)} style={{ cursor: 'pointer' }} />
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: COST_TYPE_COLORS[ct], flexShrink: 0 }} />
              <span style={{ color: '#1e293b' }}>{COST_TYPE_NAMES[ct]}</span>
            </label>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
};

// Phase prefix multi-select filter dropdown (first chunk before "-", e.g. "30")
const PrefixFilterDropdown: React.FC<{
  available: string[];
  selected: Set<string>;
  onToggle: (prefix: string) => void;
  onClear: () => void;
}> = ({ available, selected, onToggle, onClear }) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      if (!triggerRef.current) return;
      const r = triggerRef.current.getBoundingClientRect();
      setMenuPos({ top: r.bottom + 2, left: r.left });
    };
    updatePos();
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  const active = selected.size > 0;
  const allSelected = available.length > 0 && available.every(p => selected.has(p));
  const handleSelectAll = () => {
    if (allSelected) {
      onClear();
    } else {
      // Toggle on any prefix not already in the set
      available.forEach(p => { if (!selected.has(p)) onToggle(p); });
    }
  };
  return (
    <>
      <button ref={triggerRef} onClick={() => setOpen(prev => !prev)}
        title="Filter by phase prefix"
        style={{
          background: active ? '#dbeafe' : 'none', border: active ? '1px solid #3b82f6' : 'none',
          cursor: 'pointer', padding: '0 3px', fontSize: '0.65rem',
          color: active ? '#3b82f6' : '#94a3b8', lineHeight: 1, flexShrink: 0,
          fontWeight: active ? 700 : 400, borderRadius: '3px'
        }}>
        {active ? `${selected.size}▾` : '⌕▾'}
      </button>
      {open && menuPos && createPortal(
        <div ref={menuRef} style={{
          position: 'fixed', top: menuPos.top, left: menuPos.left,
          zIndex: 9999, background: 'white', border: '1px solid #e2e8f0', borderRadius: '6px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)', minWidth: '140px', maxHeight: '320px', overflow: 'auto',
          padding: '4px 0', fontSize: '0.75rem'
        }}>
          {available.length > 0 && (
            <>
              <label
                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', cursor: 'pointer', fontWeight: 600 }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
                <input type="checkbox" checked={allSelected} onChange={handleSelectAll} style={{ cursor: 'pointer' }} />
                <span style={{ color: '#1e293b' }}>Select all</span>
              </label>
              <div style={{ borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
            </>
          )}
          {active && (
            <>
              <div onClick={() => { onClear(); setOpen(false); }}
                style={{ padding: '4px 10px', cursor: 'pointer', color: '#ef4444', fontSize: '0.7rem' }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#fef2f2'; }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
                Clear filter
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
            </>
          )}
          {available.length === 0 && (
            <div style={{ padding: '6px 10px', color: '#94a3b8', fontStyle: 'italic' }}>No phases</div>
          )}
          {available.map(prefix => (
            <label key={prefix}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = ''; }}>
              <input type="checkbox" checked={selected.has(prefix)} onChange={() => onToggle(prefix)} style={{ cursor: 'pointer' }} />
              <span style={{ color: '#1e293b', fontFamily: 'monospace' }}>{prefix}</span>
            </label>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};

// Cost type group for summary rows
interface CostTypeGroup {
  costType: number;
  name: string;
  color: string;
  items: PhaseScheduleItem[];
  estQty: number;
  estLf: number;
  estHrs: number;
  estCost: number;
  jtdQty: number;
  jtdLf: number;
  jtdHrs: number;
  jtdCost: number;
  pctComp: number;
  projQty: number;
  projLf: number;
  projHrs: number;
  projCostField: number;
  projCostVista: number;
  remQty: number;
  remLf: number;
  remHrs: number;
  remCost: number;
  earliestStart: string | null;
  latestEnd: string | null;
  duration: number;
}

// Formatting
const fmt = (v: number | null | undefined): string => {
  if (v === null || v === undefined || isNaN(v)) return '-';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v);
};
const fmtCompact = (v: number | null | undefined): string => {
  if (!v || isNaN(v)) return '-';
  if (Math.abs(v) >= 1000000) return `$${(v / 1000000).toFixed(1)}M`;
  if (Math.abs(v) >= 1000) return `$${(v / 1000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
};
const parseNum = (v: any): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return isNaN(n) ? 0 : n;
};

// Format date for HTML date input (requires YYYY-MM-DD, but API may return ISO timestamps)
const fmtDate = (d: string | null | undefined): string => {
  if (!d) return '';
  return d.substring(0, 10);
};
// Parse a YYYY-MM-DD or full-ISO string as local-midnight Date (avoids UTC shift)
const ymdToDate = (d: string | null | undefined): Date | null => {
  if (!d) return null;
  return new Date(d.substring(0, 10) + 'T00:00:00');
};
// Short date display: MM/dd/yy
const fmtDateShort = (d: string | null | undefined): string => {
  const dt = ymdToDate(d);
  if (!dt) return '';
  try { return format(dt, 'MM/dd/yy'); } catch { return ''; }
};

// Compute duration in calendar days between two dates (inclusive)
const getDuration = (start: string | null, end: string | null): number => {
  const s = ymdToDate(start), e = ymdToDate(end);
  if (!s || !e) return 0;
  return differenceInCalendarDays(e, s) + 1;
};

// Generate months between two dates
const generateMonths = (start: Date, end: Date): Date[] => {
  const months: Date[] = [];
  let current = startOfMonth(start);
  const last = startOfMonth(end);
  while (current <= last) {
    months.push(current);
    current = addMonths(current, 1);
  }
  return months;
};

// Period zoom for the monthly-distribution columns. Week starts Monday.
const PERIOD_OPTIONS = ['week', 'month', 'quarter', 'year'] as const;
type Period = typeof PERIOD_OPTIONS[number];

const CT_LABELS: Record<number, string> = { 1: 'Labor', 2: 'Material', 3: 'Subcontracts', 4: 'Rentals', 5: 'MEP Equip.', 6: 'Gen. Cond.' };
const CT_COLORS: Record<number, string> = { 1: '#3b82f6', 2: '#10b981', 3: '#f59e0b', 4: '#8b5cf6', 5: '#ef4444', 6: '#64748b' };

// Phase code prefixes that carry shop burden (e.g. 35-xxx, 45-xxx, 55-xxx)
const SHOP_BURDEN_PREFIXES = new Set(['35', '45', '55']);
const isShopItem = (item: { phase_code_display?: string | null }): boolean =>
  SHOP_BURDEN_PREFIXES.has((item.phase_code_display || '').split('-')[0]?.trim() ?? '');

const startOfPeriod = (d: Date, period: Period): Date => {
  if (period === 'week') return startOfWeek(d, { weekStartsOn: 1 });
  if (period === 'quarter') return startOfQuarter(d);
  if (period === 'year') return startOfYear(d);
  return startOfMonth(d);
};
const addPeriod = (d: Date, n: number, period: Period): Date => {
  if (period === 'week') return addWeeks(d, n);
  if (period === 'quarter') return addQuarters(d, n);
  if (period === 'year') return addMonths(d, n * 12);
  return addMonths(d, n);
};
const periodKey = (d: Date, period: Period): string => {
  if (period === 'week') return format(d, "yyyy-'W'") + format(d, 'MM-dd');
  if (period === 'quarter') return `${format(d, 'yyyy')}-Q${getQuarter(d)}`;
  if (period === 'year') return format(d, 'yyyy');
  return format(d, 'yyyy-MM');
};
const periodLabel = (d: Date, period: Period): string => {
  if (period === 'week') return format(d, 'MMM d');
  if (period === 'quarter') return `Q${getQuarter(d)} ${format(d, 'yy')}`;
  if (period === 'year') return format(d, 'yyyy');
  return format(d, 'MMM yy');
};
const generatePeriods = (start: Date, end: Date, period: Period): Date[] => {
  const out: Date[] = [];
  let current = startOfPeriod(start, period);
  const last = startOfPeriod(end, period);
  while (current <= last) {
    out.push(current);
    current = addPeriod(current, 1, period);
  }
  return out;
};

// Shift definitions for manpower mode. Hours/month uses 52/12 weeks per month;
// weeks and quarters derive from the same days/week × hours/day base.
const SHIFT_OPTIONS = ['5/8', '5/10', '6/8', '6/10'] as const;
type ShiftKey = typeof SHIFT_OPTIONS[number];
const SHIFT_BASE: Record<ShiftKey, { days: number; hours: number }> = {
  '5/8':  { days: 5, hours: 8 },
  '5/10': { days: 5, hours: 10 },
  '6/8':  { days: 6, hours: 8 },
  '6/10': { days: 6, hours: 10 },
};
const hoursPerWorkerPerPeriod = (shift: ShiftKey, period: Period): number => {
  const { days, hours } = SHIFT_BASE[shift];
  const perWeek = days * hours;
  if (period === 'week') return perWeek;
  if (period === 'quarter') return perWeek * 13;
  if (period === 'year') return perWeek * 52;
  return perWeek * 52 / 12;
};
const SHIFT_HRS_PER_MONTH: Record<string, number> = {
  '5/8':  hoursPerWorkerPerPeriod('5/8',  'month'),  // 173.33
  '5/10': hoursPerWorkerPerPeriod('5/10', 'month'),  // 216.67
  '6/8':  hoursPerWorkerPerPeriod('6/8',  'month'),  // 208
  '6/10': hoursPerWorkerPerPeriod('6/10', 'month'),  // 260
};

// Per-day shift settings for the manpower chart shift table
type DayShift = { mon: number; tue: number; wed: number; thu: number; fri: number; sat: number; sun: number };
const DAY_SHIFT_KEYS: (keyof DayShift)[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_SHIFT_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DEFAULT_DAY_SHIFT: DayShift = { mon: 8, tue: 8, wed: 8, thu: 8, fri: 8, sat: 0, sun: 0 };
const weeklyHrsFromDay = (s: DayShift) => DAY_SHIFT_KEYS.reduce((sum, d) => sum + (s[d] ?? 0), 0);
const hpwpFromDay = (s: DayShift, period: Period): number => {
  const perWeek = weeklyHrsFromDay(s);
  if (period === 'week') return perWeek;
  if (period === 'quarter') return perWeek * 13;
  if (period === 'year') return perWeek * 52;
  return perWeek * 52 / 12;
};
const avgDayShiftFrom = (settings: Record<string, DayShift>, keys: string[]): DayShift => {
  const activeKeys = keys.filter(k => settings[k]);
  if (activeKeys.length === 0) return { ...DEFAULT_DAY_SHIFT };
  const avg: DayShift = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0 };
  DAY_SHIFT_KEYS.forEach(day => {
    avg[day] = activeKeys.reduce((sum, k) => sum + (settings[k]?.[day] ?? DEFAULT_DAY_SHIFT[day]), 0) / activeKeys.length;
  });
  return avg;
};
const nearestShiftKey = (s: DayShift): ShiftKey => {
  const wh = weeklyHrsFromDay(s);
  return SHIFT_OPTIONS.reduce((best, k) => {
    const kHrs = SHIFT_BASE[k as ShiftKey].days * SHIFT_BASE[k as ShiftKey].hours;
    const bHrs = SHIFT_BASE[best as ShiftKey].days * SHIFT_BASE[best as ShiftKey].hours;
    return Math.abs(wh - kHrs) < Math.abs(wh - bHrs) ? k : best;
  }) as ShiftKey;
};

const LABOR_CHART_COLORS: Record<string, string> = {
  '30': '#3b82f6', '35': '#1d4ed8',
  '40': '#0ea5e9', '45': '#0369a1',
  '50': '#06b6d4', '55': '#0e7490',
  '70': '#64748b', bas: '#8b5cf6',
};

type GridMode = 'cost' | 'qty' | 'manpower' | 'billable';

// Maps a project's per-cost-type markup % onto a lookup keyed by cost type number.
// CT 1 (Labor) is the cost-plus fallback for labor lines with no rate assigned.
const buildMarkupByCt = (project: Project | undefined): Record<number, number> => ({
  1: project?.billing_markup_labor     ? Number(project.billing_markup_labor)     : 0,
  2: project?.billing_markup_material  ? Number(project.billing_markup_material)  : 0,
  3: project?.billing_markup_subs      ? Number(project.billing_markup_subs)      : 0,
  4: project?.billing_markup_rentals   ? Number(project.billing_markup_rentals)   : 0,
  5: project?.billing_markup_equipment ? Number(project.billing_markup_equipment) : 0,
  6: project?.billing_markup_genconds  ? Number(project.billing_markup_genconds)  : 0,
});

// Helper: projected hours for a line, mirroring the GridRow formula.
const computeProjHrs = (item: PhaseScheduleItem): number => {
  const estQty = parseNum(item.quantity);
  const jtdQty = parseNum(item.quantity_installed);
  const jtdHrs = parseNum(item.total_jtd_hours);
  const estHrs = parseNum(item.total_est_hours);
  const jtdPi = jtdQty > 0 && jtdHrs > 0 ? jtdQty / jtdHrs : 0;
  return jtdPi > 0 ? Math.max(estQty / jtdPi, jtdHrs) : jtdHrs > estHrs ? jtdHrs : estHrs;
};

// Compute distribution for an item across the chosen period buckets (week/month/quarter).
const computeMonthlyValues = (
  item: PhaseScheduleItem,
  periods: Date[],
  mode: GridMode,
  hoursPerWorker: number = SHIFT_HRS_PER_MONTH['5/8'],
  laborRateById?: Map<number, number>,
  markupByCt?: Record<number, number>,
  period: Period = 'month',
  shopBurdenBillable: number = 0
): Record<string, number> => {
  const values: Record<string, number> = {};
  if (!item.start_date || !item.end_date) return values;

  if ((mode === 'cost' || mode === 'qty') && period === 'month') {
    // Manual overrides are stored at month granularity; only honor them in monthly view.
    const useManual = mode === 'cost' ? item.use_manual_values : item.use_manual_qty_values;
    const manualValues = mode === 'cost' ? item.manual_monthly_values : item.manual_monthly_qty;
    if (useManual && manualValues) return manualValues;
  }

  // Field projection: always has a value — falls back to estimate when Vista has no data.
  const _estQty = parseNum(item.quantity);
  const _jtdQty = parseNum(item.quantity_installed);
  const _uom = (item.quantity_uom || '').toUpperCase();
  const _pctComp = ['EA', 'LS', 'LF'].includes(_uom) && _estQty > 0
    ? Math.round(_jtdQty / _estQty * 100)
    : parseNum(item.percent_complete);
  const _jtdC = parseNum(item.total_jtd_cost);
  const _estC = parseNum(item.total_est_cost);
  const _projCostField = _pctComp > 0
    ? Math.max(_jtdC / (_pctComp / 100), _jtdC)
    : _jtdC > _estC ? _jtdC : _estC;

  let total: number;
  if (mode === 'cost') {
    total = Math.max(0, _projCostField - _jtdC);
  } else if (mode === 'qty') {
    total = parseNum(item.quantity) - parseNum(item.quantity_installed);
  } else if (mode === 'manpower') {
    // Distribute Remaining Hours (projHrs − jtdHrs); converted to workers below.
    const jtdHrs = parseNum(item.total_jtd_hours);
    total = Math.max(0, computeProjHrs(item) - jtdHrs);
  } else {
    // Billable:
    //   Labor (CT 1): if a rate is assigned, Remaining Hours × rate.
    //                 Otherwise fall back to Remaining Cost × (1 + labor markup%)
    //                 — supports cost-plus contracts where labor is billed at
    //                 cost + markup instead of a separate billable rate.
    //   Non-labor (CT 2-6): Remaining Cost × (1 + markup%).
    const ct = item.cost_types?.[0] || 0;
    if (ct === 1 && item.billable_rate_id && laborRateById) {
      const rate = laborRateById.get(item.billable_rate_id) || 0;
      if (rate <= 0) return values;
      // Mirror the Remaining Hrs display formula: back-calculate hours from Vista
      // remaining cost ÷ effective labor rate. This keeps billing hours consistent
      // with what the grid shows and avoids wild swings when JTD hours from Vista
      // diverge from the budget (e.g. over-runs logged as hours but not cost).
      const jtdHrs = parseNum(item.total_jtd_hours);
      const jtdCost = parseNum(item.total_jtd_cost);
      const estHrs = parseNum(item.total_est_hours);
      const estCost = parseNum(item.total_est_cost);
      const remCostForHrs = Math.max(0, _projCostField - jtdCost);
      const jtdLaborRate = jtdHrs > 0 ? jtdCost / jtdHrs : 0;
      const estLaborRate = estHrs > 0 ? estCost / estHrs : 0;
      const effLaborRate = jtdLaborRate > 0 ? jtdLaborRate : estLaborRate;
      const remHrs = effLaborRate > 0 ? remCostForHrs / effLaborRate : Math.max(0, computeProjHrs(item) - jtdHrs);
      const burden = shopBurdenBillable > 0 && isShopItem(item) ? shopBurdenBillable : 0;
      total = remHrs * (rate + burden);
    } else {
      const markupPct = markupByCt ? markupByCt[ct] || 0 : 0;
      const remCost = Math.max(0, _projCostField - _jtdC);
      total = remCost * (1 + markupPct / 100);
    }
  }

  if (total <= 0) return values;

  // Remaining amounts are already net of JTD (Vista deducts past spend), so only
  // distribute them into current-and-future periods — never into the past.
  const rawStart = startOfPeriod(ymdToDate(item.start_date)!, period);
  const todayPeriod = startOfPeriod(new Date(), period);
  const startDate = rawStart >= todayPeriod ? rawStart : todayPeriod;
  const endDate = startOfPeriod(ymdToDate(item.end_date)!, period);

  const itemPeriods = periods.filter(p => p >= startDate && p <= endDate);
  if (itemPeriods.length === 0) return values;

  const multipliers = getContourMultipliers(itemPeriods.length, (item.contour_type || 'flat') as ContourType);
  const perPeriod = total / itemPeriods.length;

  itemPeriods.forEach((p, i) => {
    const key = periodKey(p, period);
    const v = perPeriod * multipliers[i];
    values[key] = mode === 'manpower' ? v / hoursPerWorker : v;
  });

  return values;
};

// ===== ADD PHASE CODES MODAL =====
const AddPhaseCodesModal: React.FC<{
  phaseCodes: PhaseCode[];
  scheduledIds: Set<number>;
  onAdd: (ids: number[], groupBy: string) => void;
  onClose: () => void;
}> = ({ phaseCodes, scheduledIds, onAdd, onClose }) => {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [groupBy, setGroupBy] = useState<string>('individual');
  const [filter, setFilter] = useState('');
  const [costTypeFilter, setCostTypeFilter] = useState<number | null>(null);

  const available = phaseCodes.filter(pc => {
    const ids = pc.all_ids || [pc.id];
    return !ids.some(id => scheduledIds.has(id));
  });
  const filtered = available.filter(pc => {
    const matchesText = !filter || pc.phase_description.toLowerCase().includes(filter.toLowerCase()) || pc.phase.includes(filter);
    const matchesCT = costTypeFilter === null || pc.cost_type === costTypeFilter;
    return matchesText && matchesCT;
  });

  const groupedByJob = useMemo(() => {
    const groups: Record<string, PhaseCode[]> = {};
    filtered.forEach(pc => {
      if (!groups[pc.job]) groups[pc.job] = [];
      groups[pc.job].push(pc);
    });
    return groups;
  }, [filtered]);

  const toggleAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(pc => pc.id)));
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ backgroundColor: 'white', borderRadius: '12px', width: '90%', maxWidth: '900px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem', color: '#1e293b' }}>Add Phase Codes to Schedule</h2>
            <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input type="text" placeholder="Search phases..." value={filter} onChange={e => setFilter(e.target.value)}
              style={{ flex: 1, minWidth: '200px', padding: '0.5rem 0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem' }} />
            <select value={costTypeFilter ?? ''} onChange={e => setCostTypeFilter(e.target.value ? Number(e.target.value) : null)}
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem' }}>
              <option value="">All Cost Types</option>
              {[1,2,3,4,5,6].map(ct => <option key={ct} value={ct}>{COST_TYPE_NAMES[ct]}</option>)}
            </select>
            <select value={groupBy} onChange={e => setGroupBy(e.target.value)}
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem' }}>
              <option value="individual">Individual Lines</option>
              <option value="phase">Group by Phase</option>
              <option value="cost_type">Group by Cost Type</option>
            </select>
          </div>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '1rem' }}>
          <div style={{ marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ fontSize: '0.875rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={selected.size === filtered.length && filtered.length > 0} onChange={toggleAll} style={{ marginRight: '0.5rem' }} />
              Select All ({filtered.length} available)
            </label>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>{selected.size} selected</span>
          </div>

          {Object.entries(groupedByJob).map(([job, codes]) => (
            <div key={job} style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', padding: '0.25rem 0', borderBottom: '1px solid #f1f5f9', marginBottom: '0.5rem' }}>
                Job: {job}
              </div>
              {codes.map(pc => (
                <label key={pc.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.4rem 0.5rem', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85rem' }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                  <input type="checkbox" checked={selected.has(pc.id)} onChange={() => {
                    const next = new Set(selected);
                    next.has(pc.id) ? next.delete(pc.id) : next.add(pc.id);
                    setSelected(next);
                  }} />
                  <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: COST_TYPE_COLORS[pc.cost_type], flexShrink: 0 }} />
                  {pc.is_provisional && (
                    <span title="Provisional — manually entered, not yet from Vista" style={{ padding: '0.05rem 0.35rem', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '3px', fontSize: '0.62rem', fontWeight: 700, flexShrink: 0 }}>PROV</span>
                  )}
                  <span style={{ flex: 1 }}>{pc.phase.trim()} - {pc.phase_description}</span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'nowrap' }}>{COST_TYPE_NAMES[pc.cost_type]}</span>
                  <span style={{ fontSize: '0.75rem', fontWeight: 500, whiteSpace: 'nowrap' }}>{fmt(parseNum(pc.est_cost))}</span>
                </label>
              ))}
            </div>
          ))}
          {filtered.length === 0 && (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '2rem' }}>
              {available.length === 0 ? 'All phase codes are already scheduled' : 'No matching phase codes'}
            </div>
          )}
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button onClick={onClose} style={{ padding: '0.5rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: 'pointer' }}>Cancel</button>
          <button onClick={() => {
              // Expand selected IDs to include all underlying vp_phase_codes IDs (for multi-job dedup)
              const expandedIds: number[] = [];
              selected.forEach(selId => {
                const pc = phaseCodes.find(p => p.id === selId);
                if (pc?.all_ids && pc.all_ids.length > 0) {
                  pc.all_ids.forEach(aid => { if (!expandedIds.includes(aid)) expandedIds.push(aid); });
                } else {
                  if (!expandedIds.includes(selId)) expandedIds.push(selId);
                }
              });
              onAdd(expandedIds, groupBy);
            }} disabled={selected.size === 0}
            style={{ padding: '0.5rem 1.25rem', border: 'none', borderRadius: '6px', backgroundColor: selected.size > 0 ? '#3b82f6' : '#d1d5db', color: 'white', cursor: selected.size > 0 ? 'pointer' : 'default', fontWeight: 500 }}>
            Add {selected.size} Phase Code{selected.size !== 1 ? 's' : ''} to Schedule
          </button>
        </div>
      </div>
    </div>
  );
};

// ===== PROVISIONAL PHASE CODES MODAL =====
// Lets users seed manual phase codes when Vista isn't set up yet so a billing
// forecast can be built. Provisional rows live in vp_phase_codes with
// is_provisional = TRUE and are reconciled to real Vista codes later.
const ProvisionalCodesModal: React.FC<{
  projectId: number;
  defaultJob: string;
  onClose: () => void;
}> = ({ projectId, defaultJob, onClose }) => {
  const queryClient = useQueryClient();
  const { toast, confirm } = useTitanFeedback();
  const [tab, setTab] = useState<'paste' | 'single'>('paste');

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['provisionalPhaseCodes', projectId],
    queryFn: () => phaseScheduleApi.listProvisional(projectId).then(r => r.data),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['provisionalPhaseCodes', projectId] });
    queryClient.invalidateQueries({ queryKey: ['phaseCodes', projectId] });
    queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
  };

  // After inserting one or more provisional vp_phase_codes rows, also create
  // matching phase_schedule_items so the codes actually show up in the grid.
  // Failure here is non-fatal — the codes still exist in the picker.
  const scheduleNewCodes = async (codeIds: number[]) => {
    if (codeIds.length === 0) return 0;
    try {
      const r = await phaseScheduleApi.createItems({ projectId, phaseCodeIds: codeIds, groupBy: 'individual' });
      return r.data.length;
    } catch {
      toast.error('Code saved, but failed to add it to the schedule. Use "Add Phase Codes" to add it manually.');
      return 0;
    }
  };

  const [form, setForm] = useState<ProvisionalPhaseCodeInput>({
    job: defaultJob, phase: '', cost_type: 1,
    est_hours: 0, est_cost: 0,
    phase_description: '', provisional_notes: '',
  });
  const [estHoursStr, setEstHoursStr] = useState('');
  const [estCostStr, setEstCostStr] = useState('');

  const addOne = useMutation({
    mutationFn: async (data: ProvisionalPhaseCodeInput) => {
      const r = await phaseScheduleApi.createProvisional(projectId, data);
      const scheduled = await scheduleNewCodes([r.data.id]);
      return { code: r.data, scheduled };
    },
    onSuccess: ({ scheduled }) => {
      invalidate();
      setForm(f => ({ ...f, phase: '', phase_description: '', est_hours: 0, est_cost: 0, provisional_notes: '' }));
      setEstHoursStr(''); setEstCostStr('');
      toast.success(scheduled > 0 ? 'Provisional code added and scheduled' : 'Provisional code added');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Failed to add'),
  });

  const delOne = useMutation({
    mutationFn: (id: number) => phaseScheduleApi.deleteProvisional(id),
    onSuccess: () => { invalidate(); toast.success('Removed'); },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Delete failed'),
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<ProvisionalPhaseCodeInput>>({});
  const [modalEditHoursStr, setModalEditHoursStr] = useState('');
  const [modalEditCostStr, setModalEditCostStr] = useState('');

  const startEdit = (r: ProvisionalPhaseCode) => {
    setEditingId(r.id);
    const hours = Number(r.est_hours) || 0;
    const cost = Number(r.est_cost) || 0;
    setEditDraft({
      phase: r.phase,
      cost_type: r.cost_type,
      job: r.job,
      phase_description: r.phase_description || '',
      est_hours: hours,
      est_cost: cost,
    });
    setModalEditHoursStr(hours !== 0 ? String(hours) : '');
    setModalEditCostStr(cost !== 0 ? String(cost) : '');
  };

  const cancelEdit = () => { setEditingId(null); setEditDraft({}); setModalEditHoursStr(''); setModalEditCostStr(''); };

  const updateOne = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<ProvisionalPhaseCodeInput> }) =>
      phaseScheduleApi.updateProvisional(id, data),
    onSuccess: () => { invalidate(); cancelEdit(); toast.success('Updated'); },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Update failed'),
  });

  const [pasteText, setPasteText] = useState('');
  const [preview, setPreview] = useState<{ rows: ProvisionalPhaseCodeInput[]; errors: string[] } | null>(null);

  const addBulk = useMutation({
    mutationFn: async (data: ProvisionalPhaseCodeInput[]) => {
      const r = await phaseScheduleApi.bulkCreateProvisional(projectId, data);
      const scheduled = await scheduleNewCodes(r.data.inserted.map(c => c.id));
      return { ...r.data, scheduled };
    },
    onSuccess: (r) => {
      invalidate();
      setPasteText('');
      setPreview(null);
      const inserted = r.inserted.length;
      const skipped = r.skipped;
      const parts = [`Added ${inserted} code${inserted === 1 ? '' : 's'}`];
      if (r.scheduled > 0) parts.push(`scheduled ${r.scheduled}`);
      if (skipped > 0) parts.push(`${skipped} skipped (duplicate)`);
      toast.success(parts.join(', '));
    },
    onError: () => toast.error('Bulk import failed'),
  });

  // Parse pasted text: tab- or comma-separated; columns:
  //   phase | cost_type (1-6 or label) | est_hours | est_cost | [job] | [phase_description]
  const parsePaste = (text: string) => {
    const ctByLabel: Record<string, number> = {
      labor: 1, material: 2, materials: 2, subcontracts: 3, subs: 3, sub: 3,
      rentals: 4, rental: 4, equipment: 5, 'mep equipment': 5, equip: 5,
      'general conditions': 6, gc: 6, 'gen cond': 6,
    };
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const out: ProvisionalPhaseCodeInput[] = [];
    const errors: string[] = [];
    lines.forEach((line, idx) => {
      const cols = line.split(/\t|,/).map(s => s.trim());
      if (idx === 0 && /phase/i.test(cols[0]) && /cost|type|ct/i.test(cols[1] || '')) return; // header
      const [phase, ctRaw, hrsRaw, costRaw, jobRaw, descRaw] = cols;
      if (!phase || !ctRaw) { errors.push(`Line ${idx + 1}: missing phase or cost type`); return; }
      let ct: number = parseInt(ctRaw, 10);
      if (!Number.isFinite(ct)) ct = ctByLabel[ctRaw.toLowerCase()];
      if (!ct || ct < 1 || ct > 6) { errors.push(`Line ${idx + 1}: cost type "${ctRaw}" not recognized`); return; }
      const est_hours = hrsRaw ? parseFloat(hrsRaw.replace(/[,$]/g, '')) || 0 : 0;
      const est_cost  = costRaw ? parseFloat(costRaw.replace(/[,$]/g, '')) || 0 : 0;
      out.push({
        phase, cost_type: ct, est_hours, est_cost,
        job: (jobRaw && jobRaw.length > 0) ? jobRaw : defaultJob,
        phase_description: descRaw || undefined,
      });
    });
    setPreview({ rows: out, errors });
  };

  const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.7rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.25rem' };
  const inputStyle: React.CSSProperties = { width: '100%', padding: '0.4rem 0.6rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem' };

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ backgroundColor: 'white', borderRadius: '12px', width: '90%', maxWidth: '900px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#1e293b' }}>Provisional Phase Codes</h2>
            <div style={{ marginTop: '0.25rem', fontSize: '0.78rem', color: '#64748b' }}>
              Use when Vista isn't set up yet. These rows are tagged provisional and reconcile to real codes when Vista data lands.
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', padding: '0 1.5rem' }}>
          {(['paste', 'single'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              style={{
                padding: '0.6rem 1rem', border: 'none', background: 'none',
                borderBottom: tab === t ? '2px solid #3b82f6' : '2px solid transparent',
                color: tab === t ? '#3b82f6' : '#64748b', fontWeight: 500,
                cursor: 'pointer', fontSize: '0.85rem'
              }}>
              {t === 'paste' ? 'Paste from Excel' : 'Add One'}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '1.25rem 1.5rem' }}>
          {tab === 'single' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>Phase Code *</label>
                <input style={inputStyle} value={form.phase}
                  onChange={e => setForm({ ...form, phase: e.target.value })}
                  placeholder="e.g. 1010-100" />
              </div>
              <div>
                <label style={labelStyle}>Cost Type *</label>
                <select style={inputStyle} value={form.cost_type}
                  onChange={e => setForm({ ...form, cost_type: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5, 6].map(ct => <option key={ct} value={ct}>{COST_TYPE_NAMES[ct]}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Job *</label>
                <input style={inputStyle} value={form.job}
                  onChange={e => setForm({ ...form, job: e.target.value })}
                  placeholder="Best-guess job number" />
              </div>
              <div style={{ gridColumn: 'span 3' }}>
                <label style={labelStyle}>Phase Description</label>
                <input style={inputStyle} value={form.phase_description || ''}
                  onChange={e => setForm({ ...form, phase_description: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>Est Hours</label>
                <input style={inputStyle} type="text" inputMode="decimal" placeholder="0" value={estHoursStr}
                  onChange={e => {
                    setEstHoursStr(e.target.value);
                    const v = parseFloat(e.target.value);
                    if (!isNaN(v)) setForm({ ...form, est_hours: v });
                  }} />
              </div>
              <div>
                <label style={labelStyle}>Est Cost</label>
                <input style={inputStyle} type="text" inputMode="decimal" placeholder="0" value={estCostStr}
                  onChange={e => {
                    setEstCostStr(e.target.value);
                    const v = parseFloat(e.target.value);
                    if (!isNaN(v)) setForm({ ...form, est_cost: v });
                  }} />
              </div>
              <div>
                <label style={labelStyle}>Notes</label>
                <input style={inputStyle} value={form.provisional_notes || ''}
                  onChange={e => setForm({ ...form, provisional_notes: e.target.value })} />
              </div>
              <div style={{ gridColumn: 'span 3', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => addOne.mutate(form)}
                  disabled={!form.phase.trim() || !form.job.trim() || addOne.isPending}
                  style={{
                    padding: '0.5rem 1.25rem', border: 'none', borderRadius: '6px',
                    backgroundColor: (!form.phase.trim() || !form.job.trim()) ? '#d1d5db' : '#3b82f6',
                    color: 'white', cursor: (!form.phase.trim() || !form.job.trim()) ? 'default' : 'pointer',
                    fontWeight: 500
                  }}>
                  {addOne.isPending ? 'Adding…' : 'Add Provisional Code'}
                </button>
              </div>
            </div>
          )}

          {tab === 'paste' && (
            <div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '0.5rem' }}>
                Paste TSV/CSV from Excel. Columns: <b>Phase, Cost Type, Est Hours, Est Cost, [Job], [Description]</b>.
                Cost Type accepts <code>1–6</code> or labels like <code>Labor</code>, <code>Material</code>, <code>Subs</code>.
                Job defaults to <code>{defaultJob || '(blank — set in your paste)'}</code>.
              </div>
              <textarea
                value={pasteText}
                onChange={e => { setPasteText(e.target.value); setPreview(null); }}
                placeholder={'1010-100\tLabor\t120\t8400\n1020-200\tMaterial\t0\t15000'}
                style={{ width: '100%', minHeight: '140px', padding: '0.6rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.82rem', fontFamily: 'monospace' }} />
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  onClick={() => parsePaste(pasteText)}
                  disabled={!pasteText.trim()}
                  style={{ padding: '0.4rem 0.9rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: pasteText.trim() ? 'pointer' : 'default', fontSize: '0.82rem' }}>
                  Preview
                </button>
                {preview && preview.rows.length > 0 && (
                  <button
                    onClick={() => addBulk.mutate(preview.rows)}
                    disabled={addBulk.isPending}
                    style={{ padding: '0.4rem 0.9rem', border: 'none', borderRadius: '6px', backgroundColor: '#3b82f6', color: 'white', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 500 }}>
                    {addBulk.isPending ? 'Importing…' : `Import ${preview.rows.length} row${preview.rows.length === 1 ? '' : 's'}`}
                  </button>
                )}
              </div>
              {preview && preview.errors.length > 0 && (
                <div style={{ marginTop: '0.75rem', padding: '0.5rem 0.75rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', fontSize: '0.78rem', color: '#991b1b' }}>
                  {preview.errors.map((e, i) => <div key={i}>{e}</div>)}
                </div>
              )}
              {preview && preview.rows.length > 0 && (
                <div style={{ marginTop: '0.75rem', maxHeight: '180px', overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc' }}>
                        <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Phase</th>
                        <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>CT</th>
                        <th style={{ textAlign: 'right', padding: '0.4rem 0.6rem' }}>Hrs</th>
                        <th style={{ textAlign: 'right', padding: '0.4rem 0.6rem' }}>Cost</th>
                        <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Job</th>
                        <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((r, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.3rem 0.6rem' }}>{r.phase}</td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>{COST_TYPE_NAMES[r.cost_type]}</td>
                          <td style={{ padding: '0.3rem 0.6rem', textAlign: 'right' }}>{r.est_hours}</td>
                          <td style={{ padding: '0.3rem 0.6rem', textAlign: 'right' }}>${(r.est_cost || 0).toLocaleString()}</td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>{r.job}</td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>{r.phase_description || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Existing provisional codes */}
          <div style={{ marginTop: '1.5rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', marginBottom: '0.5rem' }}>
              Existing Provisional Codes ({rows.length})
            </div>
            {isLoading ? (
              <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Loading…</div>
            ) : rows.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: '#94a3b8', fontStyle: 'italic' }}>None yet.</div>
            ) : (
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fefce8' }}>
                      <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Phase</th>
                      <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>CT</th>
                      <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Job</th>
                      <th style={{ textAlign: 'right', padding: '0.4rem 0.6rem' }}>Hrs</th>
                      <th style={{ textAlign: 'right', padding: '0.4rem 0.6rem' }}>Cost</th>
                      <th style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}>Description</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => {
                      const isEditing = editingId === r.id;
                      const cellInput: React.CSSProperties = { width: '100%', padding: '0.25rem 0.4rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.78rem', boxSizing: 'border-box' };
                      return (
                        <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9', backgroundColor: isEditing ? '#f8fafc' : undefined }}>
                          <td style={{ padding: '0.3rem 0.6rem' }}>
                            <span style={{ display: 'inline-block', padding: '0.05rem 0.4rem', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 600, marginRight: '0.4rem' }}>PROV</span>
                            {isEditing
                              ? <input style={cellInput} value={editDraft.phase ?? ''} onChange={e => setEditDraft(d => ({ ...d, phase: e.target.value }))} />
                              : r.phase}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>
                            {isEditing
                              ? <select style={cellInput} value={editDraft.cost_type ?? r.cost_type} onChange={e => setEditDraft(d => ({ ...d, cost_type: Number(e.target.value) }))}>
                                  {[1, 2, 3, 4, 5, 6].map(ct => <option key={ct} value={ct}>{COST_TYPE_NAMES[ct]}</option>)}
                                </select>
                              : COST_TYPE_NAMES[r.cost_type]}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>
                            {isEditing
                              ? <input style={cellInput} value={editDraft.job ?? ''} onChange={e => setEditDraft(d => ({ ...d, job: e.target.value }))} />
                              : r.job}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem', textAlign: 'right' }}>
                            {isEditing
                              ? <input type="text" inputMode="decimal" style={{ ...cellInput, textAlign: 'right' }} value={modalEditHoursStr} onChange={e => { setModalEditHoursStr(e.target.value); const v = parseFloat(e.target.value); if (!isNaN(v)) setEditDraft(d => ({ ...d, est_hours: v })); }} />
                              : Number(r.est_hours).toLocaleString()}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem', textAlign: 'right' }}>
                            {isEditing
                              ? <input type="text" inputMode="decimal" style={{ ...cellInput, textAlign: 'right' }} value={modalEditCostStr} onChange={e => { setModalEditCostStr(e.target.value); const v = parseFloat(e.target.value); if (!isNaN(v)) setEditDraft(d => ({ ...d, est_cost: v })); }} />
                              : `$${Number(r.est_cost).toLocaleString()}`}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem' }}>
                            {isEditing
                              ? <input style={cellInput} value={editDraft.phase_description ?? ''} onChange={e => setEditDraft(d => ({ ...d, phase_description: e.target.value }))} />
                              : (r.phase_description || '')}
                          </td>
                          <td style={{ padding: '0.3rem 0.6rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {isEditing ? (
                              <>
                                <button
                                  onClick={() => {
                                    if (!editDraft.phase?.trim() || !editDraft.job?.trim()) {
                                      toast.error('Phase and Job are required');
                                      return;
                                    }
                                    updateOne.mutate({ id: r.id, data: editDraft });
                                  }}
                                  disabled={updateOne.isPending}
                                  style={{ padding: '0.2rem 0.5rem', border: 'none', borderRadius: '4px', backgroundColor: '#3b82f6', color: 'white', cursor: 'pointer', fontSize: '0.72rem', marginRight: '0.25rem' }}>
                                  Save
                                </button>
                                <button onClick={cancelEdit}
                                  style={{ padding: '0.2rem 0.5rem', border: '1px solid #e2e8f0', borderRadius: '4px', backgroundColor: 'white', cursor: 'pointer', fontSize: '0.72rem' }}>
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button onClick={() => startEdit(r)}
                                  style={{ padding: '0.2rem 0.5rem', border: '1px solid #e2e8f0', borderRadius: '4px', backgroundColor: 'white', color: '#1e293b', cursor: 'pointer', fontSize: '0.72rem', marginRight: '0.25rem' }}>
                                  Edit
                                </button>
                                <button
                                  onClick={async () => {
                                    const ok = await confirm({ title: `Delete ${r.phase}?`, message: 'Provisional codes referenced by schedule items must be unlinked first.', danger: true });
                                    if (ok) delOne.mutate(r.id);
                                  }}
                                  style={{ padding: '0.2rem 0.5rem', border: '1px solid #fecaca', borderRadius: '4px', backgroundColor: 'white', color: '#991b1b', cursor: 'pointer', fontSize: '0.72rem' }}>
                                  Delete
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '0.5rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: 'pointer' }}>Done</button>
        </div>
      </div>
    </div>
  );
};

// ===== RECONCILIATION REVIEW DIALOG =====
// Surfaces deltas between PM-typed provisional values and Vista's incoming
// numbers after an import. Per row: Accept (provisional flag flips off,
// Vista values win) or Reject (vp_phase_codes rolled back to snapshot).
const ReconciliationDialog: React.FC<{
  projectId: number;
  rows: PendingReconciliation[];
  onClose: () => void;
}> = ({ projectId, rows, onClose }) => {
  const queryClient = useQueryClient();
  const { toast, confirm } = useTitanFeedback();
  const [busyId, setBusyId] = useState<number | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pendingReconciliations', projectId] });
    queryClient.invalidateQueries({ queryKey: ['reconciliationCount', projectId] });
    queryClient.invalidateQueries({ queryKey: ['phaseCodes', projectId] });
    queryClient.invalidateQueries({ queryKey: ['provisionalPhaseCodes', projectId] });
    queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
  };

  const handleAccept = async (r: PendingReconciliation) => {
    setBusyId(r.id);
    try {
      await phaseScheduleApi.acceptReconciliation(r.id);
      invalidate();
      toast.success(`Accepted Vista values for ${r.phase}`);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Accept failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (r: PendingReconciliation) => {
    const ok = await confirm({
      title: `Reject Vista update for ${r.phase}?`,
      message: 'Phase code values roll back to what you originally typed. The row stays provisional and will surface again on the next Vista import.',
      confirmText: 'Reject',
      danger: true,
    });
    if (!ok) return;
    setBusyId(r.id);
    try {
      await phaseScheduleApi.rejectReconciliation(r.id);
      invalidate();
      toast.success(`Reverted to your provisional values for ${r.phase}`);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Reject failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptAll = async () => {
    const ok = await confirm({
      title: `Accept all ${rows.length} Vista updates?`,
      message: 'Each provisional row will adopt Vista’s incoming values and lose its PROV flag.',
      confirmText: 'Accept All',
    });
    if (!ok) return;
    for (const r of rows) {
      try {
        await phaseScheduleApi.acceptReconciliation(r.id);
      } catch {
        // continue; failed ones stay pending
      }
    }
    invalidate();
    toast.success('Accepted all reconciliations');
  };

  const diffCell = (label: string, before: any, after: any, isCurrency = false) => {
    const b = parseNum(before);
    const a = parseNum(after);
    const numeric = typeof before === 'number' || typeof after === 'number' || isCurrency;
    const changed = numeric ? Math.abs(b - a) > 0.005 : String(before ?? '') !== String(after ?? '');
    const fmtVal = (v: any) => {
      if (v === null || v === undefined || v === '') return '—';
      if (isCurrency) return fmt(parseNum(v));
      if (numeric) return parseNum(v).toLocaleString();
      return String(v);
    };
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 12px 1fr', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', padding: '0.2rem 0' }}>
        <span style={{ color: '#64748b' }}>{label}</span>
        <span style={{ color: changed ? '#991b1b' : '#1e293b', textDecoration: changed ? 'line-through' : 'none' }}>{fmtVal(before)}</span>
        <span style={{ color: '#94a3b8' }}>{changed ? '→' : ''}</span>
        <span style={{ color: changed ? '#15803d' : '#1e293b', fontWeight: changed ? 600 : 400 }}>{fmtVal(after)}</span>
      </div>
    );
  };

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ backgroundColor: 'white', borderRadius: '12px', width: '92%', maxWidth: '1000px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#1e293b' }}>Review Vista Updates</h2>
            <div style={{ marginTop: '0.25rem', fontSize: '0.78rem', color: '#64748b' }}>
              Vista landed data on {rows.length} provisional code{rows.length === 1 ? '' : 's'}. Per row: <b>Accept</b> to adopt Vista’s values (PROV flag clears), or <b>Reject</b> to roll back to what you typed.
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '1rem 1.5rem' }}>
          {rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No pending reconciliations.</div>
          ) : rows.map(r => (
            <div key={r.id} style={{ marginBottom: '1rem', padding: '0.75rem 1rem', border: '1px solid #fde68a', backgroundColor: '#fefce8', borderRadius: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ display: 'inline-block', padding: '0.05rem 0.4rem', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 700 }}>PROV</span>
                  <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>{r.phase} · {COST_TYPE_NAMES[r.cost_type]} · Job {r.job}</span>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button onClick={() => handleReject(r)} disabled={busyId === r.id}
                    style={{ padding: '0.3rem 0.8rem', border: '1px solid #fecaca', borderRadius: '6px', backgroundColor: 'white', color: '#991b1b', cursor: busyId === r.id ? 'default' : 'pointer', fontSize: '0.78rem' }}>
                    Reject
                  </button>
                  <button onClick={() => handleAccept(r)} disabled={busyId === r.id}
                    style={{ padding: '0.3rem 0.8rem', border: 'none', borderRadius: '6px', backgroundColor: '#3b82f6', color: 'white', cursor: busyId === r.id ? 'default' : 'pointer', fontSize: '0.78rem', fontWeight: 500 }}>
                    {busyId === r.id ? 'Working…' : 'Accept'}
                  </button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 12px 1fr', columnGap: '0.4rem', fontSize: '0.7rem', color: '#64748b', padding: '0.15rem 0', borderBottom: '1px solid #fde68a', marginBottom: '0.2rem' }}>
                <span />
                <span style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>Your value (snapshot)</span>
                <span />
                <span style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>Vista incoming</span>
              </div>
              {diffCell('Description', r.snapshot.phase_description, r.phase_description)}
              {diffCell('Est Hours', r.snapshot.est_hours, r.est_hours)}
              {diffCell('Est Cost', r.snapshot.est_cost, r.est_cost, true)}
              {diffCell('JTD Hours', r.snapshot.jtd_hours, r.jtd_hours)}
              {diffCell('JTD Cost', r.snapshot.jtd_cost, r.jtd_cost, true)}
              {diffCell('Projected', r.snapshot.projected_cost, r.projected_cost, true)}
              {diffCell('Committed', r.snapshot.committed_cost, r.committed_cost, true)}
            </div>
          ))}
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button onClick={handleAcceptAll} disabled={rows.length === 0}
            style={{ padding: '0.5rem 1rem', border: '1px solid #3b82f6', borderRadius: '6px', backgroundColor: 'white', color: '#3b82f6', cursor: rows.length === 0 ? 'default' : 'pointer', fontSize: '0.85rem' }}>
            Accept All ({rows.length})
          </button>
          <button onClick={onClose} style={{ padding: '0.5rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: 'pointer' }}>Done</button>
        </div>
      </div>
    </div>
  );
};

// ===== EDIT ITEM PANEL (for advanced: manual values, delete) =====
const EditItemPanel: React.FC<{
  item: PhaseScheduleItem;
  months: Date[];
  projectId: number;
  provisionalCodes: ProvisionalPhaseCode[];
  onSave: (id: number, data: Partial<PhaseScheduleItem>) => void;
  onDelete: (id: number) => void;
  onClose: () => void;
}> = ({ item, months, projectId, provisionalCodes, onSave, onDelete, onClose }) => {
  const { confirm, toast } = useTitanFeedback();
  const queryClient = useQueryClient();

  const matchedProvisional = useMemo(
    () => provisionalCodes.filter(pc => item.phase_code_ids?.includes(pc.id)),
    [provisionalCodes, item.phase_code_ids]
  );
  const [provDrafts, setProvDrafts] = useState<Record<number, { est_hours: number; est_cost: number; phase: string; phase_description: string; _hoursStr?: string; _costStr?: string }>>(
    () => Object.fromEntries(
      matchedProvisional.map(pc => [pc.id, {
        est_hours: Number(pc.est_hours) || 0,
        est_cost: Number(pc.est_cost) || 0,
        phase: pc.phase,
        phase_description: pc.phase_description || '',
      }])
    )
  );
  const [name, setName] = useState(item.name);
  const [startDate, setStartDate] = useState(fmtDate(item.start_date));
  const [endDate, setEndDate] = useState(fmtDate(item.end_date));
  const dateLocked = (item.linked_resolved_count || 0) > 0;
  const [contour, setContour] = useState<ContourType>((item.contour_type || 'flat') as ContourType);
  const [useManual, setUseManual] = useState(item.use_manual_values || false);
  const [manualValues, setManualValues] = useState<Record<string, number>>(item.manual_monthly_values || {});
  const [quantity, setQuantity] = useState<string>(item.quantity?.toString() || '');
  const [uom, setUom] = useState(item.quantity_uom || '');
  const [qtyInstalled, setQtyInstalled] = useState<string>(item.quantity_installed?.toString() || '0');
  const [useManualQty, setUseManualQty] = useState(item.use_manual_qty_values || false);
  const [manualQty, setManualQty] = useState<Record<string, number>>(item.manual_monthly_qty || {});

  const handleSave = async () => {
    // First commit any changes to underlying provisional phase codes (so the
    // schedule item's recomputed totals reflect the new estimates on next read).
    const provUpdates = matchedProvisional
      .map(pc => {
        const d = provDrafts[pc.id];
        if (!d) return null;
        const changed: Partial<ProvisionalPhaseCodeInput> = {};
        if (d.est_hours !== Number(pc.est_hours)) changed.est_hours = d.est_hours;
        if (d.est_cost !== Number(pc.est_cost)) changed.est_cost = d.est_cost;
        if (d.phase !== pc.phase) changed.phase = d.phase;
        if (d.phase_description !== (pc.phase_description || '')) changed.phase_description = d.phase_description;
        return Object.keys(changed).length > 0 ? { id: pc.id, data: changed } : null;
      })
      .filter((x): x is { id: number; data: Partial<ProvisionalPhaseCodeInput> } => x !== null);

    if (provUpdates.length > 0) {
      try {
        await Promise.all(provUpdates.map(u => phaseScheduleApi.updateProvisional(u.id, u.data)));
        queryClient.invalidateQueries({ queryKey: ['provisionalPhaseCodes', projectId] });
        queryClient.invalidateQueries({ queryKey: ['phaseCodes', projectId] });
      } catch (e: any) {
        toast.error(e?.response?.data?.error || 'Failed to update provisional code');
        return;
      }
    }

    const payload: any = {
      name,
      contour_type: contour,
      use_manual_values: useManual,
      manual_monthly_values: useManual ? manualValues : null,
      quantity: quantity ? parseFloat(quantity) : null,
      quantity_uom: uom || null,
      quantity_installed: parseFloat(qtyInstalled) || 0,
      use_manual_qty_values: useManualQty,
      manual_monthly_qty: useManualQty ? manualQty : null,
    };
    if (!dateLocked) {
      payload.start_date = startDate || null;
      payload.end_date = endDate || null;
    }
    onSave(item.id, payload);
  };

  const itemMonths = useMemo(() => {
    if (!startDate || !endDate) return [];
    return generateMonths(startOfMonth(ymdToDate(startDate)!), startOfMonth(ymdToDate(endDate)!));
  }, [startDate, endDate]);

  return (
    <div style={{ position: 'fixed', right: 0, top: 0, bottom: 0, width: '420px', backgroundColor: 'white', boxShadow: '-4px 0 20px rgba(0,0,0,0.15)', zIndex: 999, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: '1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', color: '#1e293b' }}>Edit Schedule Item</h3>
        <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '1.25rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.25rem' }}>Name</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)} style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem', boxSizing: 'border-box' }} />
        </div>

        <div style={{ marginBottom: '1rem', padding: '0.5rem 0.75rem', backgroundColor: dateLocked ? '#ecfeff' : '#f8fafc', borderRadius: 6, border: `1px solid ${dateLocked ? '#a5f3fc' : '#e2e8f0'}` }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e293b' }}>
              {dateLocked ? '🔗 GC-Linked Activities' : 'GC Schedule Link'}
            </label>
          </div>
          <PhaseGCLinkChips item={item} projectId={projectId} />
          {dateLocked && (
            <div style={{ fontSize: '0.65rem', color: '#0e7490', marginTop: 4 }}>
              Dates below are driven by the linked GC activities — unlink to edit manually.
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.25rem' }}>Start Date</label>
            <input type="date" value={dateLocked ? fmtDate(item.start_date) : startDate} onChange={e => setStartDate(e.target.value)} disabled={dateLocked}
              style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem', boxSizing: 'border-box', background: dateLocked ? '#f1f5f9' : undefined, color: dateLocked ? '#475569' : undefined }} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.25rem' }}>End Date</label>
            <input type="date" value={dateLocked ? fmtDate(item.end_date) : endDate} onChange={e => setEndDate(e.target.value)} disabled={dateLocked}
              style={{ width: '100%', padding: '0.5rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.875rem', boxSizing: 'border-box', background: dateLocked ? '#f1f5f9' : undefined, color: dateLocked ? '#475569' : undefined }} />
          </div>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.25rem' }}>Work Contour</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
            {contourOptions.map(opt => (
              <button key={opt.value} onClick={() => setContour(opt.value)}
                style={{
                  padding: '0.3rem 0.5rem', border: contour === opt.value ? '2px solid #3b82f6' : '1px solid #e2e8f0',
                  borderRadius: '6px', backgroundColor: contour === opt.value ? '#eff6ff' : 'white',
                  cursor: 'pointer', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.2rem'
                }}>
                <ContourVisual contour={opt.value} /> {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '1rem', padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.5rem' }}>Cost Summary</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.8rem' }}>
            <div>Est Cost: <strong>{fmt(parseNum(item.total_est_cost))}</strong></div>
            <div>JTD Cost: <strong>{fmt(parseNum(item.total_jtd_cost))}</strong></div>
            <div>Remaining: <strong>{fmt(parseNum(item.total_est_cost) - parseNum(item.total_jtd_cost))}</strong></div>
            <div>Est Hours: <strong>{parseNum(item.total_est_hours).toLocaleString()}</strong></div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', fontSize: '0.75rem' }}>
            {item.cost_types?.map(ct => (
              <span key={ct} style={{ padding: '0.15rem 0.5rem', borderRadius: '10px', backgroundColor: COST_TYPE_COLORS[ct] + '20', color: COST_TYPE_COLORS[ct], fontWeight: 500 }}>
                {COST_TYPE_NAMES[ct]}
              </span>
            ))}
          </div>
        </div>

        {matchedProvisional.length > 0 && (
          <div style={{ marginBottom: '1rem', padding: '0.75rem', backgroundColor: '#fefce8', borderRadius: '8px', border: '1px solid #fde68a' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.5rem' }}>
              <span style={{ display: 'inline-block', padding: '0.05rem 0.4rem', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 700 }}>PROV</span>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#854d0e' }}>Provisional Phase Code{matchedProvisional.length > 1 ? 's' : ''}</span>
            </div>
            <div style={{ fontSize: '0.7rem', color: '#854d0e', marginBottom: '0.5rem' }}>
              Manually-entered code — edit the estimate below. Reconciled to Vista when real data lands.
            </div>
            {matchedProvisional.map(pc => {
              const draft = provDrafts[pc.id] || { est_hours: Number(pc.est_hours) || 0, est_cost: Number(pc.est_cost) || 0, phase: pc.phase, phase_description: pc.phase_description || '', _hoursStr: undefined as string | undefined, _costStr: undefined as string | undefined };
              const setDraft = (patch: Partial<typeof draft>) =>
                setProvDrafts(prev => ({ ...prev, [pc.id]: { ...draft, ...patch } }));
              const hoursDisplay = draft._hoursStr !== undefined ? draft._hoursStr : (draft.est_hours !== 0 ? String(draft.est_hours) : '');
              const costDisplay = draft._costStr !== undefined ? draft._costStr : (draft.est_cost ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(draft.est_cost) : '');
              return (
                <div key={pc.id} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={{ fontSize: '0.65rem', color: '#854d0e', display: 'block', marginBottom: '0.15rem' }}>Phase Code</label>
                    <input type="text" value={draft.phase}
                      onChange={e => setDraft({ phase: e.target.value })}
                      style={{ width: '100%', padding: '0.35rem 0.5rem', border: '1px solid #fde68a', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box', backgroundColor: 'white' }} />
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={{ fontSize: '0.65rem', color: '#854d0e', display: 'block', marginBottom: '0.15rem' }}>Description</label>
                    <input type="text" value={draft.phase_description}
                      onChange={e => setDraft({ phase_description: e.target.value })}
                      style={{ width: '100%', padding: '0.35rem 0.5rem', border: '1px solid #fde68a', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box', backgroundColor: 'white' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.65rem', color: '#854d0e', display: 'block', marginBottom: '0.15rem' }}>Est Hours</label>
                    <input type="text" inputMode="decimal" value={hoursDisplay}
                      onChange={e => { setDraft({ _hoursStr: e.target.value, est_hours: isNaN(parseFloat(e.target.value)) ? draft.est_hours : parseFloat(e.target.value) }); }}
                      placeholder="0"
                      style={{ width: '100%', padding: '0.35rem 0.5rem', border: '1px solid #fde68a', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box', backgroundColor: 'white', textAlign: 'right' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.65rem', color: '#854d0e', display: 'block', marginBottom: '0.15rem' }}>Est Cost</label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: '#854d0e', fontSize: '0.8rem', pointerEvents: 'none' }}>$</span>
                      <input type="text" inputMode="decimal" value={costDisplay}
                        onChange={e => { const v = parseFloat(e.target.value); setDraft({ _costStr: e.target.value, est_cost: isNaN(v) ? draft.est_cost : v }); }}
                        placeholder="0"
                        style={{ width: '100%', padding: '0.35rem 0.5rem 0.35rem 1.1rem', border: '1px solid #fde68a', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box', backgroundColor: 'white', textAlign: 'right' }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ marginBottom: '1rem', padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.5rem' }}>Quantity Tracking</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
            <div>
              <label style={{ fontSize: '0.7rem', color: '#64748b' }}>Quantity</label>
              <input type="number" value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="0" style={{ width: '100%', padding: '0.4rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box' }} />
            </div>
            <div>
              <label style={{ fontSize: '0.7rem', color: '#64748b' }}>UOM</label>
              <select value={uom} onChange={e => setUom(e.target.value)} style={{ width: '100%', padding: '0.4rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box' }}>
                <option value="">-</option>
                {UOM_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: '0.7rem', color: '#64748b' }}>Installed</label>
              <input type="number" value={qtyInstalled} onChange={e => setQtyInstalled(e.target.value)} placeholder="0" style={{ width: '100%', padding: '0.4rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box' }} />
            </div>
          </div>
        </div>

        {/* Manual monthly cost values */}
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer', marginBottom: '0.5rem' }}>
            <input type="checkbox" checked={useManual} onChange={e => setUseManual(e.target.checked)} />
            Manual Monthly Cost Values
          </label>
          {useManual && itemMonths.length > 0 && (() => {
            const budget = Math.max(parseNum(item.total_projected_cost), parseNum(item.total_est_cost)) - parseNum(item.total_jtd_cost);
            const allocated = itemMonths.reduce((s, m) => s + (manualValues[format(m, 'yyyy-MM')] || 0), 0);
            const remaining = budget - allocated;
            const over = remaining < -0.005;
            return (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', padding: '0.45rem 0.75rem', backgroundColor: over ? '#fef2f2' : '#f8fafc', border: `1px solid ${over ? '#fecaca' : '#e2e8f0'}`, borderRadius: '6px', marginBottom: '0.4rem', fontSize: '0.75rem' }}>
                  <span><span style={{ color: '#64748b' }}>Budget:</span> <b>{fmt(budget)}</b></span>
                  <span><span style={{ color: '#64748b' }}>Allocated:</span> <b style={{ color: over ? '#991b1b' : '#1e293b' }}>{fmt(allocated)}</b></span>
                  <span><span style={{ color: '#64748b' }}>Remaining:</span> <b style={{ color: over ? '#991b1b' : remaining > 0.005 ? '#15803d' : '#1e293b' }}>{fmt(remaining)}</b></span>
                </div>
                {over && (
                  <div style={{ padding: '0.35rem 0.75rem', backgroundColor: '#fef2f2', color: '#991b1b', borderRadius: '4px', fontSize: '0.72rem', marginBottom: '0.4rem' }}>
                    Allocated exceeds budget by {fmt(-remaining)}.
                  </div>
                )}
                <div style={{ maxHeight: '200px', overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                  {itemMonths.map(m => {
                    const key = format(m, 'yyyy-MM');
                    const v = manualValues[key];
                    const display = v ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v) : '';
                    return (
                      <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ fontSize: '0.8rem', width: '70px' }}>{format(m, 'MMM yyyy')}</span>
                        <div style={{ flex: 1, position: 'relative' }}>
                          <span style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b', fontSize: '0.8rem', pointerEvents: 'none' }}>$</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={display}
                            onChange={e => {
                              const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                              const parts = cleaned.split('.');
                              const normalized = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
                              const n = parseFloat(normalized) || 0;
                              setManualValues({ ...manualValues, [key]: n });
                            }}
                            placeholder="0"
                            style={{ width: '100%', padding: '0.3rem 0.5rem 0.3rem 1.1rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.8rem', boxSizing: 'border-box', textAlign: 'right' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
          {useManual && itemMonths.length === 0 && (
            <div style={{ padding: '0.5rem 0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', fontSize: '0.78rem', color: '#854d0e' }}>
              Set <b>Start Date</b> and <b>End Date</b> above to choose which months to enter values for.
            </div>
          )}
        </div>

        {/* Manual monthly quantity values */}
        {quantity && (
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer', marginBottom: '0.5rem' }}>
              <input type="checkbox" checked={useManualQty} onChange={e => setUseManualQty(e.target.checked)} />
              Manual Monthly Quantity Values
            </label>
            {useManualQty && itemMonths.length === 0 && (
              <div style={{ padding: '0.5rem 0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', fontSize: '0.78rem', color: '#854d0e' }}>
                Set <b>Start Date</b> and <b>End Date</b> above to choose which months to enter quantities for.
              </div>
            )}
            {useManualQty && itemMonths.length > 0 && (
              <div style={{ maxHeight: '200px', overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                {itemMonths.map(m => {
                  const key = format(m, 'yyyy-MM');
                  return (
                    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.75rem', borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ fontSize: '0.8rem', width: '70px' }}>{format(m, 'MMM yyyy')}</span>
                      <input type="number" value={manualQty[key] || ''} onChange={e => setManualQty({ ...manualQty, [key]: parseFloat(e.target.value) || 0 })}
                        placeholder="0" style={{ flex: 1, padding: '0.3rem', border: '1px solid #e2e8f0', borderRadius: '4px', fontSize: '0.8rem' }} />
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{uom}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hide / Restore toggle */}
      {(() => {
        const isQtyDriven = new Set(['EA', 'LS', 'LF']).has((item.quantity_uom || '').toUpperCase());
        const estQ = parseNum(item.quantity); const jtdQ = parseNum(item.quantity_installed);
        const pct = isQtyDriven && estQ > 0 ? Math.round(jtdQ / estQ * 100) : parseNum(item.percent_complete);
        const jtdC = parseNum(item.total_jtd_cost); const estC = parseNum(item.total_est_cost);
        const proj = pct > 0 ? Math.max(jtdC / (pct / 100), jtdC) : jtdC > estC ? jtdC : estC;
        const remCostPanel = Math.max(0, proj - jtdC);
        const isHidden = item.is_active === false;
        const canHide = remCostPanel < 1;
        return (
          <div style={{ padding: '0.75rem 1.25rem', borderTop: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
            {isHidden ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>This item is hidden from all views.</span>
                <button onClick={() => onSave(item.id, { is_active: true } as any)}
                  style={{ padding: '0.3rem 0.75rem', border: '1px solid #3b82f6', borderRadius: '4px', backgroundColor: '#eff6ff', color: '#3b82f6', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 500 }}>
                  Restore (Show)
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button onClick={() => { if (canHide) onSave(item.id, { is_active: false } as any); }}
                  disabled={!canHide}
                  title={canHide ? undefined : 'Cannot hide — this item has remaining projected cost. Close it out in Vista or verify % complete first.'}
                  style={{ padding: '0.3rem 0.75rem', border: '1px solid #9ca3af', borderRadius: '4px', backgroundColor: canHide ? '#f9fafb' : '#f3f4f6', color: canHide ? '#374151' : '#d1d5db', cursor: canHide ? 'pointer' : 'not-allowed', fontSize: '0.78rem', fontWeight: 500 }}>
                  Hide from Views
                </button>
                {!canHide && (
                  <span style={{ fontSize: '0.68rem', color: '#9ca3af' }}>Has remaining cost — cannot hide</span>
                )}
              </div>
            )}
          </div>
        );
      })()}
      <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
        <button onClick={async () => { const ok = await confirm({ message: 'Delete this schedule item?', danger: true }); if (ok) onDelete(item.id); }}
          style={{ padding: '0.5rem 1rem', border: '1px solid #fca5a5', borderRadius: '6px', backgroundColor: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: '0.85rem' }}>
          Delete
        </button>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={onClose} style={{ padding: '0.5rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: 'white', cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleSave} style={{ padding: '0.5rem 1.25rem', border: 'none', borderRadius: '6px', backgroundColor: '#3b82f6', color: 'white', cursor: 'pointer', fontWeight: 500 }}>Save</button>
        </div>
      </div>
    </div>
  );
};

// ===== GANTT VIEW =====
const GanttView: React.FC<{
  items: PhaseScheduleItem[];
  allItems: PhaseScheduleItem[];
  months: Date[];
  projectId: number;
  onUpdate: (id: number, data: Partial<PhaseScheduleItem>) => void;
  onEdit: (item: PhaseScheduleItem) => void;
  costTypeGroups: CostTypeGroup[];
  collapsedGroups: Set<number>;
  onToggleGroup: (costType: number) => void;
  selectedItems: Set<number>;
  onToggleItem: (itemId: number) => void;
  onToggleGroupSelection: (costType: number) => void;
  onToggleAll: () => void;
  filterText: string;
  onFilterChange: (text: string) => void;
  sortDir: 'none' | 'asc' | 'desc';
  onSortChange: () => void;
  ctFilter: Set<number>;
  onCtFilterToggle: (ct: number) => void;
  onCtFilterClear: () => void;
  availablePrefixes: string[];
  prefixFilter: Set<string>;
  onPrefixFilterToggle: (prefix: string) => void;
  onPrefixFilterClear: () => void;
}> = ({ items, allItems, months, projectId, onUpdate, onEdit, costTypeGroups, collapsedGroups, onToggleGroup, selectedItems, onToggleItem, onToggleGroupSelection, onToggleAll, filterText, onFilterChange, sortDir, onSortChange, ctFilter, onCtFilterToggle, onCtFilterClear, availablePrefixes, prefixFilter, onPrefixFilterToggle, onPrefixFilterClear }) => {
  const ganttRef = useRef<HTMLDivElement>(null);
  type GanttZoom = 'week' | 'month' | 'quarter' | 'year';
  const [ganttZoom, setGanttZoom] = useState<GanttZoom>('month');
  const colWidth = ganttZoom === 'week' ? 80 : ganttZoom === 'month' ? 80 : ganttZoom === 'quarter' ? 120 : 150;
  const rowHeight = 28;

  // Derived period array from months prop based on zoom level
  const ganttPeriods = useMemo(() => {
    if (!months.length) return months;
    const first = months[0];
    const last = months[months.length - 1];
    if (ganttZoom === 'month') return months;
    if (ganttZoom === 'quarter') {
      const periods: Date[] = [];
      let cur = new Date(first.getFullYear(), Math.floor(first.getMonth() / 3) * 3, 1);
      const endQ = new Date(last.getFullYear(), Math.floor(last.getMonth() / 3) * 3 + 3, 1);
      while (cur < endQ) { periods.push(new Date(cur)); cur = addMonths(cur, 3); }
      return periods;
    }
    if (ganttZoom === 'year') {
      const periods: Date[] = [];
      let cur = new Date(first.getFullYear(), 0, 1);
      while (cur.getFullYear() <= last.getFullYear()) { periods.push(new Date(cur)); cur = addMonths(cur, 12); }
      return periods;
    }
    // week: Mondays covering the range
    const periods: Date[] = [];
    let cur = new Date(first);
    cur.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
    const endW = addMonths(last, 1);
    while (cur <= endW) { periods.push(new Date(cur)); cur = addDays(cur, 7); }
    return periods;
  }, [months, ganttZoom]);

  const periodLabel = (d: Date): string => {
    if (ganttZoom === 'week') return format(d, 'M/d');
    if (ganttZoom === 'month') return format(d, 'MMM yy');
    if (ganttZoom === 'quarter') return `Q${Math.floor(d.getMonth() / 3) + 1} ${format(d, 'yy')}`;
    return format(d, 'yyyy');
  };
  const [leftPanelWidth, setLeftPanelWidth] = useState(() => {
    try { const saved = localStorage.getItem('phaseSchedule_ganttPanelW'); return saved ? parseInt(saved) : 670; }
    catch { return 670; }
  });
  useEffect(() => { localStorage.setItem('phaseSchedule_ganttPanelW', String(leftPanelWidth)); }, [leftPanelWidth]);
  const draggingRef = useRef<{ startX: number; startW: number } | null>(null);
  const today = startOfDay(new Date());

  // Gantt column widths (persisted to localStorage)
  const ganttColDefaults = { sel: 28, rowNum: 32, gcLink: 120, phase: 220, ct: 32, estHrs: 56, estCost: 78, start: 90, end: 90, dur: 44, pred: 44, contour: 62 };
  const [ganttCols, setGanttCols] = useState<typeof ganttColDefaults>(() => {
    try {
      const saved = localStorage.getItem('phaseSchedule_ganttCols');
      if (!saved) return ganttColDefaults;
      const parsed = JSON.parse(saved);
      if (!localStorage.getItem('phaseSchedule_gantt_gcLink_reset')) {
        delete parsed.gcLink;
        localStorage.setItem('phaseSchedule_gantt_gcLink_reset', '1');
      }
      return { ...ganttColDefaults, ...parsed };
    }
    catch { return ganttColDefaults; }
  });
  const ganttColsRef = useRef(ganttCols);
  useEffect(() => { localStorage.setItem('phaseSchedule_ganttCols', JSON.stringify(ganttCols)); }, [ganttCols]);
  const colResizeRef = useRef<{ col: string; startX: number; startW: number } | null>(null);

  // Bar drag-to-move state
  const barDragRef = useRef<{
    itemId: number;
    startMouseX: number;
    originalBarLeft: number;
    originalStartDate: Date;
    originalEndDate: Date;
    durationDays: number;
    dragStarted: boolean;
  } | null>(null);
  const dragOccurredRef = useRef(false);
  const [barDragOffset, setBarDragOffset] = useState<{ itemId: number; deltaX: number } | null>(null);

  // Bar resize state (drag left/right edge to change start/end date)
  const barResizeRef = useRef<{
    itemId: number;
    edge: 'left' | 'right';
    startMouseX: number;
    originalBarLeft: number;
    originalBarWidth: number;
    originalStartDate: Date;
    originalEndDate: Date;
    dragStarted: boolean;
  } | null>(null);
  const [barResizeOffset, setBarResizeOffset] = useState<{ itemId: number; edge: 'left' | 'right'; deltaX: number } | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // Hidden columns state
  const [ganttHiddenCols, setGanttHiddenCols] = useState<Set<string>>(new Set());
  const [ganttContextMenu, setGanttContextMenu] = useState<{ x: number; y: number; key: string; label: string } | null>(null);
  const [showGanttChooser, setShowGanttChooser] = useState(false);
  const gh = (col: string) => ganttHiddenCols.has(col); // shorthand for hidden check

  const toggleGanttCol = (key: string) => {
    setGanttHiddenCols(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const ganttHeaderContextMenu = (e: React.MouseEvent, key: string, label: string) => {
    const def = GANTT_COLUMN_DEFS.find(c => c.key === key);
    if (!def?.hideable) return;
    e.preventDefault();
    setGanttContextMenu({ x: e.clientX, y: e.clientY, key, label });
  };

  // Column resize + panel resize + bar drag in one handler
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingRef.current) {
        const diff = e.clientX - draggingRef.current.startX;
        setLeftPanelWidth(Math.max(200, Math.min(1600, draggingRef.current.startW + diff)));
      }
      if (colResizeRef.current) {
        const r = colResizeRef.current;
        const diff = e.clientX - r.startX;
        const newW = Math.max(28, r.startW + diff);
        const actualDiff = newW - ((ganttColsRef.current as any)[r.col] || r.startW);
        setGanttCols(prev => {
          ganttColsRef.current = { ...prev, [r.col]: newW };
          return ganttColsRef.current;
        });
        if (actualDiff !== 0) setLeftPanelWidth(prev => Math.max(200, prev + actualDiff));
      }
      if (barDragRef.current) {
        const drag = barDragRef.current;
        const deltaX = e.clientX - drag.startMouseX;
        if (!drag.dragStarted) {
          if (Math.abs(deltaX) < 4) return;
          drag.dragStarted = true;
          document.body.style.cursor = 'grabbing';
          document.body.style.userSelect = 'none';
        }
        setBarDragOffset({ itemId: drag.itemId, deltaX });
      }
      if (barResizeRef.current) {
        const r = barResizeRef.current;
        const deltaX = e.clientX - r.startMouseX;
        if (!r.dragStarted) {
          if (Math.abs(deltaX) < 4) return;
          r.dragStarted = true;
          document.body.style.cursor = r.edge === 'right' ? 'e-resize' : 'w-resize';
          document.body.style.userSelect = 'none';
        }
        setBarResizeOffset({ itemId: r.itemId, edge: r.edge, deltaX });
      }
    };
    const onUp = (e: MouseEvent) => {
      if (barDragRef.current && barDragRef.current.dragStarted) {
        const drag = barDragRef.current;
        const deltaX = e.clientX - drag.startMouseX;
        const newBarLeft = drag.originalBarLeft + deltaX;
        const newStartDate = xToDateRef.current(newBarLeft);
        const newEndDate = addDays(newStartDate, drag.durationDays);
        onUpdateRef.current(drag.itemId, {
          start_date: format(newStartDate, 'yyyy-MM-dd'),
          end_date: format(newEndDate, 'yyyy-MM-dd'),
        } as any);
        dragOccurredRef.current = true;
      }
      if (barResizeRef.current && barResizeRef.current.dragStarted) {
        const r = barResizeRef.current;
        const deltaX = e.clientX - r.startMouseX;
        if (r.edge === 'left') {
          const newBarLeft = r.originalBarLeft + deltaX;
          const newStartDate = xToDateRef.current(newBarLeft);
          if (newStartDate < r.originalEndDate) {
            onUpdateRef.current(r.itemId, { start_date: format(newStartDate, 'yyyy-MM-dd') } as any);
          }
        } else {
          const newBarRight = r.originalBarLeft + r.originalBarWidth + deltaX;
          const newEndDate = xToDateRef.current(newBarRight);
          if (newEndDate > r.originalStartDate) {
            onUpdateRef.current(r.itemId, { end_date: format(newEndDate, 'yyyy-MM-dd') } as any);
          }
        }
        dragOccurredRef.current = true;
      }
      barDragRef.current = null;
      setBarDragOffset(null);
      barResizeRef.current = null;
      setBarResizeOffset(null);
      draggingRef.current = null;
      colResizeRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  const startColResize = (col: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    colResizeRef.current = { col, startX: e.clientX, startW: (ganttCols as any)[col] || 60 };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const autofitGanttCol = (col: string) => {
    // Note: canvas doesn't support rem units, so convert to px (0.68rem ≈ 11px at 16px base)
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let maxW = 36;
    // Header text widths
    const headers: Record<string, string> = { rowNum: 'ID', phase: 'Phase Code', ct: 'CT', estHrs: 'Rem Hrs', estCost: 'Rem $', start: 'Start', end: 'End', dur: 'Dur', pred: 'Pred', contour: 'Contour' };
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    maxW = Math.max(maxW, ctx.measureText(headers[col] || '').width + 24);
    // Measure cell content from items
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    items.forEach(item => {
      let text = '';
      switch (col) {
        case 'rowNum': text = String(item.row_number || ''); break;
        case 'phase': text = `${item.phase_code_display || ''} - ${item.name || ''}`; break;
        case 'ct': text = item.cost_types?.map(ct => COST_TYPE_NAMES[ct]?.charAt(0)).join('') || ''; break;
        case 'estHrs': text = fmtHrs(parseNum(item.total_est_hours)); break;
        case 'estCost': text = fmtCompact(parseNum(item.total_est_cost)); break;
        case 'start': text = fmtDateShort(item.start_date); break;
        case 'end': text = fmtDateShort(item.end_date); break;
        case 'dur': { const d = getDuration(item.start_date, item.end_date); text = d > 0 ? String(d) : ''; break; }
        case 'pred': text = item.predecessor_id ? String(item.predecessor_id) : ''; break;
        case 'contour': text = item.contour_type || 'flat'; break;
      }
      if (text && text !== '-') {
        const padding = col === 'phase' ? 40 : 20; // phase has color dots + gap
        maxW = Math.max(maxW, ctx.measureText(text).width + padding);
      }
    });
    maxW = Math.min(Math.ceil(maxW), 500);
    setGanttCols(prev => {
      const next = { ...prev, [col]: maxW };
      ganttColsRef.current = next;
      return next;
    });
  };

  const ganttDblClickRef = useRef<{ col: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const handleGanttResizeMouseDown = (col: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (ganttDblClickRef.current && ganttDblClickRef.current.col === col) {
      clearTimeout(ganttDblClickRef.current.timer);
      ganttDblClickRef.current = null;
      colResizeRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      autofitGanttCol(col);
      return;
    }
    startColResize(col, e);
    ganttDblClickRef.current = {
      col,
      timer: setTimeout(() => { ganttDblClickRef.current = null; }, 300)
    };
  };

  const ganttResizeHandle = (col: string) => (
    <div onMouseDown={e => handleGanttResizeMouseDown(col, e)}
      style={{ position: 'absolute', right: -1, top: 0, bottom: 0, width: '5px', cursor: 'col-resize', zIndex: 1 }}
      onMouseEnter={e => { (e.target as HTMLElement).style.backgroundColor = 'rgba(59,130,246,0.25)'; }}
      onMouseLeave={e => { (e.target as HTMLElement).style.backgroundColor = 'transparent'; }}
    />
  );

  const firstPeriod = ganttPeriods.length > 0 ? ganttPeriods[0] : null;
  // Keep firstMonth alias so group-bar code below still compiles
  const firstMonth = firstPeriod;
  const totalWidth = ganttPeriods.length * colWidth;

  // Zoom-aware pixel position for a date
  const dateToX = (date: Date): number => {
    if (!ganttPeriods.length) return 0;
    const fp = ganttPeriods[0];
    if (ganttZoom === 'week') {
      return (differenceInCalendarDays(date, fp) / 7) * colWidth;
    }
    if (ganttZoom === 'month') {
      const mi = differenceInMonths(startOfMonth(date), fp);
      const dim = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      return mi * colWidth + ((date.getDate() - 1) / dim) * colWidth;
    }
    if (ganttZoom === 'quarter') {
      const qStart = new Date(date.getFullYear(), Math.floor(date.getMonth() / 3) * 3, 1);
      const qi = differenceInMonths(qStart, fp) / 3;
      const daysInQ = differenceInCalendarDays(addMonths(qStart, 3), qStart);
      return qi * colWidth + (differenceInCalendarDays(date, qStart) / daysInQ) * colWidth;
    }
    // year
    const yi = date.getFullYear() - fp.getFullYear();
    const yStart = new Date(date.getFullYear(), 0, 1);
    const daysInY = new Date(date.getFullYear(), 11, 31).getDate() === 31 ? 365 : 366;
    return yi * colWidth + (differenceInCalendarDays(date, yStart) / daysInY) * colWidth;
  };

  const todayOffset = firstPeriod ? dateToX(today) : 0;

  // Inverse of dateToX — convert pixel X offset back to a calendar date (zoom-aware)
  const xToDate = (x: number): Date => {
    if (!ganttPeriods.length) return new Date();
    const fp = ganttPeriods[0];
    if (ganttZoom === 'week') {
      const totalDays = (x / colWidth) * 7;
      return addDays(fp, Math.round(totalDays));
    }
    if (ganttZoom === 'month') {
      const mi = Math.floor(x / colWidth);
      const rem = x - mi * colWidth;
      const tm = addMonths(fp, mi);
      const dim = new Date(tm.getFullYear(), tm.getMonth() + 1, 0).getDate();
      return new Date(tm.getFullYear(), tm.getMonth(), Math.max(1, Math.min(Math.round((rem / colWidth) * dim) + 1, dim)));
    }
    if (ganttZoom === 'quarter') {
      const qi = Math.floor(x / colWidth);
      const rem = x - qi * colWidth;
      const qStart = addMonths(fp, qi * 3);
      const daysInQ = differenceInCalendarDays(addMonths(qStart, 3), qStart);
      return addDays(qStart, Math.round((rem / colWidth) * daysInQ));
    }
    const yi = Math.floor(x / colWidth);
    const rem = x - yi * colWidth;
    const yStart = new Date(fp.getFullYear() + yi, 0, 1);
    const daysInY = new Date(fp.getFullYear() + yi, 11, 31).getDate() === 31 ? 365 : 366;
    return addDays(yStart, Math.round((rem / colWidth) * daysInY));
  };
  const xToDateRef = useRef(xToDate);
  xToDateRef.current = xToDate;

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Zoom toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', justifyContent: 'flex-end' }}>
        <span style={{ fontSize: '0.65rem', color: '#94a3b8', marginRight: 4 }}>Zoom:</span>
        {(['week', 'month', 'quarter', 'year'] as GanttZoom[]).map(z => (
          <button key={z} onClick={() => setGanttZoom(z)}
            style={{ padding: '2px 10px', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', borderRadius: 4,
              background: ganttZoom === z ? '#3b82f6' : '#fff', color: ganttZoom === z ? '#fff' : '#64748b',
              border: `1px solid ${ganttZoom === z ? '#3b82f6' : '#cbd5e1'}` }}>
            {z.charAt(0).toUpperCase() + z.slice(1)}
          </button>
        ))}
      </div>
    <div style={{ display: 'flex', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
      {/* Left panel - task list grid */}
      <div style={{ width: leftPanelWidth, flexShrink: 0, overflow: 'auto' }}>
        <div style={{ height: '28px', borderBottom: '1px solid #94a3b8', display: 'flex', alignItems: 'center', fontSize: '0.68rem', fontWeight: 600, color: '#1e293b', background: '#eef2f7' }}>
          <div style={{ width: ganttCols.sel, textAlign: 'center', flexShrink: 0, borderRight: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <input type="checkbox" checked={selectedItems.size === items.length && items.length > 0}
              onChange={onToggleAll} style={{ cursor: 'pointer' }} title="Select all" />
          </div>
          <div style={{ width: ganttCols.rowNum, textAlign: 'center', padding: '0 0.15rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>ID{ganttResizeHandle('rowNum')}</div>
          <div style={{ width: ganttCols.gcLink, textAlign: 'center', padding: '0 0.15rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1', fontSize: '0.62rem' }}>Link{ganttResizeHandle('gcLink')}</div>
          <div style={{ width: ganttCols.phase, minWidth: 0, padding: '0 0.4rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', width: '100%' }}>
              <input type="text" value={filterText} onChange={e => onFilterChange(e.target.value)}
                placeholder="Filter prefix (* = wildcard)" title="Type a phase prefix (e.g. 30) or use * as wildcard (e.g. *labor*, 30*010)" style={{
                  flex: 1, padding: '0.15rem 0.3rem', fontSize: '0.65rem', border: '1px solid #e2e8f0',
                  borderRadius: '3px', background: filterText ? '#fffbeb' : '#fff', color: '#1e293b',
                  outline: 'none', minWidth: 0, fontWeight: 400
                }} />
              {filterText && (
                <button onClick={() => onFilterChange('')} style={{
                  background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                  fontSize: '0.7rem', color: '#94a3b8', lineHeight: 1
                }}>&times;</button>
              )}
              <PrefixFilterDropdown available={availablePrefixes} selected={prefixFilter}
                onToggle={onPrefixFilterToggle} onClear={onPrefixFilterClear} />
              <button onClick={onSortChange} title={sortDir === 'none' ? 'Sort A-Z' : sortDir === 'asc' ? 'Sort Z-A' : 'Clear sort'}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px',
                  fontSize: '0.65rem', color: sortDir !== 'none' ? '#3b82f6' : '#94a3b8', lineHeight: 1, flexShrink: 0
                }}>
                {sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '⇅'}
              </button>
            </div>
            {ganttResizeHandle('phase')}
          </div>
          {!gh('ct') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'ct', 'CT')} style={{ width: ganttCols.ct, textAlign: 'center', padding: 0, flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>
            <CTFilterDropdown selected={ctFilter} onToggle={onCtFilterToggle} onClear={onCtFilterClear} />
            {ganttResizeHandle('ct')}
          </div>}
          {!gh('estHrs') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'estHrs', 'Rem Hrs')} style={{ width: ganttCols.estHrs, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>Rem Hrs{ganttResizeHandle('estHrs')}</div>}
          {!gh('estCost') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'estCost', 'Rem $')} style={{ width: ganttCols.estCost, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>Rem ${ganttResizeHandle('estCost')}</div>}
          {!gh('start') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'start', 'Start')} style={{ width: ganttCols.start, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>Start{ganttResizeHandle('start')}</div>}
          {!gh('end') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'end', 'End')} style={{ width: ganttCols.end, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>End{ganttResizeHandle('end')}</div>}
          {!gh('dur') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'dur', 'Duration')} style={{ width: ganttCols.dur, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>Dur{ganttResizeHandle('dur')}</div>}
          {!gh('pred') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'pred', 'Predecessor')} style={{ width: ganttCols.pred, textAlign: 'center', padding: '0 0.15rem', flexShrink: 0, position: 'relative', borderRight: '1px solid #cbd5e1' }}>Pred{ganttResizeHandle('pred')}</div>}
          {!gh('contour') && <div onContextMenu={e => ganttHeaderContextMenu(e, 'contour', 'Contour')} style={{ width: ganttCols.contour, textAlign: 'center', padding: '0 0.25rem', flexShrink: 0, position: 'relative' }}>Contour{ganttResizeHandle('contour')}</div>}
        </div>
        {costTypeGroups.map(group => {
          const isCollapsed = collapsedGroups.has(group.costType);
          return (
            <React.Fragment key={`ct-${group.costType}`}>
              <div
                style={{
                  height: rowHeight, borderBottom: '1px solid #94a3b8',
                  display: 'flex', alignItems: 'stretch', fontSize: '0.7rem',
                  backgroundColor: `${group.color}10`, cursor: 'pointer'
                }}
                onClick={() => onToggleGroup(group.costType)}
              >
                <div style={{ width: ganttCols.sel, flexShrink: 0, borderRight: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  onClick={e => e.stopPropagation()}>
                  <input type="checkbox"
                    checked={group.items.length > 0 && group.items.every(i => selectedItems.has(i.id))}
                    ref={(el) => { if (el) el.indeterminate = group.items.some(i => selectedItems.has(i.id)) && !group.items.every(i => selectedItems.has(i.id)); }}
                    onChange={() => onToggleGroupSelection(group.costType)}
                    style={{ cursor: 'pointer' }} title={`Select all ${group.name} items`} />
                </div>
                <div style={{ width: ganttCols.rowNum, flexShrink: 0, borderRight: '1px solid #cbd5e1' }} />
                <div style={{ width: ganttCols.gcLink, flexShrink: 0, borderRight: '1px solid #cbd5e1' }} />
                <div style={{ width: ganttCols.phase, flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 0.4rem', gap: '4px', borderRight: '1px solid #cbd5e1', overflow: 'hidden' }}>
                  <span style={{ transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform 0.15s', fontSize: '0.6rem', color: '#64748b' }}>&#9660;</span>
                  <span style={{ width: '8px', height: '8px', borderRadius: '2px', backgroundColor: group.color, flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, color: group.color }}>{group.name}</span>
                  <span style={{ fontSize: '0.6rem', color: '#64748b' }}>({group.items.length})</span>
                </div>
                {!gh('ct') && <div style={{ width: ganttCols.ct, flexShrink: 0, borderRight: '1px solid #cbd5e1' }} />}
                {!gh('estHrs') && <div style={{ width: ganttCols.estHrs, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 0.25rem', borderRight: '1px solid #cbd5e1', fontSize: '0.65rem', color: '#64748b' }}>
                  {fmtHrs(group.remHrs)}
                </div>}
                {!gh('estCost') && <div style={{ width: ganttCols.estCost, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 0.25rem', borderRight: '1px solid #cbd5e1', fontSize: '0.65rem', color: '#64748b' }}>
                  {fmtCompact(group.remCost)}
                </div>}
                {!gh('start') && <div style={{ width: ganttCols.start, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: '1px solid #cbd5e1', fontSize: '0.6rem', color: '#64748b' }}>
                  {fmtDateShort(group.earliestStart)}
                </div>}
                {!gh('end') && <div style={{ width: ganttCols.end, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: '1px solid #cbd5e1', fontSize: '0.6rem', color: '#64748b' }}>
                  {fmtDateShort(group.latestEnd)}
                </div>}
                {!gh('dur') && <div style={{ width: ganttCols.dur, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: '1px solid #cbd5e1', fontSize: '0.6rem', color: '#64748b' }}>
                  {group.duration || ''}
                </div>}
                {!gh('pred') && <div style={{ width: ganttCols.pred, flexShrink: 0, borderRight: '1px solid #cbd5e1' }} />}
                {!gh('contour') && <div style={{ width: ganttCols.contour, flexShrink: 0 }} />}
              </div>
              {!isCollapsed && group.items.map(item => (
                <GanttRow key={item.id} item={item} allItems={allItems} rowHeight={rowHeight} projectId={projectId} onUpdate={onUpdate} onEdit={onEdit} ganttCols={ganttCols} hiddenCols={ganttHiddenCols}
                  isSelected={selectedItems.has(item.id)} onToggleSelection={onToggleItem} />
              ))}
            </React.Fragment>
          );
        })}
      </div>

      {/* Resize handle for left panel */}
      <div
        onMouseDown={e => {
          e.preventDefault();
          draggingRef.current = { startX: e.clientX, startW: leftPanelWidth };
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        style={{ width: '3px', flexShrink: 0, cursor: 'col-resize', background: '#94a3b8', transition: 'background 0.15s' }}
        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#3b82f6'; }}
        onMouseLeave={e => { if (!draggingRef.current) (e.currentTarget as HTMLElement).style.background = '#94a3b8'; }}
      />

      {/* Right panel - timeline */}
      <div style={{ flex: 1, overflow: 'auto' }} ref={ganttRef}>
        {ganttPeriods.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '200px', color: '#64748b', fontSize: '0.85rem' }}>
            Set start/end dates to see the timeline
          </div>
        ) : (
        <div style={{ minWidth: totalWidth, position: 'relative' }}>
          <div style={{ display: 'flex', height: '28px', borderBottom: '1px solid #94a3b8', background: '#eef2f7', position: 'sticky', top: 0, zIndex: 2 }}>
            {ganttPeriods.map((m, i) => (
              <div key={i} style={{ width: colWidth, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.68rem', fontWeight: 600, color: '#1e293b', borderRight: '1px solid #cbd5e1' }}>
                {periodLabel(m)}
              </div>
            ))}
          </div>

          {costTypeGroups.map(group => {
            const isCollapsed = collapsedGroups.has(group.costType);
            // Group summary bar span (day-level precision)
            const gStartDate = group.earliestStart ? new Date(group.earliestStart) : null;
            const gEndDate = group.latestEnd ? new Date(group.latestEnd) : null;
            let gBarLeft = 0, gBarWidth = 0;
            if (gStartDate && gEndDate && firstPeriod && gStartDate >= firstPeriod) {
              gBarLeft = dateToX(gStartDate) + 2;
              const gBarRight = dateToX(gEndDate) + (ganttZoom === 'month'
                ? colWidth / new Date(gEndDate.getFullYear(), gEndDate.getMonth() + 1, 0).getDate()
                : 0);
              gBarWidth = Math.max(0, gBarRight - gBarLeft);
            }
            return (
              <React.Fragment key={`ct-${group.costType}`}>
                {/* Group summary row in timeline */}
                <div style={{ height: rowHeight, position: 'relative', borderBottom: '1px solid #94a3b8', backgroundColor: `${group.color}10` }}>
                  {ganttPeriods.map((m, i) => (
                    <div key={i} style={{ position: 'absolute', left: i * colWidth, top: 0, bottom: 0, width: colWidth, borderRight: '1px solid #e2e8f0' }} />
                  ))}
                  {gBarWidth > 0 && (
                    <div style={{
                      position: 'absolute', left: gBarLeft, top: 5, height: rowHeight - 10, width: gBarWidth,
                      backgroundColor: `${group.color}20`, border: `1px dashed ${group.color}`, borderRadius: '3px'
                    }} />
                  )}
                </div>
                {/* Child item bars */}
                {!isCollapsed && group.items.map(item => {
                  const startDate = ymdToDate(item.start_date);
                  const endDate = ymdToDate(item.end_date);
                  let barLeft = 0, barWidth = 0;
                  if (startDate && endDate && firstPeriod && startDate >= firstPeriod) {
                    barLeft = dateToX(startDate) + 2;
                    const barRight = dateToX(endDate) + (ganttZoom === 'month'
                      ? colWidth / new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0).getDate()
                      : 0);
                    barWidth = Math.max(0, barRight - barLeft);
                  }
                  // Per-item progress and past-due state
                  const isQtyDrivenG = new Set(['EA', 'LS', 'LF']).has((item.quantity_uom || '').toUpperCase());
                  const estQtyG = parseNum(item.quantity);
                  const jtdQtyG = parseNum(item.quantity_installed);
                  const jtdCostG = parseNum(item.total_jtd_cost);
                  const estCostG = parseNum(item.total_est_cost);
                  const pctCompG = isQtyDrivenG && estQtyG > 0 ? Math.round(jtdQtyG / estQtyG * 100) : parseNum(item.percent_complete);
                  const projCostG = pctCompG > 0 ? Math.max(jtdCostG / (pctCompG / 100), jtdCostG) : jtdCostG > estCostG ? jtdCostG : estCostG;
                  const remCostG = Math.max(0, projCostG - jtdCostG);
                  const isPastDueG = !!(endDate && endDate < today && remCostG > 0);
                  const barColor = isPastDueG ? '#dc2626' : COST_TYPE_COLORS[item.cost_types?.[0] || 1];
                  const isDraggingThis = barDragOffset?.itemId === item.id;
                  const dragDelta = isDraggingThis ? barDragOffset.deltaX : 0;
                  const isResizingThis = barResizeOffset?.itemId === item.id;
                  const resizeDelta = isResizingThis ? barResizeOffset.deltaX : 0;
                  const resizeEdge = isResizingThis ? barResizeOffset.edge : null;
                  // Compute adjusted bar position/width during resize
                  let adjBarLeft = barLeft + dragDelta;
                  let adjBarWidth = barWidth;
                  if (isResizingThis) {
                    if (resizeEdge === 'left') {
                      adjBarLeft = barLeft + resizeDelta;
                      adjBarWidth = Math.max(8, barWidth - resizeDelta);
                    } else {
                      adjBarWidth = Math.max(8, barWidth + resizeDelta);
                    }
                  }
                  const isActive = isDraggingThis || isResizingThis;
                  return (
                    <div key={item.id} style={{ height: rowHeight, position: 'relative', borderBottom: '1px solid #cbd5e1', cursor: 'pointer' }}
                      onClick={() => { if (dragOccurredRef.current) { dragOccurredRef.current = false; return; } onEdit(item); }}>
                      {ganttPeriods.map((m, i) => (
                        <div key={i} style={{ position: 'absolute', left: i * colWidth, top: 0, bottom: 0, width: colWidth, borderRight: '1px solid #e2e8f0' }} />
                      ))}
                      {barWidth > 0 && (
                        <div style={{
                          position: 'absolute', left: adjBarLeft, top: 4, height: rowHeight - 8, width: adjBarWidth,
                          backgroundColor: isActive ? barColor + '50' : barColor + '30',
                          border: `2px solid ${barColor}`, borderRadius: '4px',
                          display: 'flex', alignItems: 'center', paddingLeft: '6px', paddingRight: '6px', overflow: 'hidden',
                          cursor: isDraggingThis ? 'grabbing' : 'grab',
                          zIndex: isActive ? 10 : undefined,
                        }}
                          onMouseDown={e => {
                            if (e.button !== 0 || !startDate || !endDate) return;
                            e.stopPropagation();
                            barDragRef.current = {
                              itemId: item.id,
                              startMouseX: e.clientX,
                              originalBarLeft: barLeft,
                              originalStartDate: startDate,
                              originalEndDate: endDate,
                              durationDays: differenceInCalendarDays(endDate, startDate),
                              dragStarted: false,
                            };
                          }}
                          onMouseEnter={e => { if (!barDragRef.current && !barResizeRef.current) e.currentTarget.style.backgroundColor = barColor + '50'; }}
                          onMouseLeave={e => { if (!barDragRef.current && !barResizeRef.current) e.currentTarget.style.backgroundColor = barColor + '30'; }}>
                          {/* Progress fill (JTD done portion) */}
                          {pctCompG > 0 && pctCompG <= 100 && (
                            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pctCompG}%`, backgroundColor: barColor + '70', borderRadius: '3px 0 0 3px', pointerEvents: 'none' }} />
                          )}
                          {/* Left resize handle */}
                          <div style={{
                            position: 'absolute', left: 0, top: 0, bottom: 0, width: '6px',
                            cursor: 'w-resize', zIndex: 2,
                          }}
                            onMouseDown={e => {
                              if (e.button !== 0 || !startDate || !endDate) return;
                              e.stopPropagation(); e.preventDefault();
                              barResizeRef.current = {
                                itemId: item.id, edge: 'left', startMouseX: e.clientX,
                                originalBarLeft: barLeft, originalBarWidth: barWidth,
                                originalStartDate: startDate, originalEndDate: endDate, dragStarted: false,
                              };
                            }} />
                          <span style={{ fontSize: '0.65rem', color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, position: 'relative', zIndex: 1 }}>
                            {item.name}
                            {startDate && endDate && (() => {
                              const totalDays = differenceInCalendarDays(endDate, startDate);
                              const pctDur = totalDays > 0
                                ? Math.min(100, Math.max(0, Math.round(differenceInCalendarDays(today, startDate) / totalDays * 100)))
                                : 0;
                              const labelColor = isPastDueG ? '#fff' : '#1e293b';
                              return (
                                <span style={{ marginLeft: 6, fontWeight: 700, color: labelColor, opacity: 0.9 }}>
                                  {pctDur}%<span style={{ fontWeight: 400, opacity: 0.6, margin: '0 3px' }}>dur</span>
                                  {'·'}
                                  <span style={{ marginLeft: 3 }}>{pctCompG}%</span>
                                  {item.quantity_uom && <span style={{ fontWeight: 400, opacity: 0.6, marginLeft: 2 }}>{item.quantity_uom}</span>}
                                </span>
                              );
                            })()}
                          </span>
                          {/* Right resize handle */}
                          <div style={{
                            position: 'absolute', right: 0, top: 0, bottom: 0, width: '6px',
                            cursor: 'e-resize', zIndex: 2,
                          }}
                            onMouseDown={e => {
                              if (e.button !== 0 || !startDate || !endDate) return;
                              e.stopPropagation(); e.preventDefault();
                              barResizeRef.current = {
                                itemId: item.id, edge: 'right', startMouseX: e.clientX,
                                originalBarLeft: barLeft, originalBarWidth: barWidth,
                                originalStartDate: startDate, originalEndDate: endDate, dragStarted: false,
                              };
                            }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}

          {todayOffset > 0 && todayOffset < totalWidth && (
            <div style={{ position: 'absolute', left: todayOffset, top: 0, bottom: 0, width: '2px', backgroundColor: '#ef4444', zIndex: 1, pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', top: '2px', left: '-10px', fontSize: '0.6rem', color: '#ef4444', fontWeight: 600 }}>Today</div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Context menu + Column chooser for Gantt */}
      {ganttContextMenu && (
        <ColumnContextMenu
          x={ganttContextMenu.x} y={ganttContextMenu.y}
          colKey={ganttContextMenu.key} colLabel={ganttContextMenu.label}
          onHide={() => toggleGanttCol(ganttContextMenu.key)}
          onChooser={() => setShowGanttChooser(true)}
          onClose={() => setGanttContextMenu(null)}
        />
      )}
      {showGanttChooser && (
        <ColumnChooserDialog
          columnDefs={GANTT_COLUMN_DEFS}
          hiddenCols={ganttHiddenCols}
          onToggle={toggleGanttCol}
          onToggleGroup={() => {}}
          onShowAll={() => setGanttHiddenCols(new Set())}
          onClose={() => setShowGanttChooser(false)}
        />
      )}
    </div>
    </div>
  );
};

// Gantt row with inline editing
const GanttRow: React.FC<{
  item: PhaseScheduleItem;
  allItems: PhaseScheduleItem[];
  rowHeight: number;
  projectId: number;
  onUpdate: (id: number, data: Partial<PhaseScheduleItem>) => void;
  onEdit: (item: PhaseScheduleItem) => void;
  ganttCols: { sel: number; rowNum: number; gcLink: number; phase: number; ct: number; estHrs: number; estCost: number; start: number; end: number; dur: number; pred: number; contour: number };
  hiddenCols: Set<string>;
  isSelected: boolean;
  onToggleSelection: (id: number) => void;
}> = ({ item, allItems, rowHeight, projectId, onUpdate, onEdit, ganttCols, hiddenCols, isSelected, onToggleSelection }) => {
  const dur = getDuration(item.start_date, item.end_date);
  const dateLocked = (item.linked_resolved_count || 0) > 0;

  // Remaining cost/hours for this row (mirrors GridRow logic)
  const gEstQty = parseNum(item.quantity); const gJtdQty = parseNum(item.quantity_installed);
  const gEstHrs = parseNum(item.total_est_hours); const gEstCost = parseNum(item.total_est_cost);
  const gJtdHrs = parseNum(item.total_jtd_hours); const gJtdCost = parseNum(item.total_jtd_cost);
  const gIsQtyDriven = new Set(['EA', 'LS', 'LF']).has((item.quantity_uom || '').toUpperCase());
  const gPctComp = gIsQtyDriven && gEstQty > 0 ? Math.round(gJtdQty / gEstQty * 100) : parseNum(item.percent_complete);
  const gProjCost = gPctComp > 0 ? Math.max(gJtdCost / (gPctComp / 100), gJtdCost) : gJtdCost > gEstCost ? gJtdCost : gEstCost;
  const gRemCost = Math.max(0, gProjCost - gJtdCost);
  const gEffRate = gJtdHrs > 0 ? gJtdCost / gJtdHrs : gEstHrs > 0 ? gEstCost / gEstHrs : 0;
  const gRemHrs = gEffRate > 0 ? gRemCost / gEffRate : Math.max(0, gEstHrs - gJtdHrs);
  const gEndDateObj = item.end_date ? ymdToDate(item.end_date) : null;
  const gIsPastDue = !!(gEndDateObj && gEndDateObj < startOfDay(new Date()) && gRemCost > 0);
  const gHasNoDates = !item.start_date || !item.end_date;
  const gRowBg = gIsPastDue ? '#fef2f2' : undefined;

  const handleDateChange = (field: 'start_date' | 'end_date', value: string) => {
    onUpdate(item.id, { [field]: value || null } as any);
  };

  const handleDurationChange = (newDur: number) => {
    if (newDur > 0 && item.start_date) {
      const newEnd = format(addMonths(ymdToDate(item.start_date)!, newDur - 1), 'yyyy-MM-dd');
      onUpdate(item.id, { end_date: newEnd } as any);
    }
  };

  const handleContourChange = (value: string) => {
    onUpdate(item.id, { contour_type: value } as any);
  };

  const handlePredecessorChange = (value: string) => {
    const predRowNum = value ? parseInt(value) : null;
    if (predRowNum === null) {
      onUpdate(item.id, { predecessor_id: null } as any);
      return;
    }
    const predItem = allItems.find(i => i.row_number === predRowNum);
    if (!predItem) return;
    const updates: Partial<PhaseScheduleItem> = { predecessor_id: predRowNum } as any;
    if (predItem.end_date) {
      updates.start_date = format(addDays(ymdToDate(predItem.end_date)!, 1), 'yyyy-MM-dd');
      if (dur > 0 && updates.start_date) {
        updates.end_date = format(addDays(ymdToDate(updates.start_date)!, dur - 1), 'yyyy-MM-dd');
      }
    }
    onUpdate(item.id, updates);
  };

  const cellStyle: React.CSSProperties = { borderRight: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', height: '100%', fontSize: '0.7rem', color: '#1e293b' };
  const inputStyle: React.CSSProperties = { width: '100%', padding: '0 0.25rem', border: 'none', borderRadius: 0, fontSize: '0.7rem', fontFamily: 'inherit', color: '#1e293b', background: 'transparent', outline: 'none', boxSizing: 'border-box' as const, height: '100%' };

  return (
    <div style={{ height: rowHeight, borderBottom: '1px solid #cbd5e1', display: 'flex', alignItems: 'stretch', fontSize: '0.7rem', backgroundColor: isSelected ? '#eff6ff' : gRowBg }}>
      <div style={{ width: ganttCols.sel, flexShrink: 0, borderRight: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <input type="checkbox" checked={isSelected} onChange={() => onToggleSelection(item.id)} style={{ cursor: 'pointer' }} />
      </div>
      <div style={{ ...cellStyle, width: ganttCols.rowNum, justifyContent: 'center', flexShrink: 0, fontSize: '0.65rem', color: '#64748b' }}>
        {item.row_number}
      </div>
      <div style={{ ...cellStyle, width: ganttCols.gcLink, justifyContent: 'center', flexShrink: 0 }}>
        <PhaseGCLinkChips item={item} projectId={projectId} variant="badge" compact />
      </div>
      <div style={{ ...cellStyle, width: ganttCols.phase, minWidth: 0, padding: '0 0.4rem', gap: '4px', overflow: 'hidden', cursor: 'pointer', flexShrink: 0,
        borderLeft: gIsPastDue ? '3px solid #dc2626' : undefined }}
        onClick={() => onEdit(item)}>
        {item.cost_types?.map(ct => (
          <span key={ct} style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', backgroundColor: COST_TYPE_COLORS[ct], flexShrink: 0 }} />
        ))}
        {gIsPastDue && <PastDueTip remCost={gRemCost} endDate={item.end_date!} />}
        {gHasNoDates && !gIsPastDue && (
          <span style={{ display: 'inline-block', padding: '0 4px', backgroundColor: '#f59e0b', color: '#fff', borderRadius: '3px', fontSize: '0.6rem', fontWeight: 700, flexShrink: 0, lineHeight: '1.4' }}>NO DATES</span>
        )}
        {item.has_provisional && (
          <span title="Provisional phase code — not yet from Vista" style={{ display: 'inline-block', padding: '0 4px', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '3px', fontSize: '0.6rem', fontWeight: 700, flexShrink: 0, lineHeight: '1.2' }}>PROV</span>
        )}
        {item.phase_code_display && (
          <span style={{ color: '#64748b', flexShrink: 0 }}>{item.phase_code_display} -</span>
        )}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
      </div>
      {!hiddenCols.has('ct') && <div style={{ ...cellStyle, width: ganttCols.ct, justifyContent: 'center', flexShrink: 0, fontSize: '0.6rem', color: '#64748b' }}>
        {item.cost_types?.map(ct => COST_TYPE_NAMES[ct]?.charAt(0)).join('')}
      </div>}
      {!hiddenCols.has('estHrs') && <div style={{ ...cellStyle, width: ganttCols.estHrs, justifyContent: 'center', padding: '0 0.25rem', flexShrink: 0, fontSize: '0.65rem' }}>
        {fmtHrs(gRemHrs)}
      </div>}
      {!hiddenCols.has('estCost') && <div style={{ ...cellStyle, width: ganttCols.estCost, justifyContent: 'center', padding: '0 0.25rem', flexShrink: 0 }}>
        {fmtCompact(gRemCost)}
      </div>}
      {!hiddenCols.has('start') && <div style={{ ...cellStyle, width: ganttCols.start, flexShrink: 0, position: 'relative', justifyContent: 'center', cursor: dateLocked ? 'default' : 'pointer' }} onClick={e => e.stopPropagation()}
        title={dateLocked ? 'Date is driven by linked GC schedule activities — unlink from the Link column to edit manually.' : undefined}>
        <span style={{ fontSize: '0.7rem', color: item.start_date ? '#1e293b' : '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {dateLocked && <span style={{ color: '#0891b2' }}>🔗</span>}
          {fmtDateShort(item.start_date) || '-'}
        </span>
        {!dateLocked && (
          <input type="date" className="date-no-icon" value={fmtDate(item.start_date)} onChange={e => handleDateChange('start_date', e.target.value)}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }} />
        )}
      </div>}
      {!hiddenCols.has('end') && <div style={{ ...cellStyle, width: ganttCols.end, flexShrink: 0, position: 'relative', justifyContent: 'center', cursor: dateLocked ? 'default' : 'pointer' }} onClick={e => e.stopPropagation()}
        title={dateLocked ? 'Date is driven by linked GC schedule activities — unlink from the Link column to edit manually.' : undefined}>
        <span style={{ fontSize: '0.7rem', color: item.end_date ? '#1e293b' : '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {dateLocked && <span style={{ color: '#0891b2' }}>🔗</span>}
          {fmtDateShort(item.end_date) || '-'}
        </span>
        {!dateLocked && (
          <input type="date" className="date-no-icon" value={fmtDate(item.end_date)} onChange={e => handleDateChange('end_date', e.target.value)}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }} />
        )}
      </div>}
      {!hiddenCols.has('dur') && <div style={{ ...cellStyle, width: ganttCols.dur, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
        <input type="number" value={dur || ''} min={1}
          onFocus={e => e.target.select()}
          onChange={e => handleDurationChange(parseInt(e.target.value) || 0)}
          style={{ ...inputStyle, textAlign: 'center' }} />
      </div>}
      {!hiddenCols.has('pred') && <div style={{ ...cellStyle, width: ganttCols.pred, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
        <input type="text" inputMode="numeric" pattern="[0-9]*"
          defaultValue={item.predecessor_id || ''}
          onFocus={e => e.target.select()}
          onBlur={e => handlePredecessorChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          style={{ ...inputStyle, textAlign: 'center' }}
          placeholder="-" />
      </div>}
      {!hiddenCols.has('contour') && <div style={{ width: ganttCols.contour, flexShrink: 0, display: 'flex', alignItems: 'center', height: '100%' }} onClick={e => e.stopPropagation()}>
        <select value={item.contour_type || 'flat'} onChange={e => handleContourChange(e.target.value)}
          style={{ ...inputStyle, cursor: 'pointer' }}>
          {contourOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      </div>}
    </div>
  );
};

// ===== GRID VIEW =====
// Format hours compactly
const fmtHrs = (v: number | null | undefined): string => {
  if (v === null || v === undefined || isNaN(v) || v === 0) return '-';
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}K`;
  return v.toFixed(0);
};
// Format PI (productivity index)
const fmtPi = (qty: number, hrs: number): string => {
  if (!qty || !hrs || hrs === 0) return '-';
  return (qty / hrs).toFixed(2);
};

// Column group shading for visual distinction
const COL_GROUP = {
  est:   { hdr: '#dbeafe', cell: '#eff6ff' },   // blue-100 / blue-50  — Estimated
  jtd:   { hdr: '#fef3c7', cell: '#fffbeb' },   // amber-100 / amber-50 — JTD
  proj:  { hdr: '#dcfce7', cell: '#f0fdf4' },   // green-100 / green-50 — Projected
  rem:   { hdr: '#ede9fe', cell: '#f5f3ff' },   // violet-100 / violet-50 — Remaining
  bill:  { hdr: '#fce7f3', cell: '#fdf2f8' },   // pink-100 / pink-50 — Billing (Rate)
  sched: { hdr: '#e2e8f0', cell: '#f8fafc' },   // slate-200 / slate-50 — Schedule
};

const GRID_COL_DEFAULTS = {
  sel: 28, rowNum: 32, gcLink: 120, phase: 286, ct: 36,
  // Estimated group
  estQty: 62, estLf: 62, uom: 44, estHrs: 62, estCost: 78, estRate: 68, estPi: 50,
  // JTD group
  pctComp: 54, jtdQty: 62, jtdLf: 62, jtdHrs: 62, jtdCost: 78, jtdRate: 68, jtdPi: 50,
  // Projected group
  projQty: 62, projLf: 62, projHrs: 62, projCostField: 78, projCostVista: 78, projPi: 50,
  // Remaining group
  remQty: 62, remLf: 62, remHrs: 62, remCost: 78, remRate: 68, unalloc: 72,
  // Billing
  rate: 130, gm: 58,
  // Schedule
  start: 100, end: 100, dur: 44, pred: 44, contour: 74
};

const GridView: React.FC<{
  items: PhaseScheduleItem[];
  allItems: PhaseScheduleItem[];
  months: Date[];
  mode: GridMode;
  shift: DayShift;
  period: Period;
  laborRates: ProjectLaborRate[];
  markupByCt: Record<number, number>;
  shopBurdenBillable: number;
  projectId: number;
  onUpdate: (id: number, data: Partial<PhaseScheduleItem>) => void;
  onEdit: (item: PhaseScheduleItem) => void;
  costTypeGroups: CostTypeGroup[];
  collapsedGroups: Set<number>;
  onToggleGroup: (costType: number) => void;
  selectedItems: Set<number>;
  onToggleItem: (itemId: number) => void;
  onToggleGroupSelection: (costType: number) => void;
  onToggleAll: () => void;
  filterText: string;
  onFilterChange: (text: string) => void;
  sortDir: 'none' | 'asc' | 'desc';
  onSortChange: () => void;
  ctFilter: Set<number>;
  onCtFilterToggle: (ct: number) => void;
  onCtFilterClear: () => void;
  availablePrefixes: string[];
  prefixFilter: Set<string>;
  onPrefixFilterToggle: (prefix: string) => void;
  onPrefixFilterClear: () => void;
}> = ({ items, allItems, months, mode, shift, period, laborRates, markupByCt, shopBurdenBillable, projectId, onUpdate, onEdit, costTypeGroups, collapsedGroups, onToggleGroup, selectedItems, onToggleItem, onToggleGroupSelection, onToggleAll, filterText, onFilterChange, sortDir, onSortChange, ctFilter, onCtFilterToggle, onCtFilterClear, availablePrefixes, prefixFilter, onPrefixFilterToggle, onPrefixFilterClear }) => {
  // Grid column widths (persisted to localStorage)
  const [colWidths, setColWidths] = useState<typeof GRID_COL_DEFAULTS>(() => {
    try {
      const saved = localStorage.getItem('phaseSchedule_gridCols');
      if (!saved) return GRID_COL_DEFAULTS;
      const parsed = JSON.parse(saved);
      // One-time reset of the new gcLink column width. Any stale saved value
      // gets discarded so the current default applies. After the user resizes
      // it manually we flip a flag and stop overriding.
      if (!localStorage.getItem('phaseSchedule_gcLink_migrated')) {
        delete parsed.gcLink;
        localStorage.setItem('phaseSchedule_gcLink_migrated', '1');
      }
      return { ...GRID_COL_DEFAULTS, ...parsed };
    } catch { return GRID_COL_DEFAULTS; }
  });
  useEffect(() => { localStorage.setItem('phaseSchedule_gridCols', JSON.stringify(colWidths)); }, [colWidths]);
  // Force-reset gcLink width once. Webpack HMR preserves React state, so changes
  // to the default in GRID_COL_DEFAULTS won't propagate without this nudge.
  useEffect(() => {
    if (!localStorage.getItem('phaseSchedule_gcLink_reset_v5')) {
      setColWidths((prev) => ({ ...prev, gcLink: GRID_COL_DEFAULTS.gcLink }));
      localStorage.setItem('phaseSchedule_gcLink_reset_v5', '1');
    }
  }, []);
  const resizingRef = useRef<{ col: string; startX: number; startW: number } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  // Hidden columns state (persisted to localStorage)
  const [gridHiddenCols, setGridHiddenCols] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('phaseSchedule_gridHiddenCols');
      return saved ? new Set<string>(JSON.parse(saved)) : new Set<string>();
    } catch { return new Set<string>(); }
  });
  const [gridContextMenu, setGridContextMenu] = useState<{ x: number; y: number; key: string; label: string; isGroup?: boolean } | null>(null);
  const [showGridChooser, setShowGridChooser] = useState(false);
  useEffect(() => { localStorage.setItem('phaseSchedule_gridHiddenCols', JSON.stringify([...gridHiddenCols])); }, [gridHiddenCols]);
  const gv = (col: string) => !gridHiddenCols.has(col); // shorthand: visible?

  const toggleGridCol = (key: string) => {
    setGridHiddenCols(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const gridHeaderContextMenu = (e: React.MouseEvent, key: string, label: string) => {
    const def = GRID_COLUMN_DEFS.find(c => c.key === key);
    if (!def?.hideable) return;
    e.preventDefault();
    setGridContextMenu({ x: e.clientX, y: e.clientY, key, label });
  };

  const gridGroupHeaderContextMenu = (e: React.MouseEvent, groupName: string) => {
    e.preventDefault();
    setGridContextMenu({ x: e.clientX, y: e.clientY, key: `__group__${groupName}`, label: groupName, isGroup: true });
  };

  const hideGroupCols = (groupName: string) => {
    const cols = GRID_COLUMN_DEFS.filter(c => c.group === groupName && c.hideable);
    setGridHiddenCols(prev => { const next = new Set(prev); cols.forEach(c => next.add(c.key)); return next; });
  };

  const toggleGridColGroup = (groupName: string) => {
    const cols = GRID_COLUMN_DEFS.filter(c => c.group === groupName && c.hideable);
    const allVisible = cols.every(c => !gridHiddenCols.has(c.key));
    setGridHiddenCols(prev => {
      const next = new Set(prev);
      if (allVisible) { cols.forEach(c => next.add(c.key)); }
      else { cols.forEach(c => next.delete(c.key)); }
      return next;
    });
  };

  // Column resize handlers
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const r = resizingRef.current;
      if (!r) return;
      const diff = e.clientX - r.startX;
      const newW = Math.max(28, r.startW + diff);
      setColWidths(prev => ({ ...prev, [r.col]: newW }));
    };
    const onUp = () => {
      resizingRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  const startResize = (col: string, e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = { col, startX: e.clientX, startW: (colWidths as any)[col] || 60 };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const autofitColumn = (col: string) => {
    const table = tableRef.current;
    if (!table) return;
    // Find the column index by looking for the header with data-col attribute
    const headers = table.querySelectorAll('thead tr:last-child th');
    let colIndex = -1;
    headers.forEach((th, i) => {
      if ((th as HTMLElement).dataset.col === col) colIndex = i;
    });
    if (colIndex < 0) return;

    // Use an offscreen canvas to measure text width (tableLayout:fixed prevents scrollWidth from working)
    // Note: canvas doesn't support rem units, so convert to px (0.68rem ≈ 11px at 16px base)
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let maxW = 36; // minimum

    // Measure header text
    const headerTh = headers[colIndex] as HTMLElement;
    if (headerTh) {
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const headerText = headerTh.textContent || '';
      maxW = Math.max(maxW, ctx.measureText(headerText).width + 24);
    }

    // Measure body cell text content
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    const rows = table.querySelectorAll('tbody tr');
    rows.forEach(row => {
      const cell = row.children[colIndex] as HTMLElement | undefined;
      if (!cell) return;
      // Prefer visible span text (e.g. date overlays) over hidden input values
      const span = cell.querySelector('span');
      const input = cell.querySelector('input:not([style*="opacity"]), select') as HTMLInputElement | null;
      const text = span ? (span.textContent || '') : input ? (input.value || input.placeholder || '') : (cell.textContent || '');
      if (text && text !== '-') {
        const w = ctx.measureText(text).width + 20; // padding + borders
        maxW = Math.max(maxW, w);
      }
    });

    maxW = Math.min(Math.ceil(maxW), 400);
    setColWidths(prev => ({ ...prev, [col]: maxW }));
  };

  const hpwm = hpwpFromDay(shift, period);
  const laborRateById = useMemo(() => {
    const m = new Map<number, number>();
    laborRates.forEach(r => m.set(r.id, Number(r.billable_rate) || 0));
    return m;
  }, [laborRates]);
  const allMonthlyValues = useMemo(() => {
    const map = new Map<number, Record<string, number>>();
    items.forEach(item => {
      map.set(item.id, computeMonthlyValues(item, months, mode, hpwm, laborRateById, markupByCt, period, shopBurdenBillable));
    });
    return map;
  }, [items, months, mode, hpwm, laborRateById, markupByCt, period, shopBurdenBillable]);

  const columnTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    months.forEach(m => {
      const key = periodKey(m, period);
      totals[key] = 0;
      items.forEach(item => {
        totals[key] += allMonthlyValues.get(item.id)?.[key] || 0;
      });
    });
    return totals;
  }, [items, months, period, allMonthlyValues]);

  const maxVal = useMemo(() => {
    let max = 0;
    allMonthlyValues.forEach(vals => {
      Object.values(vals).forEach(v => { if (v > max) max = v; });
    });
    return max;
  }, [allMonthlyValues]);

  // Per-group monthly subtotals for summary rows
  const groupMonthlyTotals = useMemo(() => {
    const map = new Map<number, Record<string, number>>();
    costTypeGroups.forEach(group => {
      const totals: Record<string, number> = {};
      months.forEach(m => {
        const key = periodKey(m, period);
        totals[key] = group.items.reduce((s, item) => s + (allMonthlyValues.get(item.id)?.[key] || 0), 0);
      });
      map.set(group.costType, totals);
    });
    return map;
  }, [costTypeGroups, months, period, allMonthlyValues]);

  const monthColWidth = period === 'week' ? 48 : period === 'quarter' ? 78 : 62;
  const distributionLabel = period === 'week' ? 'Weekly Distribution' : period === 'quarter' ? 'Quarterly Distribution' : 'Monthly Distribution';
  // Compute group widths for spanning headers (skip hidden columns)
  const vw = (col: string) => gv(col) ? (colWidths as any)[col] : 0;
  const estCols = ['estQty', 'estLf', 'uom', 'estHrs', 'estCost', 'estRate', 'estPi'];
  const jtdCols = ['pctComp', 'jtdQty', 'jtdLf', 'jtdHrs', 'jtdCost', 'jtdRate', 'jtdPi'];
  const projCols = ['projQty', 'projLf', 'projHrs', 'projCostField', 'projCostVista', 'projPi'];
  const remCols = ['remQty', 'remLf', 'remHrs', 'remCost', 'remRate', 'unalloc'];
  const billCols = mode === 'billable' ? ['rate', 'gm'] : ['rate'];
  const schedCols = ['start', 'end', 'dur', 'pred', 'contour'];
  const estGroupW = estCols.reduce((s, c) => s + vw(c), 0);
  const jtdGroupW = jtdCols.reduce((s, c) => s + vw(c), 0);
  const projGroupW = projCols.reduce((s, c) => s + vw(c), 0);
  const remGroupW = remCols.reduce((s, c) => s + vw(c), 0);
  const billGroupW = billCols.reduce((s, c) => s + vw(c), 0);
  const schedGroupW = schedCols.reduce((s, c) => s + vw(c), 0);
  const estColSpan = estCols.filter(c => gv(c)).length;
  const jtdColSpan = jtdCols.filter(c => gv(c)).length;
  const projColSpan = projCols.filter(c => gv(c)).length;
  const remColSpan = remCols.filter(c => gv(c)).length;
  const billColSpan = billCols.filter(c => gv(c)).length;
  const schedColSpan = schedCols.filter(c => gv(c)).length;
  const fixedWidth = colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase + vw('ct') + estGroupW + jtdGroupW + projGroupW + remGroupW + billGroupW + schedGroupW;

  const thStyle = (width: number, extra: React.CSSProperties = {}): React.CSSProperties => ({
    width, minWidth: width, maxWidth: width, padding: '0.15rem 0.2rem', textAlign: 'center' as const,
    borderBottom: '1px solid #94a3b8', borderRight: '1px solid #cbd5e1',
    fontSize: '0.68rem', fontWeight: 600,
    whiteSpace: 'nowrap' as const, position: 'relative' as const, color: '#1e293b', overflow: 'hidden' as const,
    background: '#eef2f7',
    ...extra
  });

  const groupHeaderStyle = (_width: number, color: string): React.CSSProperties => ({
    textAlign: 'center' as const, padding: '0.15rem 0',
    fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.5px',
    borderBottom: '1px solid #94a3b8', borderRight: '1px solid #cbd5e1',
    color, background: '#eef2f7'
  });

  const dblClickRef = useRef<{ col: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const handleResizeMouseDown = (col: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (dblClickRef.current && dblClickRef.current.col === col) {
      // Second click within timeout — it's a double-click
      clearTimeout(dblClickRef.current.timer);
      dblClickRef.current = null;
      resizingRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      autofitColumn(col);
      return;
    }
    // First click — start resize but also set a timer for double-click detection
    startResize(col, e);
    dblClickRef.current = {
      col,
      timer: setTimeout(() => { dblClickRef.current = null; }, 300)
    };
  };

  const resizeHandle = (col: string) => (
    <div onMouseDown={e => handleResizeMouseDown(col, e)}
      style={{ position: 'absolute', right: -1, top: 0, bottom: 0, width: '5px', cursor: 'col-resize', zIndex: 1 }}
      onMouseEnter={e => { (e.target as HTMLElement).style.backgroundColor = 'rgba(59,130,246,0.25)'; }}
      onMouseLeave={e => { (e.target as HTMLElement).style.backgroundColor = 'transparent'; }}
    />
  );

  return (
    <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 280px)', border: '1px solid #cbd5e1' }}>
      <table ref={tableRef} style={{ borderCollapse: 'collapse', fontSize: '0.75rem', tableLayout: 'fixed', width: fixedWidth + months.length * monthColWidth }}>
        <colgroup>
          <col style={{ width: colWidths.sel }} />
          <col style={{ width: colWidths.rowNum }} />
          <col style={{ width: colWidths.gcLink }} />
          <col style={{ width: colWidths.phase }} />
          {gv('ct') && <col style={{ width: colWidths.ct }} />}
          {gv('estQty') && <col style={{ width: colWidths.estQty }} />}
          {gv('estLf') && <col style={{ width: colWidths.estLf }} />}
          {gv('uom') && <col style={{ width: colWidths.uom }} />}
          {gv('estHrs') && <col style={{ width: colWidths.estHrs }} />}
          {gv('estCost') && <col style={{ width: colWidths.estCost }} />}
          {gv('estRate') && <col style={{ width: colWidths.estRate }} />}
          {gv('estPi') && <col style={{ width: colWidths.estPi }} />}
          {gv('pctComp') && <col style={{ width: colWidths.pctComp }} />}
          {gv('jtdQty') && <col style={{ width: colWidths.jtdQty }} />}
          {gv('jtdLf') && <col style={{ width: colWidths.jtdLf }} />}
          {gv('jtdHrs') && <col style={{ width: colWidths.jtdHrs }} />}
          {gv('jtdCost') && <col style={{ width: colWidths.jtdCost }} />}
          {gv('jtdRate') && <col style={{ width: colWidths.jtdRate }} />}
          {gv('jtdPi') && <col style={{ width: colWidths.jtdPi }} />}
          {gv('projQty') && <col style={{ width: colWidths.projQty }} />}
          {gv('projLf') && <col style={{ width: colWidths.projLf }} />}
          {gv('projHrs') && <col style={{ width: colWidths.projHrs }} />}
          {gv('projCostField') && <col style={{ width: colWidths.projCostField }} />}
          {gv('projCostVista') && <col style={{ width: colWidths.projCostVista }} />}
          {gv('projPi') && <col style={{ width: colWidths.projPi }} />}
          {gv('remQty') && <col style={{ width: colWidths.remQty }} />}
          {gv('remLf') && <col style={{ width: colWidths.remLf }} />}
          {gv('remHrs') && <col style={{ width: colWidths.remHrs }} />}
          {gv('remCost') && <col style={{ width: colWidths.remCost }} />}
          {gv('remRate') && <col style={{ width: colWidths.remRate }} />}
          {gv('unalloc') && <col style={{ width: colWidths.unalloc }} />}
          {gv('rate') && <col style={{ width: colWidths.rate }} />}
          {mode === 'billable' && <col style={{ width: colWidths.gm }} />}
          {gv('start') && <col style={{ width: colWidths.start }} />}
          {gv('end') && <col style={{ width: colWidths.end }} />}
          {gv('dur') && <col style={{ width: colWidths.dur }} />}
          {gv('pred') && <col style={{ width: colWidths.pred }} />}
          {gv('contour') && <col style={{ width: colWidths.contour }} />}
          {months.map(m => <col key={m.toISOString()} style={{ width: monthColWidth }} />)}
        </colgroup>
        <thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
          {/* Group header row */}
          <tr style={{ background: '#eef2f7' }}>
            <th style={{ ...groupHeaderStyle(colWidths.sel, '#1e293b'), position: 'sticky', left: 0, background: '#eef2f7', zIndex: 6, textAlign: 'center', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}>
              <input type="checkbox" checked={selectedItems.size === items.length && items.length > 0}
                onChange={onToggleAll} style={{ cursor: 'pointer' }} title="Select all" />
            </th>
            <th style={{ ...groupHeaderStyle(colWidths.rowNum, '#1e293b'), position: 'sticky', left: colWidths.sel, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></th>
            <th style={{ ...groupHeaderStyle(colWidths.gcLink, '#1e293b'), position: 'sticky', left: colWidths.sel + colWidths.rowNum, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></th>
            <th style={{ ...groupHeaderStyle(colWidths.phase, '#1e293b'), textAlign: 'left', position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink, background: '#eef2f7', zIndex: 6, padding: '0.15rem 0.5rem', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></th>
            {gv('ct') && <th style={{ ...groupHeaderStyle(colWidths.ct, ctFilter.size > 0 ? '#3b82f6' : '#1e293b'), position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #94a3b8' }}>{ctFilter.size > 0 ? [...ctFilter].sort().map(ct => COST_TYPE_NAMES[ct]?.charAt(0)).join('') : ''}</th>}
            {estColSpan > 0 && <th colSpan={estColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'Estimated')} style={{ ...groupHeaderStyle(estGroupW, '#3b82f6'), background: COL_GROUP.est.hdr, borderLeft: '2px solid #94a3b8', borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>Estimated</th>}
            {jtdColSpan > 0 && <th colSpan={jtdColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'JTD')} style={{ ...groupHeaderStyle(jtdGroupW, '#f59e0b'), background: COL_GROUP.jtd.hdr, borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>JTD</th>}
            {projColSpan > 0 && <th colSpan={projColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'Projected')} style={{ ...groupHeaderStyle(projGroupW, '#10b981'), background: COL_GROUP.proj.hdr, borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>Projected</th>}
            {remColSpan > 0 && <th colSpan={remColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'Remaining')} style={{ ...groupHeaderStyle(remGroupW, '#7c3aed'), background: COL_GROUP.rem.hdr, borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>Remaining</th>}
            {billColSpan > 0 && <th colSpan={billColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'Billing')} style={{ ...groupHeaderStyle(billGroupW, '#db2777'), background: COL_GROUP.bill.hdr, borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>Billing</th>}
            {schedColSpan > 0 && <th colSpan={schedColSpan} onContextMenu={e => gridGroupHeaderContextMenu(e, 'Schedule')} style={{ ...groupHeaderStyle(schedGroupW, '#64748b'), background: COL_GROUP.sched.hdr, borderRight: '2px solid #94a3b8', cursor: 'context-menu' }}>Schedule</th>}
            {months.length > 0 && (
              <th colSpan={months.length} style={groupHeaderStyle(months.length * monthColWidth, '#8b5cf6')}>{distributionLabel}</th>
            )}
          </tr>
          {/* Column header row */}
          <tr style={{ background: '#eef2f7' }}>
            {/* Checkbox column spacer */}
            <th data-col="sel" style={thStyle(colWidths.sel, { position: 'sticky', left: 0, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' })}></th>
            {/* ID column */}
            <th data-col="rowNum" style={thStyle(colWidths.rowNum, { position: 'sticky', left: colWidths.sel, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' })}>ID{resizeHandle('rowNum')}</th>
            <th data-col="gcLink" style={thStyle(colWidths.gcLink, { position: 'sticky', left: colWidths.sel + colWidths.rowNum, background: '#eef2f7', zIndex: 6, fontSize: '0.6rem', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' })}>Link{resizeHandle('gcLink')}</th>
            {/* Fixed columns */}
            <th data-col="phase" style={thStyle(colWidths.phase, { textAlign: 'left', position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink, background: '#eef2f7', zIndex: 6, padding: '0.15rem 0.4rem', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' })}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                <input type="text" value={filterText} onChange={e => onFilterChange(e.target.value)}
                  placeholder="Filter prefix (* = wildcard)" title="Type a phase prefix (e.g. 30) or use * as wildcard (e.g. *labor*, 30*010)" style={{
                    flex: 1, padding: '0.15rem 0.3rem', fontSize: '0.65rem', border: '1px solid #e2e8f0',
                    borderRadius: '3px', background: filterText ? '#fffbeb' : '#fff', color: '#1e293b',
                    outline: 'none', minWidth: 0
                  }} />
                {filterText && (
                  <button onClick={() => onFilterChange('')} style={{
                    background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                    fontSize: '0.7rem', color: '#94a3b8', lineHeight: 1
                  }}>&times;</button>
                )}
                <PrefixFilterDropdown available={availablePrefixes} selected={prefixFilter}
                  onToggle={onPrefixFilterToggle} onClear={onPrefixFilterClear} />
                <button onClick={onSortChange} title={sortDir === 'none' ? 'Sort A-Z' : sortDir === 'asc' ? 'Sort Z-A' : 'Clear sort'}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px',
                    fontSize: '0.65rem', color: sortDir !== 'none' ? '#3b82f6' : '#94a3b8', lineHeight: 1, flexShrink: 0
                  }}>
                  {sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '⇅'}
                </button>
              </div>
              {resizeHandle('phase')}
            </th>
            {gv('ct') && <th data-col="ct" onContextMenu={e => gridHeaderContextMenu(e, 'ct', 'CT')} style={thStyle(colWidths.ct, { position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase, background: '#eef2f7', zIndex: 6, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #94a3b8' })}>
              <CTFilterDropdown selected={ctFilter} onToggle={onCtFilterToggle} onClear={onCtFilterClear} />
              {resizeHandle('ct')}
            </th>}
            {/* Estimated group */}
            {gv('estQty') && <th data-col="estQty" onContextMenu={e => gridHeaderContextMenu(e, 'estQty', 'Est Qty')} style={thStyle(colWidths.estQty, { background: COL_GROUP.est.hdr, borderLeft: '2px solid #94a3b8' })}>Qty{resizeHandle('estQty')}</th>}
            {gv('estLf') && <th data-col="estLf" onContextMenu={e => gridHeaderContextMenu(e, 'estLf', 'Est LF')} style={thStyle(colWidths.estLf, { background: COL_GROUP.est.hdr })}>LF{resizeHandle('estLf')}</th>}
            {gv('uom') && <th data-col="uom" onContextMenu={e => gridHeaderContextMenu(e, 'uom', 'UOM')} style={thStyle(colWidths.uom, { background: COL_GROUP.est.hdr })}>UOM{resizeHandle('uom')}</th>}
            {gv('estHrs') && <th data-col="estHrs" onContextMenu={e => gridHeaderContextMenu(e, 'estHrs', 'Est Hrs')} style={thStyle(colWidths.estHrs, { background: COL_GROUP.est.hdr })}>Hrs{resizeHandle('estHrs')}</th>}
            {gv('estCost') && <th data-col="estCost" onContextMenu={e => gridHeaderContextMenu(e, 'estCost', 'Est Cost')} style={thStyle(colWidths.estCost, { background: COL_GROUP.est.hdr })}>Cost{resizeHandle('estCost')}</th>}
            {gv('estRate') && <th data-col="estRate" onContextMenu={e => gridHeaderContextMenu(e, 'estRate', 'Est Rate')} style={thStyle(colWidths.estRate, { background: COL_GROUP.est.hdr })}>Rate{resizeHandle('estRate')}</th>}
            {gv('estPi') && <th data-col="estPi" onContextMenu={e => gridHeaderContextMenu(e, 'estPi', 'Est PI')} style={thStyle(colWidths.estPi, { background: COL_GROUP.est.hdr, borderRight: '2px solid #94a3b8' })}>PI{resizeHandle('estPi')}</th>}
            {/* JTD group */}
            {gv('pctComp') && <th data-col="pctComp" onContextMenu={e => gridHeaderContextMenu(e, 'pctComp', '%Comp')} style={thStyle(colWidths.pctComp, { background: COL_GROUP.jtd.hdr })}>%Comp{resizeHandle('pctComp')}</th>}
            {gv('jtdQty') && <th data-col="jtdQty" onContextMenu={e => gridHeaderContextMenu(e, 'jtdQty', 'JTD Qty')} style={thStyle(colWidths.jtdQty, { background: COL_GROUP.jtd.hdr })}>Qty{resizeHandle('jtdQty')}</th>}
            {gv('jtdLf') && <th data-col="jtdLf" onContextMenu={e => gridHeaderContextMenu(e, 'jtdLf', 'JTD LF')} style={thStyle(colWidths.jtdLf, { background: COL_GROUP.jtd.hdr })}>LF{resizeHandle('jtdLf')}</th>}
            {gv('jtdHrs') && <th data-col="jtdHrs" onContextMenu={e => gridHeaderContextMenu(e, 'jtdHrs', 'JTD Hrs')} style={thStyle(colWidths.jtdHrs, { background: COL_GROUP.jtd.hdr })}>Hrs{resizeHandle('jtdHrs')}</th>}
            {gv('jtdCost') && <th data-col="jtdCost" onContextMenu={e => gridHeaderContextMenu(e, 'jtdCost', 'JTD Cost')} style={thStyle(colWidths.jtdCost, { background: COL_GROUP.jtd.hdr })}>Cost{resizeHandle('jtdCost')}</th>}
            {gv('jtdRate') && <th data-col="jtdRate" onContextMenu={e => gridHeaderContextMenu(e, 'jtdRate', 'JTD Rate')} style={thStyle(colWidths.jtdRate, { background: COL_GROUP.jtd.hdr })}>Rate{resizeHandle('jtdRate')}</th>}
            {gv('jtdPi') && <th data-col="jtdPi" onContextMenu={e => gridHeaderContextMenu(e, 'jtdPi', 'JTD PI')} style={thStyle(colWidths.jtdPi, { background: COL_GROUP.jtd.hdr, borderRight: '2px solid #94a3b8' })}>PI{resizeHandle('jtdPi')}</th>}
            {/* Projected group */}
            {gv('projQty') && <th data-col="projQty" onContextMenu={e => gridHeaderContextMenu(e, 'projQty', 'Proj Qty')} style={thStyle(colWidths.projQty, { background: COL_GROUP.proj.hdr })}>Qty{resizeHandle('projQty')}</th>}
            {gv('projLf') && <th data-col="projLf" onContextMenu={e => gridHeaderContextMenu(e, 'projLf', 'Proj LF')} style={thStyle(colWidths.projLf, { background: COL_GROUP.proj.hdr })}>LF{resizeHandle('projLf')}</th>}
            {gv('projHrs') && <th data-col="projHrs" onContextMenu={e => gridHeaderContextMenu(e, 'projHrs', 'Proj Hrs')} style={thStyle(colWidths.projHrs, { background: COL_GROUP.proj.hdr })}>Hrs{resizeHandle('projHrs')}</th>}
            {gv('projCostField') && <th data-col="projCostField" onContextMenu={e => gridHeaderContextMenu(e, 'projCostField', 'Cost (Field)')} style={thStyle(colWidths.projCostField, { background: COL_GROUP.proj.hdr, fontSize: '0.6rem' })}>Cost (Field){resizeHandle('projCostField')}</th>}
            {gv('projCostVista') && <th data-col="projCostVista" onContextMenu={e => gridHeaderContextMenu(e, 'projCostVista', 'Cost (Vista)')} style={thStyle(colWidths.projCostVista, { background: COL_GROUP.proj.hdr, fontSize: '0.6rem' })}>Cost (Vista){resizeHandle('projCostVista')}</th>}
            {gv('projPi') && <th data-col="projPi" onContextMenu={e => gridHeaderContextMenu(e, 'projPi', 'Proj PI')} style={thStyle(colWidths.projPi, { background: COL_GROUP.proj.hdr, borderRight: '2px solid #94a3b8' })}>PI{resizeHandle('projPi')}</th>}
            {/* Remaining group */}
            {gv('remQty') && <th data-col="remQty" onContextMenu={e => gridHeaderContextMenu(e, 'remQty', 'Rem Qty')} style={thStyle(colWidths.remQty, { background: COL_GROUP.rem.hdr })}>Qty{resizeHandle('remQty')}</th>}
            {gv('remLf') && <th data-col="remLf" onContextMenu={e => gridHeaderContextMenu(e, 'remLf', 'Rem LF')} style={thStyle(colWidths.remLf, { background: COL_GROUP.rem.hdr })}>LF{resizeHandle('remLf')}</th>}
            {gv('remHrs') && <th data-col="remHrs" onContextMenu={e => gridHeaderContextMenu(e, 'remHrs', 'Rem Hrs')} style={thStyle(colWidths.remHrs, { background: COL_GROUP.rem.hdr })}>Hrs{resizeHandle('remHrs')}</th>}
            {gv('remCost') && <th data-col="remCost" onContextMenu={e => gridHeaderContextMenu(e, 'remCost', 'Rem Cost')} style={thStyle(colWidths.remCost, { background: COL_GROUP.rem.hdr, borderRight: gv('remRate') ? '1px solid #cbd5e1' : gv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8' })}>Cost{resizeHandle('remCost')}</th>}
            {gv('remRate') && <th data-col="remRate" onContextMenu={e => gridHeaderContextMenu(e, 'remRate', 'Rem Rate')} style={thStyle(colWidths.remRate, { background: COL_GROUP.rem.hdr, borderRight: gv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8' })}>Rate{resizeHandle('remRate')}</th>}
            {gv('unalloc') && <th data-col="unalloc" onContextMenu={e => gridHeaderContextMenu(e, 'unalloc', 'Unallocated')} style={thStyle(colWidths.unalloc, { background: COL_GROUP.rem.hdr, borderRight: '2px solid #94a3b8' })}>Unalloc{resizeHandle('unalloc')}</th>}
            {/* Billing group */}
            {gv('rate') && <th data-col="rate" onContextMenu={e => gridHeaderContextMenu(e, 'rate', 'Rate')} style={thStyle(colWidths.rate, { background: COL_GROUP.bill.hdr, borderRight: mode === 'billable' ? '1px solid #e2e8f0' : '2px solid #94a3b8' })}>Rate{resizeHandle('rate')}</th>}
            {mode === 'billable' && <th style={thStyle(colWidths.gm, { background: COL_GROUP.bill.hdr, borderRight: '2px solid #94a3b8', textAlign: 'center' })}>GM%</th>}
            {/* Schedule group */}
            {gv('start') && <th data-col="start" onContextMenu={e => gridHeaderContextMenu(e, 'start', 'Start')} style={thStyle(colWidths.start, { background: COL_GROUP.sched.hdr })}>Start{resizeHandle('start')}</th>}
            {gv('end') && <th data-col="end" onContextMenu={e => gridHeaderContextMenu(e, 'end', 'End')} style={thStyle(colWidths.end, { background: COL_GROUP.sched.hdr })}>End{resizeHandle('end')}</th>}
            {gv('dur') && <th data-col="dur" onContextMenu={e => gridHeaderContextMenu(e, 'dur', 'Days')} style={thStyle(colWidths.dur, { background: COL_GROUP.sched.hdr })}>Days{resizeHandle('dur')}</th>}
            {gv('pred') && <th data-col="pred" onContextMenu={e => gridHeaderContextMenu(e, 'pred', 'Predecessor')} style={thStyle(colWidths.pred, { background: COL_GROUP.sched.hdr })}>Pred{resizeHandle('pred')}</th>}
            {gv('contour') && <th data-col="contour" onContextMenu={e => gridHeaderContextMenu(e, 'contour', 'Contour')} style={thStyle(colWidths.contour, { background: COL_GROUP.sched.hdr, borderRight: '2px solid #94a3b8' })}>Contour{resizeHandle('contour')}</th>}
            {/* Period columns (week / month / quarter) */}
            {months.map(m => (
              <th key={m.toISOString()} style={thStyle(monthColWidth, { borderRight: '1px solid #cbd5e1' })}>
                {periodLabel(m, period)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {costTypeGroups.map(group => {
            const isCollapsed = collapsedGroups.has(group.costType);
            return (
              <React.Fragment key={`ct-${group.costType}`}>
                <CostTypeSummaryRow
                  group={group} isCollapsed={isCollapsed}
                  onToggle={() => onToggleGroup(group.costType)}
                  months={months} period={period} mode={mode}
                  monthlyTotals={groupMonthlyTotals.get(group.costType) || {}}
                  colWidths={colWidths} monthColWidth={monthColWidth}
                  selectedItems={selectedItems}
                  onToggleGroupSelection={() => onToggleGroupSelection(group.costType)}
                  hiddenCols={gridHiddenCols}
                />
                {!isCollapsed && group.items.map(item => (
                  <GridRow key={item.id} item={item} allItems={allItems} months={months} period={period} mode={mode}
                    monthlyVals={allMonthlyValues.get(item.id) || {}} maxVal={maxVal}
                    colWidths={colWidths} monthColWidth={monthColWidth}
                    projectId={projectId}
                    laborRates={laborRates}
                    markupByCt={markupByCt}
                    shopBurdenBillable={shopBurdenBillable}
                    onUpdate={onUpdate} onEdit={onEdit}
                    isSelected={selectedItems.has(item.id)}
                    onToggleSelection={onToggleItem}
                    hiddenCols={gridHiddenCols} />
                ))}
              </React.Fragment>
            );
          })}
          {/* Totals row */}
          {(() => {
            const totEstQty = items.reduce((s, i) => s + parseNum(i.quantity), 0);
            const totEstHrs = items.reduce((s, i) => s + parseNum(i.total_est_hours), 0);
            const totEstCost = items.reduce((s, i) => s + parseNum(i.total_est_cost), 0);
            const totJtdQty = items.reduce((s, i) => s + parseNum(i.quantity_installed), 0);
            const totJtdHrs = items.reduce((s, i) => s + parseNum(i.total_jtd_hours), 0);
            const totJtdCost = items.reduce((s, i) => s + parseNum(i.total_jtd_cost), 0);
            const totPctComp = totEstCost > 0 ? (totJtdCost / totEstCost * 100) : 0;
            // Projected totals: sum each item's projected values (same logic as GridRow)
            const totProjQty = totEstQty; // scope doesn't change
            const totProjHrs = items.reduce((s, i) => {
              const eQ = parseNum(i.quantity);
              const jQ = parseNum(i.quantity_installed);
              const jH = parseNum(i.total_jtd_hours);
              const eH = parseNum(i.total_est_hours);
              const pi = jQ > 0 && jH > 0 ? jQ / jH : 0;
              return s + (pi > 0 ? Math.max(eQ / pi, jH) : jH > eH ? jH : eH);
            }, 0);
            const totProjCostField = items.reduce((s, i) => {
              const pct = parseNum(i.percent_complete);
              const jC = parseNum(i.total_jtd_cost);
              const eC = parseNum(i.total_est_cost);
              const p = pct > 0 ? Math.max(jC / (pct / 100), jC) : jC > eC ? jC : eC;
              return s + p;
            }, 0);
            const totProjCostVista = items.reduce((s, i) => {
              const vPC = parseNum(i.total_projected_cost);
              const jC = parseNum(i.total_jtd_cost);
              return s + (vPC > 0 ? Math.max(vPC, jC) : 0);
            }, 0);
            // Remaining totals: per-line so labor-rate edge cases stay local.
            const totRemCost = items.reduce((s, i) => {
              const vPC = parseNum(i.total_projected_cost);
              if (vPC <= 0) return s;
              return s + Math.max(0, vPC - parseNum(i.total_jtd_cost));
            }, 0);
            const totRemHrs = items.reduce((s, i) => {
              const vPC = parseNum(i.total_projected_cost);
              if (vPC <= 0) return s;
              const jC = parseNum(i.total_jtd_cost);
              const jH = parseNum(i.total_jtd_hours);
              const eC = parseNum(i.total_est_cost);
              const eH = parseNum(i.total_est_hours);
              const jtdRate = jH > 0 ? jC / jH : 0;
              const estRate = eH > 0 ? eC / eH : 0;
              const rate = jtdRate > 0 ? jtdRate : estRate;
              if (rate <= 0) return s;
              const remC = Math.max(0, vPC - jC);
              return s + remC / rate;
            }, 0);
            const totRemQty = items.reduce((s, i) => {
              const eQ = parseNum(i.quantity);
              const jQ = parseNum(i.quantity_installed);
              return s + Math.max(0, eQ - jQ);
            }, 0);
            // Overall schedule rollup
            let totEarliestStart: string | null = null;
            let totLatestEnd: string | null = null;
            items.forEach(i => {
              if (i.start_date && (!totEarliestStart || i.start_date < totEarliestStart)) totEarliestStart = i.start_date;
              if (i.end_date && (!totLatestEnd || i.end_date > totLatestEnd)) totLatestEnd = i.end_date;
            });
            const totDuration = getDuration(totEarliestStart, totLatestEnd);
            const tdTot: React.CSSProperties = { padding: '0.15rem 0.2rem', textAlign: 'center', borderTop: '1px solid #94a3b8', borderRight: '1px solid #cbd5e1', fontSize: '0.65rem', whiteSpace: 'nowrap' };
            return (
              <tr style={{ fontWeight: 600, background: '#f1f5f9' }}>
                <td style={{ position: 'sticky', left: 0, background: '#f1f5f9', zIndex: 2, borderTop: '1px solid #94a3b8', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1', width: colWidths.sel }}></td>
                <td style={{ ...tdTot, width: colWidths.rowNum, position: 'sticky', left: colWidths.sel, background: '#f1f5f9', zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></td>
                <td style={{ ...tdTot, width: colWidths.gcLink, position: 'sticky', left: colWidths.sel + colWidths.rowNum, background: '#f1f5f9', zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></td>
                <td style={{ position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink, background: '#f1f5f9', zIndex: 2, padding: '0.15rem 0.5rem', borderTop: '1px solid #94a3b8', borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1', fontSize: '0.72rem', width: colWidths.phase }}>
                  Totals
                </td>
                {gv('ct') && <td style={{ ...tdTot, width: colWidths.ct, position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase, background: '#f1f5f9', zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #94a3b8' }}></td>}
                {/* Estimated totals */}
                {gv('estQty') && <td style={{ ...tdTot, width: colWidths.estQty, background: COL_GROUP.est.cell, borderLeft: '2px solid #94a3b8' }}>{totEstQty > 0 ? Math.round(totEstQty).toLocaleString() : ''}</td>}
                {gv('estLf') && <td style={{ ...tdTot, width: colWidths.estLf, background: COL_GROUP.est.cell }}>{(() => { const v = items.reduce((s, i) => s + parseNum(i.stratus_qty_lf), 0); return v > 0 ? Math.round(v).toLocaleString() : ''; })()}</td>}
                {gv('uom') && <td style={{ ...tdTot, width: colWidths.uom, background: COL_GROUP.est.cell }}></td>}
                {gv('estHrs') && <td style={{ ...tdTot, width: colWidths.estHrs, background: COL_GROUP.est.cell }}>{fmtHrs(totEstHrs)}</td>}
                {gv('estCost') && <td style={{ ...tdTot, width: colWidths.estCost, background: COL_GROUP.est.cell }}>{fmtCompact(totEstCost)}</td>}
                {gv('estRate') && <td style={{ ...tdTot, width: colWidths.estRate, background: COL_GROUP.est.cell }}>{totEstHrs > 0 ? `$${Math.round(totEstCost / totEstHrs)}/hr` : ''}</td>}
                {gv('estPi') && <td style={{ ...tdTot, width: colWidths.estPi, borderRight: '2px solid #94a3b8', background: COL_GROUP.est.cell }}>{fmtPi(totEstQty, totEstHrs)}</td>}
                {/* JTD totals */}
                {gv('pctComp') && <td style={{ ...tdTot, width: colWidths.pctComp, background: COL_GROUP.jtd.cell }}>{totPctComp > 0 ? `${Math.round(totPctComp)}%` : ''}</td>}
                {gv('jtdQty') && <td style={{ ...tdTot, width: colWidths.jtdQty, background: COL_GROUP.jtd.cell }}>{totJtdQty > 0 ? Math.round(totJtdQty).toLocaleString() : ''}</td>}
                {gv('jtdLf') && <td style={{ ...tdTot, width: colWidths.jtdLf, background: COL_GROUP.jtd.cell }}>{(() => { const v = items.reduce((s, i) => s + parseNum(i.stratus_installed_lf), 0); return v > 0 ? Math.round(v).toLocaleString() : ''; })()}</td>}
                {gv('jtdHrs') && <td style={{ ...tdTot, width: colWidths.jtdHrs, background: COL_GROUP.jtd.cell }}>{fmtHrs(totJtdHrs)}</td>}
                {gv('jtdCost') && <td style={{ ...tdTot, width: colWidths.jtdCost, background: COL_GROUP.jtd.cell }}>{fmtCompact(totJtdCost)}</td>}
                {gv('jtdRate') && <td style={{ ...tdTot, width: colWidths.jtdRate, background: COL_GROUP.jtd.cell }}>{totJtdHrs > 0 ? `$${Math.round(totJtdCost / totJtdHrs)}/hr` : ''}</td>}
                {gv('jtdPi') && (() => { const tEstPi = totEstHrs > 0 ? totEstQty / totEstHrs : 0; const tJtdPi = totJtdHrs > 0 ? totJtdQty / totJtdHrs : 0; const bg = (tEstPi > 0 && tJtdPi > 0) ? (tJtdPi >= tEstPi * 1.02 ? '#C6EFCE' : tJtdPi <= tEstPi * 0.98 ? '#FFC7CE' : COL_GROUP.jtd.cell) : COL_GROUP.jtd.cell; const fg = (tEstPi > 0 && tJtdPi > 0) ? (tJtdPi >= tEstPi * 1.02 ? '#006100' : tJtdPi <= tEstPi * 0.98 ? '#9C0006' : '#1e293b') : '#1e293b'; return <td style={{ ...tdTot, width: colWidths.jtdPi, borderRight: '2px solid #94a3b8', background: bg, color: fg }}>{fmtPi(totJtdQty, totJtdHrs)}</td>; })()}
                {/* Projected totals */}
                {gv('projQty') && <td style={{ ...tdTot, width: colWidths.projQty, background: COL_GROUP.proj.cell }}>{totProjQty > 0 ? Math.round(totProjQty).toLocaleString() : ''}</td>}
                {gv('projLf') && <td style={{ ...tdTot, width: colWidths.projLf, background: COL_GROUP.proj.cell }}>{(() => { const v = items.reduce((s, i) => s + parseNum(i.stratus_qty_lf), 0); return v > 0 ? Math.round(v).toLocaleString() : ''; })()}</td>}
                {gv('projHrs') && <td style={{ ...tdTot, width: colWidths.projHrs, background: COL_GROUP.proj.cell }}>{fmtHrs(totProjHrs)}</td>}
                {gv('projCostField') && (() => { const bl = totProjCostVista > 0 ? totProjCostVista : totEstCost; const pct = bl > 0 ? (totProjCostField - bl) / bl : 0; const bg = pct > 0.01 ? '#FFC7CE' : pct < -0.01 ? '#C6EFCE' : COL_GROUP.proj.cell; const fg = pct > 0.01 ? '#9C0006' : pct < -0.01 ? '#006100' : '#1e293b'; return <td style={{ ...tdTot, width: colWidths.projCostField, background: bg, color: fg }}>{fmtCompact(totProjCostField)}</td>; })()}
                {gv('projCostVista') && (() => { const pct = totEstCost > 0 ? (totProjCostVista - totEstCost) / totEstCost : 0; const bg = pct < -0.01 ? '#C6EFCE' : pct > 0.01 ? '#FFC7CE' : COL_GROUP.proj.cell; const fg = pct < -0.01 ? '#006100' : pct > 0.01 ? '#9C0006' : '#1e293b'; return <td style={{ ...tdTot, width: colWidths.projCostVista, background: bg, color: fg }}>{totProjCostVista > 0 ? fmtCompact(totProjCostVista) : '$0'}</td>; })()}
                {gv('projPi') && <td style={{ ...tdTot, width: colWidths.projPi, borderRight: '2px solid #94a3b8', background: COL_GROUP.proj.cell }}>{fmtPi(totProjQty, totProjHrs)}</td>}
                {/* Remaining totals */}
                {gv('remQty') && <td style={{ ...tdTot, width: colWidths.remQty, background: COL_GROUP.rem.cell }}>{totRemQty > 0 ? Math.round(totRemQty).toLocaleString() : ''}</td>}
                {gv('remLf') && <td style={{ ...tdTot, width: colWidths.remLf, background: COL_GROUP.rem.cell }}>{(() => { const v = items.reduce((s, i) => s + Math.max(0, parseNum(i.stratus_qty_lf) - parseNum(i.stratus_installed_lf)), 0); return v > 0 ? Math.round(v).toLocaleString() : ''; })()}</td>}
                {gv('remHrs') && <td style={{ ...tdTot, width: colWidths.remHrs, background: COL_GROUP.rem.cell }}>{fmtHrs(totRemHrs)}</td>}
                {gv('remCost') && <td style={{ ...tdTot, width: colWidths.remCost, borderRight: gv('remRate') ? '1px solid #cbd5e1' : gv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', background: COL_GROUP.rem.cell }}>{fmtCompact(totRemCost)}</td>}
                {gv('remRate') && <td style={{ ...tdTot, width: colWidths.remRate, borderRight: gv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', background: COL_GROUP.rem.cell }}>{totRemHrs > 0 ? `$${Math.round(totRemCost / totRemHrs)}/hr` : ''}</td>}
                {gv('unalloc') && <td style={{ ...tdTot, width: colWidths.unalloc, borderRight: '2px solid #94a3b8', background: COL_GROUP.rem.cell }}></td>}
                {/* Billing totals */}
                {gv('rate') && <td style={{ ...tdTot, width: colWidths.rate, borderRight: mode === 'billable' ? '1px solid #e2e8f0' : '2px solid #94a3b8', background: COL_GROUP.bill.cell }}></td>}
                {mode === 'billable' && (() => {
                  const totBill = items.reduce((s, i) => s + Object.values(allMonthlyValues.get(i.id) || {}).reduce((a, b) => a + b, 0), 0);
                  const totCostR = items.reduce((s, i) => s + Math.max(0, parseNum(i.total_projected_cost) - parseNum(i.total_jtd_cost)), 0);
                  const gm = totBill > 0 ? (totBill - totCostR) / totBill * 100 : null;
                  return <td style={{ ...tdTot, width: colWidths.gm, borderRight: '2px solid #94a3b8', background: COL_GROUP.bill.cell, textAlign: 'center', fontWeight: 700, color: gm == null ? '#94a3b8' : gm >= 10 ? '#059669' : gm >= 0 ? '#d97706' : '#dc2626' }}>
                    {gm != null ? `${gm.toFixed(1)}%` : '—'}
                  </td>;
                })()}
                {/* Schedule totals */}
                {gv('start') && <td style={{ ...tdTot, width: colWidths.start, background: COL_GROUP.sched.cell, fontSize: '0.63rem' }}>{fmtDateShort(totEarliestStart)}</td>}
                {gv('end') && <td style={{ ...tdTot, width: colWidths.end, background: COL_GROUP.sched.cell, fontSize: '0.63rem' }}>{fmtDateShort(totLatestEnd)}</td>}
                {gv('dur') && <td style={{ ...tdTot, width: colWidths.dur, background: COL_GROUP.sched.cell }}>{totDuration || ''}</td>}
                {gv('pred') && <td style={{ ...tdTot, width: colWidths.pred, background: COL_GROUP.sched.cell }}></td>}
                {gv('contour') && <td style={{ ...tdTot, width: colWidths.contour, borderRight: '2px solid #94a3b8', background: COL_GROUP.sched.cell }}></td>}
                {/* Period totals */}
                {months.map(m => {
                  const key = periodKey(m, period);
                  const total = columnTotals[key] || 0;
                  return (
                    <td key={key} style={{ ...tdTot, width: monthColWidth }}>
                      {total > 0 ? ((mode === 'cost' || mode === 'billable') ? fmtCompact(total) : mode === 'manpower' ? total.toFixed(1) : total.toFixed(0)) : ''}
                    </td>
                  );
                })}
              </tr>
            );
          })()}
        </tbody>
      </table>

      {/* Context menu + Column chooser for Grid */}
      {gridContextMenu && (
        <ColumnContextMenu
          x={gridContextMenu.x} y={gridContextMenu.y}
          colKey={gridContextMenu.key} colLabel={gridContextMenu.label}
          isGroup={gridContextMenu.isGroup}
          onHide={() => gridContextMenu.isGroup ? hideGroupCols(gridContextMenu.label) : toggleGridCol(gridContextMenu.key)}
          onChooser={() => setShowGridChooser(true)}
          onClose={() => setGridContextMenu(null)}
        />
      )}
      {showGridChooser && (
        <ColumnChooserDialog
          columnDefs={GRID_COLUMN_DEFS}
          hiddenCols={gridHiddenCols}
          onToggle={toggleGridCol}
          onToggleGroup={toggleGridColGroup}
          onShowAll={() => setGridHiddenCols(new Set())}
          onClose={() => setShowGridChooser(false)}
        />
      )}
    </div>
  );
};

// Cost type summary row (collapsible group header)
const CostTypeSummaryRow: React.FC<{
  group: CostTypeGroup;
  isCollapsed: boolean;
  onToggle: () => void;
  months: Date[];
  period: Period;
  mode: GridMode;
  monthlyTotals: Record<string, number>;
  colWidths: typeof GRID_COL_DEFAULTS;
  monthColWidth: number;
  selectedItems: Set<number>;
  onToggleGroupSelection: () => void;
  hiddenCols: Set<string>;
}> = ({ group, isCollapsed, onToggle, months, period, mode, monthlyTotals, colWidths, monthColWidth, selectedItems, onToggleGroupSelection, hiddenCols }) => {
  const sv = (col: string) => !hiddenCols.has(col);
  const checkRef = useRef<HTMLInputElement>(null);
  const allSelected = group.items.length > 0 && group.items.every(i => selectedItems.has(i.id));
  const someSelected = group.items.some(i => selectedItems.has(i.id));
  useEffect(() => {
    if (checkRef.current) checkRef.current.indeterminate = someSelected && !allSelected;
  }, [allSelected, someSelected]);

  const tdS: React.CSSProperties = {
    padding: '0.15rem 0.2rem', fontSize: '0.68rem', whiteSpace: 'nowrap',
    textAlign: 'center', fontWeight: 600, color: '#1e293b',
    borderBottom: '1px solid #94a3b8', borderRight: '1px solid #cbd5e1',
    backgroundColor: `${group.color}08`,
  };
  // Opaque equivalent of `${group.color}08` for sticky cells — same visual
  // tint when blended over white, but no transparency so non-sticky cells
  // can't bleed through during horizontal scroll.
  const opaqueTint = (() => {
    const c = group.color || '#cbd5e1';
    const r = parseInt(c.slice(1, 3), 16);
    const g = parseInt(c.slice(3, 5), 16);
    const b = parseInt(c.slice(5, 7), 16);
    const a = 0.031; // matches the `08` alpha
    const blend = (ch: number) => Math.round((1 - a) * 255 + a * ch);
    return `rgb(${blend(r)},${blend(g)},${blend(b)})`;
  })();
  return (
    <tr style={{ cursor: 'pointer', backgroundColor: `${group.color}08` }} onClick={onToggle}>
      {/* Group selection checkbox */}
      <td style={{ ...tdS, textAlign: 'center', width: colWidths.sel, position: 'sticky', left: 0, backgroundColor: opaqueTint, zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}
        onClick={e => e.stopPropagation()}>
        <input ref={checkRef} type="checkbox" checked={allSelected} onChange={onToggleGroupSelection}
          style={{ cursor: 'pointer' }} title={`Select all ${group.name} items`} />
      </td>
      {/* ID (empty for group) */}
      <td style={{ ...tdS, width: colWidths.rowNum, position: 'sticky', left: colWidths.sel, backgroundColor: opaqueTint, zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></td>
      {/* GC Link (empty for group) */}
      <td style={{ ...tdS, width: colWidths.gcLink, position: 'sticky', left: colWidths.sel + colWidths.rowNum, backgroundColor: opaqueTint, zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}></td>
      {/* Phase name - cost type name with chevron */}
      <td style={{
        ...tdS, textAlign: 'left', position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink,
        backgroundColor: opaqueTint, zIndex: 2,
        borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1', padding: '0.4rem 0.5rem', width: colWidths.phase
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{
            display: 'inline-block', transition: 'transform 0.15s',
            transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
            fontSize: '0.6rem', color: '#64748b'
          }}>&#9660;</span>
          <span style={{
            display: 'inline-block', width: '10px', height: '10px',
            borderRadius: '2px', backgroundColor: group.color, flexShrink: 0
          }} />
          <span style={{ fontWeight: 700, fontSize: '0.72rem', color: group.color }}>{group.name}</span>
          <span style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 400 }}>({group.items.length})</span>
        </div>
      </td>
      {sv('ct') && <td style={{ ...tdS, width: colWidths.ct, position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase, backgroundColor: opaqueTint, zIndex: 2, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #94a3b8' }}></td>}
      {/* Estimated */}
      {sv('estQty') && <td style={{ ...tdS, width: colWidths.estQty, backgroundColor: COL_GROUP.est.cell, borderLeft: '2px solid #94a3b8' }}>{group.estQty > 0 ? Math.round(group.estQty).toLocaleString() : ''}</td>}
      {sv('estLf') && <td style={{ ...tdS, width: colWidths.estLf, backgroundColor: COL_GROUP.est.cell }}>{group.estLf > 0 ? Math.round(group.estLf).toLocaleString() : ''}</td>}
      {sv('uom') && <td style={{ ...tdS, width: colWidths.uom, backgroundColor: COL_GROUP.est.cell }}></td>}
      {sv('estHrs') && <td style={{ ...tdS, width: colWidths.estHrs, backgroundColor: COL_GROUP.est.cell }}>{fmtHrs(group.estHrs)}</td>}
      {sv('estCost') && <td style={{ ...tdS, width: colWidths.estCost, backgroundColor: COL_GROUP.est.cell }}>{fmtCompact(group.estCost)}</td>}
      {sv('estRate') && <td style={{ ...tdS, width: colWidths.estRate, backgroundColor: COL_GROUP.est.cell }}>{group.estHrs > 0 ? `$${Math.round(group.estCost / group.estHrs)}/hr` : ''}</td>}
      {sv('estPi') && <td style={{ ...tdS, width: colWidths.estPi, borderRight: '2px solid #94a3b8', backgroundColor: COL_GROUP.est.cell }}>{fmtPi(group.estQty, group.estHrs)}</td>}
      {/* JTD */}
      {sv('pctComp') && <td style={{ ...tdS, width: colWidths.pctComp, backgroundColor: COL_GROUP.jtd.cell }}>{group.pctComp > 0 ? `${Math.round(group.pctComp)}%` : ''}</td>}
      {sv('jtdQty') && <td style={{ ...tdS, width: colWidths.jtdQty, backgroundColor: COL_GROUP.jtd.cell }}>{group.jtdQty > 0 ? Math.round(group.jtdQty).toLocaleString() : ''}</td>}
      {sv('jtdLf') && <td style={{ ...tdS, width: colWidths.jtdLf, backgroundColor: COL_GROUP.jtd.cell }}>{group.jtdLf > 0 ? Math.round(group.jtdLf).toLocaleString() : ''}</td>}
      {sv('jtdHrs') && <td style={{ ...tdS, width: colWidths.jtdHrs, backgroundColor: COL_GROUP.jtd.cell }}>{fmtHrs(group.jtdHrs)}</td>}
      {sv('jtdCost') && <td style={{ ...tdS, width: colWidths.jtdCost, backgroundColor: COL_GROUP.jtd.cell }}>{fmtCompact(group.jtdCost)}</td>}
      {sv('jtdRate') && <td style={{ ...tdS, width: colWidths.jtdRate, backgroundColor: COL_GROUP.jtd.cell }}>{group.jtdHrs > 0 ? `$${Math.round(group.jtdCost / group.jtdHrs)}/hr` : ''}</td>}
      {sv('jtdPi') && (() => { const gEstPi = group.estHrs > 0 ? group.estQty / group.estHrs : 0; const gJtdPi = group.jtdHrs > 0 ? group.jtdQty / group.jtdHrs : 0; const bg = (gEstPi > 0 && gJtdPi > 0) ? (gJtdPi >= gEstPi * 1.02 ? '#C6EFCE' : gJtdPi <= gEstPi * 0.98 ? '#FFC7CE' : COL_GROUP.jtd.cell) : COL_GROUP.jtd.cell; const fg = (gEstPi > 0 && gJtdPi > 0) ? (gJtdPi >= gEstPi * 1.02 ? '#006100' : gJtdPi <= gEstPi * 0.98 ? '#9C0006' : '#1e293b') : '#1e293b'; return <td style={{ ...tdS, width: colWidths.jtdPi, borderRight: '2px solid #94a3b8', backgroundColor: bg, color: fg }}>{fmtPi(group.jtdQty, group.jtdHrs)}</td>; })()}
      {/* Projected (color coded vs estimate) */}
      {sv('projQty') && <td style={{ ...tdS, width: colWidths.projQty, backgroundColor: COL_GROUP.proj.cell }}>{group.projQty > 0 ? Math.round(group.projQty).toLocaleString() : ''}</td>}
      {sv('projLf') && <td style={{ ...tdS, width: colWidths.projLf, backgroundColor: COL_GROUP.proj.cell }}>{group.projLf > 0 ? Math.round(group.projLf).toLocaleString() : ''}</td>}
      {sv('projHrs') && <td style={{ ...tdS, width: colWidths.projHrs, backgroundColor: COL_GROUP.proj.cell, color: group.projHrs > group.estHrs ? '#ef4444' : group.projHrs < group.estHrs ? '#10b981' : '#1e293b' }}>{fmtHrs(group.projHrs)}</td>}
      {sv('projCostField') && (() => { const bl = group.projCostVista > 0 ? group.projCostVista : group.estCost; const pct = bl > 0 ? (group.projCostField - bl) / bl : 0; const bg = pct > 0.01 ? '#FFC7CE' : pct < -0.01 ? '#C6EFCE' : COL_GROUP.proj.cell; const fg = pct > 0.01 ? '#9C0006' : pct < -0.01 ? '#006100' : '#1e293b'; return <td style={{ ...tdS, width: colWidths.projCostField, backgroundColor: bg, color: fg }}>{fmtCompact(group.projCostField)}</td>; })()}
      {sv('projCostVista') && (() => { const pct = group.estCost > 0 ? (group.projCostVista - group.estCost) / group.estCost : 0; const bg = pct < -0.01 ? '#C6EFCE' : pct > 0.01 ? '#FFC7CE' : COL_GROUP.proj.cell; const fg = pct < -0.01 ? '#006100' : pct > 0.01 ? '#9C0006' : '#1e293b'; return <td style={{ ...tdS, width: colWidths.projCostVista, backgroundColor: bg, color: fg }}>{group.projCostVista > 0 ? fmtCompact(group.projCostVista) : '$0'}</td>; })()}
      {sv('projPi') && <td style={{ ...tdS, width: colWidths.projPi, borderRight: '2px solid #94a3b8', backgroundColor: COL_GROUP.proj.cell, color: (() => { const ePi = group.estHrs > 0 ? group.estQty / group.estHrs : 0; const pPi = group.projHrs > 0 ? group.projQty / group.projHrs : 0; return pPi < ePi ? '#ef4444' : pPi > ePi ? '#10b981' : '#1e293b'; })() }}>{fmtPi(group.projQty, group.projHrs)}</td>}
      {/* Remaining */}
      {sv('remQty') && <td style={{ ...tdS, width: colWidths.remQty, backgroundColor: COL_GROUP.rem.cell }}>{group.remQty > 0 ? Math.round(group.remQty).toLocaleString() : ''}</td>}
      {sv('remLf') && <td style={{ ...tdS, width: colWidths.remLf, backgroundColor: COL_GROUP.rem.cell }}>{group.remLf > 0 ? Math.round(group.remLf).toLocaleString() : ''}</td>}
      {sv('remHrs') && <td style={{ ...tdS, width: colWidths.remHrs, backgroundColor: COL_GROUP.rem.cell }}>{fmtHrs(group.remHrs)}</td>}
      {sv('remCost') && <td style={{ ...tdS, width: colWidths.remCost, borderRight: sv('remRate') ? '1px solid #cbd5e1' : sv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', backgroundColor: COL_GROUP.rem.cell }}>{fmtCompact(group.remCost)}</td>}
      {sv('remRate') && <td style={{ ...tdS, width: colWidths.remRate, borderRight: sv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', backgroundColor: COL_GROUP.rem.cell }}>{group.remHrs > 0 ? `$${Math.round(group.remCost / group.remHrs)}/hr` : ''}</td>}
      {sv('unalloc') && <td style={{ ...tdS, width: colWidths.unalloc, borderRight: '2px solid #94a3b8', backgroundColor: COL_GROUP.rem.cell }}></td>}
      {/* Billing */}
      {sv('rate') && <td style={{ ...tdS, width: colWidths.rate, borderRight: mode === 'billable' ? '1px solid #e2e8f0' : '2px solid #94a3b8', backgroundColor: COL_GROUP.bill.cell }}></td>}
      {mode === 'billable' && (() => {
        const grpBill = Object.values(monthlyTotals).reduce((a, b) => a + b, 0);
        const grpCostR = group.remCost;
        const gm = grpBill > 0 ? (grpBill - grpCostR) / grpBill * 100 : null;
        return <td style={{ ...tdS, width: colWidths.gm, borderRight: '2px solid #94a3b8', backgroundColor: COL_GROUP.bill.cell, textAlign: 'center', fontWeight: 600, color: gm == null ? '#94a3b8' : gm >= 10 ? '#059669' : gm >= 0 ? '#d97706' : '#dc2626' }}>
          {gm != null ? `${gm.toFixed(1)}%` : '—'}
        </td>;
      })()}
      {/* Schedule */}
      {sv('start') && <td style={{ ...tdS, width: colWidths.start, textAlign: 'center', fontSize: '0.63rem', backgroundColor: COL_GROUP.sched.cell }}>{fmtDateShort(group.earliestStart)}</td>}
      {sv('end') && <td style={{ ...tdS, width: colWidths.end, textAlign: 'center', fontSize: '0.63rem', backgroundColor: COL_GROUP.sched.cell }}>{fmtDateShort(group.latestEnd)}</td>}
      {sv('dur') && <td style={{ ...tdS, width: colWidths.dur, textAlign: 'center', backgroundColor: COL_GROUP.sched.cell }}>{group.duration || ''}</td>}
      {sv('pred') && <td style={{ ...tdS, width: colWidths.pred, backgroundColor: COL_GROUP.sched.cell }}></td>}
      {sv('contour') && <td style={{ ...tdS, width: colWidths.contour, borderRight: '2px solid #94a3b8', backgroundColor: COL_GROUP.sched.cell }}></td>}
      {/* Period subtotals */}
      {months.map(m => {
        const key = periodKey(m, period);
        const val = monthlyTotals[key] || 0;
        return (
          <td key={key} style={{
            ...tdS, borderRight: '1px solid #cbd5e1', width: monthColWidth,
            backgroundColor: val > 0 ? `${group.color}15` : `${group.color}08`,
            fontSize: '0.63rem'
          }}>
            {val > 0 ? ((mode === 'cost' || mode === 'billable') ? fmtCompact(val) : mode === 'manpower' ? val.toFixed(1) : val.toFixed(0)) : ''}
          </td>
        );
      })}
    </tr>
  );
};

// Titan-styled past-due tooltip — renders via portal, no native title attribute
const PastDueTip: React.FC<{ remCost: number; endDate: string }> = ({ remCost, endDate }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const fmtCost = remCost >= 1e6 ? `$${(remCost / 1e6).toFixed(1)}M` : remCost >= 1e3 ? `$${Math.round(remCost / 1000)}K` : `$${Math.round(remCost)}`;
  const tip = anchor ? createPortal((() => {
    const rect = anchor.getBoundingClientRect();
    const tipWidth = 270;
    const left = Math.min(rect.left, window.innerWidth - tipWidth - 8);
    const below = rect.bottom + 8;
    const arrowLeft = Math.max(8, rect.left - left + rect.width / 2 - 7);
    return (
      <div style={{ position: 'fixed', top: below, left, width: tipWidth, zIndex: 9999, borderRadius: 8, boxShadow: '0 8px 32px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.12)', border: '1.5px solid #e65c00', background: '#fff', pointerEvents: 'none' }}>
        {/* up-arrow notch */}
        <div style={{ position: 'absolute', top: -8, left: arrowLeft, width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderBottom: '8px solid #e65c00' }} />
        <div style={{ background: 'linear-gradient(135deg, #1e2a4a 0%, #2d3f6e 100%)', padding: '8px 12px', borderRadius: '6px 6px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fff' }}>⚠ Past Due — Remaining Cost Unscheduled</span>
        </div>
        <div style={{ padding: '10px 12px', fontSize: '0.72rem', color: '#1e293b', lineHeight: 1.6 }}>
          <div>End date <strong>{endDate}</strong> has passed but <strong style={{ color: '#dc2626' }}>{fmtCost}</strong> in remaining projected cost has no future schedule.</div>
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #f1f5f9', color: '#475569', borderLeft: '3px solid #e65c00', paddingLeft: 8 }}>
            Extend the end date if work is ongoing, or close out the phase in Vista.
          </div>
        </div>
      </div>
    );
  })(), document.body) : null;
  return (
    <>
      <span onMouseEnter={e => setAnchor(e.currentTarget)} onMouseLeave={() => setAnchor(null)}
        style={{ display: 'inline-block', padding: '0 4px', backgroundColor: '#dc2626', color: '#fff', borderRadius: '3px', fontSize: '0.6rem', fontWeight: 700, flexShrink: 0, lineHeight: '1.4', cursor: 'default' }}>
        PAST DUE
      </span>
      {tip}
    </>
  );
};

// Titan-styled no-dates tooltip — renders via portal, for items missing start or end date
const NoDatesTag: React.FC = () => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const tip = anchor ? createPortal((() => {
    const rect = anchor.getBoundingClientRect();
    const tipWidth = 270;
    const left = Math.min(rect.left, window.innerWidth - tipWidth - 8);
    const below = rect.bottom + 8;
    const arrowLeft = Math.max(8, rect.left - left + rect.width / 2 - 7);
    return (
      <div style={{ position: 'fixed', top: below, left, width: tipWidth, zIndex: 9999, borderRadius: 8, boxShadow: '0 8px 32px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.12)', border: '1.5px solid #f59e0b', background: '#fff', pointerEvents: 'none' }}>
        {/* up-arrow notch */}
        <div style={{ position: 'absolute', top: -8, left: arrowLeft, width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderBottom: '8px solid #f59e0b' }} />
        <div style={{ background: 'linear-gradient(135deg, #1e2a4a 0%, #2d3f6e 100%)', padding: '8px 12px', borderRadius: '6px 6px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fff' }}>⚠ No Dates — Cost Cannot Be Scheduled</span>
        </div>
        <div style={{ padding: '10px 12px', fontSize: '0.72rem', color: '#1e293b', lineHeight: 1.6 }}>
          <div>This item has no start or end date. Remaining cost cannot be distributed over time until dates are assigned.</div>
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #f1f5f9', color: '#475569', borderLeft: '3px solid #f59e0b', paddingLeft: 8 }}>
            Assign start and end dates using the date columns or by dragging in the Gantt view.
          </div>
        </div>
      </div>
    );
  })(), document.body) : null;
  return (
    <>
      <span onMouseEnter={e => setAnchor(e.currentTarget)} onMouseLeave={() => setAnchor(null)}
        style={{ display: 'inline-block', padding: '0 4px', backgroundColor: '#f59e0b', color: '#fff', borderRadius: '3px', fontSize: '0.6rem', fontWeight: 700, flexShrink: 0, lineHeight: '1.4', cursor: 'default' }}>
        NO DATES
      </span>
      {tip}
    </>
  );
};

// Grid row with inline editing
const GridRow: React.FC<{
  item: PhaseScheduleItem;
  allItems: PhaseScheduleItem[];
  months: Date[];
  period: Period;
  mode: GridMode;
  monthlyVals: Record<string, number>;
  maxVal: number;
  colWidths: typeof GRID_COL_DEFAULTS;
  monthColWidth: number;
  projectId: number;
  laborRates: ProjectLaborRate[];
  markupByCt: Record<number, number>;
  shopBurdenBillable: number;
  onUpdate: (id: number, data: Partial<PhaseScheduleItem>) => void;
  onEdit: (item: PhaseScheduleItem) => void;
  isSelected: boolean;
  onToggleSelection: (id: number) => void;
  hiddenCols: Set<string>;
}> = React.memo(({ item, allItems, months, period, mode, monthlyVals, maxVal, colWidths, monthColWidth, projectId, laborRates, markupByCt, shopBurdenBillable, onUpdate, onEdit, isSelected, onToggleSelection, hiddenCols }) => {
  const { confirm, toast } = useTitanFeedback();
  const rv = (col: string) => !hiddenCols.has(col);
  const dur = getDuration(item.start_date, item.end_date);
  const dateLocked = (item.linked_resolved_count || 0) > 0;

  // Computed values
  const estQty = parseNum(item.quantity);
  const estHrs = parseNum(item.total_est_hours);
  const estCost = parseNum(item.total_est_cost);
  const jtdQty = parseNum(item.quantity_installed);
  const jtdHrs = parseNum(item.total_jtd_hours);
  const jtdCost = parseNum(item.total_jtd_cost);
  const uomIsLf = (item.quantity_uom || '').toUpperCase() === 'LF';
  const qtyDrivenUoms = new Set(['EA', 'LS', 'LF']);
  const isQtyDrivenUom = qtyDrivenUoms.has((item.quantity_uom || '').toUpperCase());
  // When a UOM is selected, percent complete is derived from installed qty ratio.
  // Blank UOM falls back to Vista's cost-weighted value.
  const pctComp = isQtyDrivenUom && estQty > 0
    ? Math.round(jtdQty / estQty * 100)
    : parseNum(item.percent_complete);
  const piEstQty = uomIsLf && item.stratus_qty_lf != null ? parseNum(item.stratus_qty_lf) : estQty;
  const piJtdQty = uomIsLf && item.stratus_installed_lf != null ? parseNum(item.stratus_installed_lf) : jtdQty;
  const estPi = piEstQty > 0 && estHrs > 0 ? piEstQty / estHrs : 0;
  const jtdPi = piJtdQty > 0 && jtdHrs > 0 ? piJtdQty / jtdHrs : 0;
  // Projected costs: Field = extrapolated from % complete; Vista = from ERP
  const vistaProjCost = parseNum(item.total_projected_cost);
  const projQty = estQty; // scope doesn't change
  const projLf = parseNum(item.stratus_qty_lf);
  const remLf = Math.max(0, parseNum(item.stratus_qty_lf) - parseNum(item.stratus_installed_lf));
  const projHrs = jtdPi > 0 ? Math.max(estQty / jtdPi, jtdHrs) : jtdHrs > estHrs ? jtdHrs : estHrs;
  // Field projection: always calculated from progress
  const projCostField = pctComp > 0 ? Math.max(jtdCost / (pctComp / 100), jtdCost)
    : jtdCost > estCost ? jtdCost
    : estCost;
  // Vista projection: ERP value (0 if not available)
  const projCostVista = vistaProjCost > 0 ? Math.max(vistaProjCost, jtdCost) : 0;
  // Remaining: projected cost (field) − JTD. projCostField always has a value —
  // it falls back to the estimate when Vista has no projection yet.
  const remCost = Math.max(0, projCostField - jtdCost);
  const endDateObj = item.end_date ? ymdToDate(item.end_date) : null;
  const isPastDueWithRemainder = !!(endDateObj && endDateObj < startOfDay(new Date()) && remCost > 0);
  const jtdLaborRate = jtdHrs > 0 ? jtdCost / jtdHrs : 0;
  const estLaborRate = estHrs > 0 ? estCost / estHrs : 0;
  const effLaborRate = jtdLaborRate > 0 ? jtdLaborRate : estLaborRate;
  const remHrs = effLaborRate > 0 ? remCost / effLaborRate : 0;
  const remQty = Math.max(0, projQty - jtdQty);
  // Excel-style conditional shading: 1% tolerance to avoid false positives from rounding
  const costStyle = (proj: number, baseline: number): { background: string; color: string } => {
    if (baseline === 0 || proj === 0) return { background: '', color: '#1e293b' };
    const pct = (proj - baseline) / baseline;
    if (pct > 0.01) return { background: '#FFC7CE', color: '#9C0006' }; // over → pink
    if (pct < -0.01) return { background: '#C6EFCE', color: '#006100' }; // under → green
    return { background: '', color: '#1e293b' }; // neutral
  };

  const handleFieldChange = useCallback((field: string, value: any) => {
    if (field === 'duration') {
      if (value > 0 && item.start_date) {
        const newEnd = format(addDays(ymdToDate(item.start_date)!, value - 1), 'yyyy-MM-dd');
        onUpdate(item.id, { end_date: newEnd } as any);
      }
    } else if (field === 'predecessor') {
      const predRowNum = value ? parseInt(value) : null;
      if (predRowNum === null) {
        onUpdate(item.id, { predecessor_id: null } as any);
        return;
      }
      const predItem = allItems.find(i => i.row_number === predRowNum);
      if (!predItem) return;
      const updates: any = { predecessor_id: predRowNum };
      if (predItem.end_date) {
        updates.start_date = format(addDays(ymdToDate(predItem.end_date)!, 1), 'yyyy-MM-dd');
        if (dur > 0 && updates.start_date) {
          updates.end_date = format(addDays(ymdToDate(updates.start_date)!, dur - 1), 'yyyy-MM-dd');
        }
      }
      onUpdate(item.id, updates);
    } else if (field === 'percent_complete') {
      // Bidirectional: %Comp → calculate JTD Qty from Est Qty
      const pct = Math.round(parseFloat(value) || 0);
      const updates: any = { percent_complete: pct };
      if (estQty > 0) {
        updates.quantity_installed = Math.round(estQty * pct / 100 * 100) / 100;
      }
      onUpdate(item.id, updates);
    } else if (field === 'quantity_installed') {
      // Bidirectional: JTD Qty → calculate %Comp from Est Qty
      const updates: any = { quantity_installed: value ?? 0 };
      if (estQty > 0) {
        updates.percent_complete = Math.round((value ?? 0) / estQty * 100);
      }
      onUpdate(item.id, updates);
    } else {
      onUpdate(item.id, { [field]: value } as any);
    }
  }, [item.id, item.start_date, dur, estQty, allItems, onUpdate]);

  // Inline cell editing state (Cost mode + monthly period only)
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  const skipBlurRef = useRef(false);

  // JTD Qty lock popover state
  const [jtdLockRect, setJtdLockRect] = useState<DOMRect | null>(null);
  const [editingLockedQty, setEditingLockedQty] = useState(false);
  const jtdLockPopoverRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!jtdLockRect) return;
    const handler = (e: MouseEvent) => {
      if (jtdLockPopoverRef.current && !jtdLockPopoverRef.current.contains(e.target as Node)) {
        setJtdLockRect(null);
      }
    };
    const timer = setTimeout(() => document.addEventListener('mousedown', handler), 0);
    return () => { clearTimeout(timer); document.removeEventListener('mousedown', handler); };
  }, [jtdLockRect]);

  const canEditInline = mode === 'cost' && period === 'month';
  const isManualMode = item.use_manual_values ?? false;
  const manualVals: Record<string, number> = (item.manual_monthly_values as Record<string, number>) ?? {};
  const allocatedManual = isManualMode
    ? Object.values(manualVals).reduce((a, b) => a + b, 0)
    : null;
  const unallocated = allocatedManual !== null ? remCost - allocatedManual : null;

  const handleCellClick = useCallback(async (key: string) => {
    if (!canEditInline) {
      if (mode === 'cost') toast.warning('Switch to Monthly view to enter costs manually month-by-month.');
      return;
    }
    if (!isManualMode) {
      const ok = await confirm({
        title: 'Switch to manual entry?',
        message: 'Titan will stop auto-distributing this row based on dates and contour. You\'ll enter costs month-by-month instead. To revert back to auto, click the Unalloc cell in the Remaining group.',
        confirmText: 'Switch to Manual',
      });
      if (!ok) return;
    }
    setEditingCell(key);
    const existing = manualVals[key];
    setCellDraft(existing != null ? String(existing) : '');
  }, [canEditInline, mode, isManualMode, manualVals, confirm, toast]);

  // Commit the current cell value and optionally navigate to an adjacent cell.
  // direction=null → save and close; 'next'/'prev' → save and move; 'cancel' → discard and close.
  const commitCell = useCallback((key: string, draft: string, direction: 'next' | 'prev' | null | 'cancel') => {
    if (direction !== 'cancel') {
      const hasExistingManual = manualVals[key] != null;
      if (draft.trim() !== '' || hasExistingManual) {
        const num = parseFloat(draft.replace(/[^0-9.]/g, '')) || 0;
        const newManual = { ...manualVals, [key]: num };
        onUpdate(item.id, { use_manual_values: true, manual_monthly_values: newManual } as any);
      }
    }

    if (direction === 'next' || direction === 'prev') {
      const currentIdx = months.findIndex(m => periodKey(m, period) === key);
      const nextIdx = direction === 'next' ? currentIdx + 1 : currentIdx - 1;
      if (currentIdx !== -1 && nextIdx >= 0 && nextIdx < months.length) {
        const nextKey = periodKey(months[nextIdx], period);
        setEditingCell(nextKey);
        setCellDraft(manualVals[nextKey] != null ? String(manualVals[nextKey]) : '');
        return;
      }
    }
    setEditingCell(null);
  }, [manualVals, onUpdate, item.id, months, period]);

  const handleCellCancel = useCallback(() => setEditingCell(null), []);

  const tdBase: React.CSSProperties = {
    padding: '0.15rem 0.2rem', borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1',
    fontSize: '0.68rem', overflow: 'hidden'
  };
  const tdData: React.CSSProperties = {
    ...tdBase, textAlign: 'center', color: '#1e293b', whiteSpace: 'nowrap'
  };
  const tdMuted: React.CSSProperties = {
    ...tdBase, textAlign: 'center', color: '#64748b', whiteSpace: 'nowrap'
  };
  const inlineCtrl: React.CSSProperties = {
    padding: '0 0.25rem', fontSize: '0.68rem', border: 'none', borderRadius: 0,
    background: 'transparent', color: '#1e293b', fontFamily: 'inherit',
    cursor: 'pointer', boxSizing: 'border-box' as const, width: '100%', outline: 'none',
    textAlign: 'center' as const
  };

  // Selection-aware background: selected row overrides group tints
  const itemRemBillable = mode === 'billable' ? Object.values(monthlyVals).reduce((a, b) => a + b, 0) : 0;
  const itemRemCost = mode === 'billable' ? Math.max(0, parseNum(item.total_projected_cost) - parseNum(item.total_jtd_cost)) : 0;

  // Billing rate lookup (used for both JTD and est fallback)
  const _rateObj = mode === 'billable' && item.billable_rate_id
    ? laborRates.find(r => r.id === item.billable_rate_id) : undefined;
  const _rateVal = _rateObj ? Number(_rateObj.billable_rate) || 0 : 0;
  const _burden = shopBurdenBillable > 0 && isShopItem(item) ? shopBurdenBillable : 0;

  // JTD billable: hours × rate for labor, cost × markup for others
  const itemJtdBillable = (() => {
    if (mode !== 'billable') return 0;
    const ct = item.cost_types?.[0] || 0;
    const jtdHrs = parseNum(item.total_jtd_hours);
    const jtdC = parseNum(item.total_jtd_cost);
    const mu = markupByCt[ct] || 0;
    if (ct === 1 && _rateVal > 0) return jtdHrs * (_rateVal + _burden);
    return jtdC * (1 + mu / 100);
  })();

  const itemTotalBillable = itemJtdBillable + itemRemBillable;
  // Total cost uses projCostField (same as remCost above) — always has a value
  const itemTotalCost = mode === 'billable' ? projCostField : 0;
  const itemBillable = itemRemBillable; // keep alias for existing Rem Cost cell usage
  const itemGmPct = mode === 'billable' && itemTotalBillable > 0
    ? (itemTotalBillable - itemTotalCost) / itemTotalBillable * 100
    : null;

  // Est and JTD GM% sub-metrics (billable mode only)
  const itemEstGmPct = (() => {
    if (mode !== 'billable') return null;
    const ct = item.cost_types?.[0] || 0;
    const estHrs = parseNum(item.total_est_hours);
    const estC = parseNum(item.total_est_cost);
    if (estC <= 0) return null;
    const estBillable = ct === 1 && _rateVal > 0
      ? estHrs * (_rateVal + _burden)
      : estC * (1 + (markupByCt[ct] || 0) / 100);
    return estBillable > 0 ? (estBillable - estC) / estBillable * 100 : null;
  })();

  const itemJtdGmPct = (() => {
    if (mode !== 'billable' || itemJtdBillable <= 0) return null;
    const jtdC = parseNum(item.total_jtd_cost);
    return (itemJtdBillable - jtdC) / itemJtdBillable * 100;
  })();

  const isUnrated = mode === 'billable' && (item.cost_types?.[0] || 0) === 1 && itemTotalCost > 0 && !item.billable_rate_id;
  const billableRowBg = !isSelected && mode === 'billable' && itemTotalCost > 0
    ? isUnrated || (itemGmPct !== null && itemGmPct < 0) ? '#fef2f2'
    : itemGmPct !== null && itemGmPct < 10 ? '#fffbeb'
    : '#f0fdf4'
    : undefined;
  const isNoDates = !item.start_date || !item.end_date;
  // Past-due overrides billable tint — highest priority row alert
  // No-dates: amber-50 background (lower priority than past-due; skip if billable mode drives bg)
  const rowBg = !isSelected && isPastDueWithRemainder ? '#fef2f2'
    : !isSelected && isNoDates && !isPastDueWithRemainder && mode !== 'billable' ? '#fffbeb'
    : billableRowBg;
  const rowBorderColor = isPastDueWithRemainder ? '#dc2626'
    : billableRowBg ? (isUnrated || (itemGmPct !== null && itemGmPct < 0) ? '#dc2626' : itemGmPct !== null && itemGmPct < 10 ? '#d97706' : '#10b981')
    : isNoDates ? '#f59e0b'
    : undefined;

  const bg = (tint: string) => isSelected ? '#eff6ff' : tint;
  // Editable cell = white, Read-only cell = group tint
  const editBg = bg('#fff');

  return (
    <tr style={{ backgroundColor: isSelected ? '#eff6ff' : rowBg }}>
      {/* Selection checkbox */}
      <td style={{ ...tdBase, textAlign: 'center', width: colWidths.sel, position: 'sticky', left: 0, backgroundColor: isSelected ? '#eff6ff' : '#fff', zIndex: 1, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}>
        <input type="checkbox" checked={isSelected} onChange={() => onToggleSelection(item.id)} style={{ cursor: 'pointer' }} />
      </td>
      {/* Row number (ID) */}
      <td style={{ ...tdBase, textAlign: 'center', width: colWidths.rowNum, fontSize: '0.63rem', color: '#64748b', position: 'sticky', left: colWidths.sel, backgroundColor: isSelected ? '#eff6ff' : '#fff', zIndex: 1, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}>
        {item.row_number}
      </td>
      {/* GC schedule link */}
      <td style={{ ...tdBase, textAlign: 'center', width: colWidths.gcLink, position: 'sticky', left: colWidths.sel + colWidths.rowNum, backgroundColor: isSelected ? '#eff6ff' : '#fff', zIndex: 1, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1' }}>
        <PhaseGCLinkChips item={item} projectId={projectId} variant="badge" compact />
      </td>
      {/* Phase name - click to open edit panel */}
      <td style={{ ...tdBase, position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink, backgroundColor: isSelected ? '#eff6ff' : rowBg ?? '#fff', zIndex: 1, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #cbd5e1', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: colWidths.phase, maxWidth: colWidths.phase, cursor: 'pointer', fontSize: '0.7rem', color: '#1e293b',
        borderLeft: rowBorderColor ? `3px solid ${rowBorderColor}` : undefined }}
        onClick={() => onEdit(item)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
          {item.cost_types?.map(ct => (
            <span key={ct} style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', backgroundColor: COST_TYPE_COLORS[ct], flexShrink: 0 }} title={COST_TYPE_NAMES[ct]} />
          ))}
          {isPastDueWithRemainder && (
            <PastDueTip remCost={remCost} endDate={item.end_date!} />
          )}
          {isNoDates && !isPastDueWithRemainder && (
            <NoDatesTag />
          )}
          {item.has_provisional && (
            <span title="Provisional phase code — not yet from Vista" style={{ display: 'inline-block', padding: '0 4px', backgroundColor: '#fef9c3', color: '#854d0e', borderRadius: '3px', fontSize: '0.6rem', fontWeight: 700, flexShrink: 0, lineHeight: '1.2' }}>PROV</span>
          )}
          {item.phase_code_display && (
            <span style={{ color: '#64748b', flexShrink: 0 }}>{item.phase_code_display} -</span>
          )}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
        </div>
      </td>
      {/* Cost Types (read-only) */}
      {rv('ct') && <td style={{ ...tdBase, textAlign: 'center', fontSize: '0.6rem', color: '#64748b', width: colWidths.ct, position: 'sticky', left: colWidths.sel + colWidths.rowNum + colWidths.gcLink + colWidths.phase, backgroundColor: isSelected ? '#eff6ff' : '#fff', zIndex: 1, borderRight: 'none', boxShadow: 'inset -1px 0 0 0 #94a3b8' }}>
        {item.cost_types?.map(ct => COST_TYPE_NAMES[ct]?.charAt(0)).join('')}
      </td>}

      {/* === ESTIMATED GROUP === */}
      {rv('estQty') && <td style={{ ...tdBase, width: colWidths.estQty, background: editBg, borderLeft: '2px solid #94a3b8' }}>
        <input key={`qty-${item.id}-${item.quantity}`} type="text" defaultValue={parseNum(item.quantity) ? Math.round(parseNum(item.quantity)).toLocaleString() : ''} placeholder="-"
          onFocus={e => {
            e.target.value = e.target.value.replace(/,/g, '');
            e.target.type = 'number';
            e.target.select();
          }}
          onBlur={e => {
            const v = e.target.value ? parseFloat(e.target.value) : null;
            const rounded = v !== null ? Math.round(v) : null;
            e.target.type = 'text';
            e.target.value = rounded ? rounded.toLocaleString() : '';
            if (v !== parseNum(item.quantity)) handleFieldChange('quantity', v);
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          style={{ ...inlineCtrl, textAlign: 'center' }}
        />
      </td>}
      {rv('estLf') && <td style={{ ...tdData, width: colWidths.estLf, background: bg(COL_GROUP.est.cell) }}>{item.stratus_qty_lf != null ? Math.round(parseNum(item.stratus_qty_lf)).toLocaleString() : '-'}</td>}
      {rv('uom') && <td style={{ ...tdBase, width: colWidths.uom, background: editBg }}>
        <select value={item.quantity_uom || ''} onChange={e => handleFieldChange('quantity_uom', e.target.value || null)}
          style={{ ...inlineCtrl }}>
          <option value="">-</option>
          {UOM_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
        </select>
      </td>}
      {rv('estHrs') && <td style={{ ...tdData, width: colWidths.estHrs, background: bg(COL_GROUP.est.cell) }}>{fmtHrs(estHrs)}</td>}
      {rv('estCost') && <td style={{ ...tdData, fontWeight: 500, width: colWidths.estCost, background: bg(COL_GROUP.est.cell) }}>{fmtCompact(estCost)}</td>}
      {rv('estRate') && <td style={{ ...tdMuted, width: colWidths.estRate, background: bg(COL_GROUP.est.cell) }}>
        {(item.cost_types?.[0] || 0) === 1 && estLaborRate > 0 ? `$${Math.round(estLaborRate)}/hr` : '—'}
      </td>}
      {rv('estPi') && <td style={{ ...tdMuted, width: colWidths.estPi, borderRight: '2px solid #94a3b8', background: bg(COL_GROUP.est.cell) }}>{fmtPi(piEstQty, estHrs)}</td>}

      {/* === JTD GROUP === */}
      {rv('pctComp') && <td style={{ ...tdBase, width: colWidths.pctComp, background: editBg }}>
        <input key={`pct-${item.id}-${Math.round(pctComp)}`}
          type="text" defaultValue={pctComp > 0 ? `${Math.round(pctComp)}%` : ''} placeholder="-"
          onFocus={e => {
            const raw = e.target.value.replace('%', '');
            e.target.value = raw;
            e.target.type = 'number';
            e.target.select();
          }}
          onBlur={e => {
            const v = e.target.value ? parseFloat(e.target.value) : 0;
            const rounded = Math.round(v);
            e.target.type = 'text';
            e.target.value = rounded > 0 ? `${rounded}%` : '';
            if (rounded !== Math.round(pctComp)) handleFieldChange('percent_complete', rounded);
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          style={{ ...inlineCtrl, textAlign: 'center' }}
        />
      </td>}
      {rv('jtdQty') && <td style={{ ...tdBase, width: colWidths.jtdQty, background: editBg, position: 'relative' }}>
        {item.weekly_entry_count > 0 && !editingLockedQty ? (
          <>
            <div style={{ ...inlineCtrl, display: 'flex', alignItems: 'center', paddingRight: 2 }}>
              <span style={{ flex: 1, textAlign: 'center' }}>{jtdQty > 0 ? Math.round(jtdQty).toLocaleString() : '-'}</span>
              <span
                title="Managed by Weekly Production"
                onClick={e => setJtdLockRect((e.currentTarget as HTMLElement).closest('td')!.getBoundingClientRect())}
                style={{ fontSize: '0.6rem', cursor: 'pointer', flexShrink: 0, lineHeight: 1 }}>🔒</span>
            </div>
            {jtdLockRect && createPortal(
              <div ref={jtdLockPopoverRef} style={{
                position: 'fixed',
                top: jtdLockRect.top - 8,
                left: jtdLockRect.left + jtdLockRect.width / 2,
                transform: 'translate(-50%, -100%)',
                zIndex: 9999,
                width: 240,
                background: '#1e293b',
                border: '1px solid #f97316',
                borderRadius: 6,
                boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
                padding: '10px 12px',
                fontSize: '0.75rem',
                color: '#f1f5f9',
              }}>
                <div style={{ marginBottom: 8, lineHeight: 1.4 }}>
                  This quantity is summed from <strong>{item.weekly_entry_count}</strong> Weekly Production {item.weekly_entry_count === 1 ? 'entry' : 'entries'}. Editing here will override those entries and <strong>the Weekly Production values will be lost</strong>.
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                  <button onClick={() => setJtdLockRect(null)}
                    style={{ padding: '3px 10px', fontSize: '0.72rem', border: '1px solid #475569', background: 'transparent', color: '#94a3b8', borderRadius: 4, cursor: 'pointer' }}>
                    Cancel
                  </button>
                  <button onClick={() => { setJtdLockRect(null); setEditingLockedQty(true); }}
                    style={{ padding: '3px 10px', fontSize: '0.72rem', border: 'none', background: '#f97316', color: 'white', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}>
                    Edit Anyway
                  </button>
                </div>
                <div style={{ position: 'absolute', bottom: -6, left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '6px solid #f97316' }} />
              </div>,
              document.body
            )}
          </>
        ) : (
          <input key={`qi-${item.id}-${item.quantity_installed}`}
            type="text" defaultValue={parseNum(item.quantity_installed) ? Math.round(parseNum(item.quantity_installed)).toLocaleString() : ''} placeholder="-"
            autoFocus={editingLockedQty}
            onFocus={e => {
              e.target.value = e.target.value.replace(/,/g, '');
              e.target.type = 'number';
              e.target.select();
            }}
            onBlur={e => {
              const v = e.target.value ? parseFloat(e.target.value) : null;
              const rounded = v !== null ? Math.round(v) : null;
              e.target.type = 'text';
              e.target.value = rounded ? rounded.toLocaleString() : '';
              if (v !== parseNum(item.quantity_installed)) handleFieldChange('quantity_installed', v ?? 0);
              setEditingLockedQty(false);
            }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            style={{ ...inlineCtrl, textAlign: 'center' }}
          />
        )}
      </td>}
      {rv('jtdLf') && <td style={{ ...tdData, width: colWidths.jtdLf, background: bg(COL_GROUP.jtd.cell) }}>{item.stratus_installed_lf != null ? Math.round(parseNum(item.stratus_installed_lf)).toLocaleString() : '-'}</td>}
      {rv('jtdHrs') && <td style={{ ...tdData, width: colWidths.jtdHrs, background: bg(COL_GROUP.jtd.cell) }}>{fmtHrs(jtdHrs)}</td>}
      {rv('jtdCost') && <td style={{ ...tdData, width: colWidths.jtdCost, background: bg(COL_GROUP.jtd.cell) }}>{fmtCompact(jtdCost)}</td>}
      {rv('jtdRate') && <td style={{ ...tdMuted, width: colWidths.jtdRate, background: bg(COL_GROUP.jtd.cell) }}>
        {(item.cost_types?.[0] || 0) === 1 && jtdLaborRate > 0 ? `$${Math.round(jtdLaborRate)}/hr` : '—'}
      </td>}
      {rv('jtdPi') && (() => {
        const piBg = (estPi > 0 && jtdPi > 0)
          ? (jtdPi >= estPi * 1.02 ? '#C6EFCE' : jtdPi <= estPi * 0.98 ? '#FFC7CE' : bg(COL_GROUP.jtd.cell))
          : bg(COL_GROUP.jtd.cell);
        const piFg = (estPi > 0 && jtdPi > 0)
          ? (jtdPi >= estPi * 1.02 ? '#006100' : jtdPi <= estPi * 0.98 ? '#9C0006' : '#64748b')
          : '#64748b';
        return <td style={{ ...tdMuted, width: colWidths.jtdPi, borderRight: '2px solid #94a3b8', background: piBg, color: piFg }}>{fmtPi(piJtdQty, jtdHrs)}</td>;
      })()}

      {/* === PROJECTED GROUP === */}
      {rv('projQty') && <td style={{ ...tdMuted, width: colWidths.projQty, background: bg(COL_GROUP.proj.cell) }}>
        {projQty > 0 ? Math.round(projQty).toLocaleString() : '-'}
      </td>}
      {rv('projLf') && <td style={{ ...tdMuted, width: colWidths.projLf, background: bg(COL_GROUP.proj.cell) }}>
        {projLf > 0 ? Math.round(projLf).toLocaleString() : '-'}
      </td>}
      {rv('projHrs') && <td style={{ ...tdMuted, width: colWidths.projHrs, background: bg(COL_GROUP.proj.cell), color: projHrs > estHrs ? '#ef4444' : projHrs < estHrs ? '#10b981' : '#64748b' }}>
        {fmtHrs(projHrs)}
      </td>}
      {rv('projCostField') && (() => { const cs = costStyle(projCostField, projCostVista > 0 ? projCostVista : estCost); return <td style={{ ...tdData, width: colWidths.projCostField, fontWeight: 500, background: cs.background || bg(COL_GROUP.proj.cell), color: cs.color }}>{fmtCompact(projCostField)}</td>; })()}
      {rv('projCostVista') && (() => { const cs = projCostVista > 0 ? costStyle(projCostVista, estCost) : estCost > 0 ? { background: '#C6EFCE', color: '#006100' } : { background: '', color: '#cbd5e1' }; return <td style={{ ...tdData, width: colWidths.projCostVista, background: cs.background || bg(COL_GROUP.proj.cell), color: cs.color }}>{projCostVista > 0 ? fmtCompact(projCostVista) : '$0'}</td>; })()}
      {rv('projPi') && <td style={{ ...tdMuted, width: colWidths.projPi, borderRight: '2px solid #94a3b8', background: bg(COL_GROUP.proj.cell), color: (() => { const ePi = estHrs > 0 ? estQty / estHrs : 0; const pPi = projHrs > 0 ? projQty / projHrs : 0; return pPi < ePi ? '#ef4444' : pPi > ePi ? '#10b981' : '#64748b'; })() }}>
        {fmtPi(projQty, projHrs)}
      </td>}

      {/* === REMAINING GROUP === */}
      {rv('remQty') && <td style={{ ...tdMuted, width: colWidths.remQty, background: bg(COL_GROUP.rem.cell) }}>
        {remQty > 0 ? Math.round(remQty).toLocaleString() : '-'}
      </td>}
      {rv('remLf') && <td style={{ ...tdMuted, width: colWidths.remLf, background: bg(COL_GROUP.rem.cell) }}>
        {remLf > 0 ? Math.round(remLf).toLocaleString() : '-'}
      </td>}
      {rv('remHrs') && <td style={{ ...tdMuted, width: colWidths.remHrs, background: bg(COL_GROUP.rem.cell) }}>
        {fmtHrs(remHrs)}
      </td>}
      {rv('remCost') && <td style={{ ...tdData, width: colWidths.remCost, borderRight: rv('remRate') ? '1px solid #cbd5e1' : rv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', fontWeight: 500, background: bg(COL_GROUP.rem.cell) }}>
        {fmtCompact(remCost)}
      </td>}
      {rv('remRate') && <td style={{ ...tdMuted, width: colWidths.remRate, borderRight: rv('unalloc') ? '1px solid #cbd5e1' : '2px solid #94a3b8', background: bg(COL_GROUP.rem.cell) }}>
        {(item.cost_types?.[0] || 0) === 1 && effLaborRate > 0 ? `$${Math.round(effLaborRate)}/hr` : '—'}
      </td>}
      {rv('unalloc') && mode === 'cost' && (() => {
        const over = unallocated !== null && unallocated < -0.005;
        const done = unallocated !== null && Math.abs(unallocated) < 0.005;
        const color = unallocated === null ? '#94a3b8'
          : over ? '#dc2626'
          : done ? '#059669'
          : '#d97706';
        const label = unallocated === null ? 'Auto'
          : over ? `${fmtCompact(Math.abs(unallocated))} over`
          : done ? '✓ Manual'
          : fmtCompact(unallocated);
        const cellBg = unallocated === null ? undefined
          : over ? '#fef2f2'
          : done ? '#f0fdf4'
          : '#fffbeb';
        const tip = unallocated === null
          ? 'Auto-distributed via contour. Click any month cell to switch to manual entry.'
          : over ? 'Over-allocated: reduce some month values'
          : done ? 'Manual — fully allocated. Click to revert to auto.'
          : `${fmtCompact(unallocated)} remaining to allocate`;
        const isManual = unallocated !== null;
        const handleRevertToAuto = async () => {
          const ok = await confirm({
            title: 'Revert to auto-distribution?',
            message: 'All manually-entered month values for this row will be cleared. Titan will resume distributing the remaining cost automatically based on the start/end dates and contour.',
            confirmText: 'Revert to Auto',
            danger: true,
          });
          if (ok) onUpdate(item.id, { use_manual_values: false, manual_monthly_values: null } as any);
        };
        return (
          <td
            title={isManual ? 'Click to revert to auto-distribution' : tip}
            onClick={isManual ? handleRevertToAuto : undefined}
            style={{ ...tdData, width: colWidths.unalloc, borderRight: '2px solid #94a3b8', fontWeight: 600, color, background: cellBg ?? bg(COL_GROUP.rem.cell), fontSize: '0.65rem', cursor: isManual ? 'pointer' : 'default' }}
          >
            {label}
          </td>
        );
      })()}
      {rv('unalloc') && mode !== 'cost' && (
        <td style={{ ...tdMuted, width: colWidths.unalloc, borderRight: '2px solid #94a3b8', background: bg(COL_GROUP.rem.cell) }}></td>
      )}

      {/* === BILLING GROUP (Rate dropdown — labor lines only) === */}
      {rv('rate') && (() => {
        const isLabor = (item.cost_types?.[0] || 0) === 1;
        const rateBorder = mode === 'billable' ? '1px solid #e2e8f0' : '2px solid #94a3b8';
        if (!isLabor) {
          return (
            <td style={{ ...tdMuted, width: colWidths.rate, borderRight: rateBorder, background: bg(COL_GROUP.bill.cell), color: '#cbd5e1' }}>—</td>
          );
        }
        const isShop = isShopItem(item);
        const burden = isShop && shopBurdenBillable > 0 ? shopBurdenBillable : 0;
        return (
          <td style={{ ...tdBase, width: colWidths.rate, borderRight: rateBorder, background: bg(COL_GROUP.bill.cell) }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <select
                value={item.billable_rate_id ?? ''}
                onChange={e => {
                  const v = e.target.value === '' ? null : parseInt(e.target.value, 10);
                  if (v !== (item.billable_rate_id ?? null)) onUpdate(item.id, { billable_rate_id: v });
                }}
                style={{ ...inlineCtrl, flex: 1, minWidth: 0 }}
                title={item.billable_rate_id ? undefined : 'No rate assigned — line is unrated in $ Billable mode'}
              >
                <option value="">— unrated —</option>
                {laborRates.map(r => {
                  const base = Number(r.billable_rate).toFixed(0);
                  const effective = burden > 0 ? ` + $${burden.toFixed(0)} = $${(Number(r.billable_rate) + burden).toFixed(0)}/hr` : `/hr`;
                  return <option key={r.id} value={r.id}>{r.label} (${base}{effective})</option>;
                })}
              </select>
              {burden > 0 && item.billable_rate_id && (
                <span title={`+$${burden.toFixed(0)}/hr shop burden included`}
                  style={{ fontSize: '0.58rem', color: '#92400e', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 3, padding: '1px 4px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  +${burden.toFixed(0)}
                </span>
              )}
            </div>
          </td>
        );
      })()}
      {/* GM% cell — billable mode only */}
      {mode === 'billable' && (() => {
        const cellBg = bg(COL_GROUP.bill.cell);
        const gmColor = (v: number | null) => v == null ? '#94a3b8' : v >= 10 ? '#059669' : v >= 0 ? '#d97706' : '#dc2626';
        if (isUnrated) {
          return <td style={{ ...tdMuted, width: colWidths.gm, borderRight: '2px solid #94a3b8', background: cellBg, textAlign: 'center', fontSize: '0.62rem', fontWeight: 600, color: '#dc2626' }}>Unrated</td>;
        }
        if (itemTotalCost <= 0) {
          return <td style={{ ...tdMuted, width: colWidths.gm, borderRight: '2px solid #94a3b8', background: cellBg, color: '#cbd5e1', textAlign: 'center' }}>—</td>;
        }
        return <td style={{ ...tdMuted, width: colWidths.gm, borderRight: '2px solid #94a3b8', background: cellBg, textAlign: 'center', padding: '2px 4px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.72rem', color: gmColor(itemGmPct) }}>{itemGmPct != null ? `${itemGmPct.toFixed(1)}%` : '—'}</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 1 }}>
            <span style={{ fontSize: '0.57rem', color: gmColor(itemEstGmPct) }} title="Est GM%: billable at current rates vs est cost">
              E:{itemEstGmPct != null ? `${itemEstGmPct.toFixed(0)}%` : '—'}
            </span>
            <span style={{ fontSize: '0.57rem', color: '#cbd5e1' }}>|</span>
            <span style={{ fontSize: '0.57rem', color: gmColor(itemJtdGmPct) }} title="JTD GM%: billable on JTD hours vs JTD cost">
              J:{itemJtdGmPct != null ? `${itemJtdGmPct.toFixed(0)}%` : '—'}
            </span>
          </div>
        </td>;
      })()}

      {/* === SCHEDULE GROUP === */}
      {rv('start') && <td style={{ ...tdBase, textAlign: 'center', width: colWidths.start, background: dateLocked ? '#f1f5f9' : editBg, position: 'relative' as const }}
        title={dateLocked ? 'Date is driven by linked GC schedule activities — unlink from the Link column to edit manually.' : undefined}>
        <span style={{ fontSize: '0.68rem', color: item.start_date ? '#1e293b' : '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {dateLocked && <span style={{ color: '#0891b2' }}>🔗</span>}
          {fmtDateShort(item.start_date) || '-'}
        </span>
        {!dateLocked && (
          <input type="date" className="date-no-icon" value={fmtDate(item.start_date)}
            onChange={e => handleFieldChange('start_date', e.target.value || null)}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }} />
        )}
      </td>}
      {rv('end') && <td style={{ ...tdBase, textAlign: 'center', width: colWidths.end, background: dateLocked ? '#f1f5f9' : editBg, position: 'relative' as const }}
        title={dateLocked ? 'Date is driven by linked GC schedule activities — unlink from the Link column to edit manually.' : undefined}>
        <span style={{ fontSize: '0.68rem', color: item.end_date ? '#1e293b' : '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {dateLocked && <span style={{ color: '#0891b2' }}>🔗</span>}
          {fmtDateShort(item.end_date) || '-'}
        </span>
        {!dateLocked && (
          <input type="date" className="date-no-icon" value={fmtDate(item.end_date)}
            onChange={e => handleFieldChange('end_date', e.target.value || null)}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }} />
        )}
      </td>}
      {rv('dur') && <td style={{ ...tdBase, width: colWidths.dur, background: editBg }}>
        <input type="number" defaultValue={dur || ''} min={1} placeholder="-"
          onFocus={e => e.target.select()}
          onBlur={e => {
            const v = parseInt(e.target.value) || 0;
            if (v > 0 && v !== dur) handleFieldChange('duration', v);
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          style={{ ...inlineCtrl, textAlign: 'center' }}
        />
      </td>}
      {rv('pred') && <td style={{ ...tdBase, width: colWidths.pred, background: editBg }}>
        <input key={`pred-${item.id}-${item.predecessor_id}`}
          type="text" inputMode="numeric" pattern="[0-9]*" defaultValue={item.predecessor_id || ''} placeholder="-"
          onFocus={e => e.target.select()}
          onBlur={e => {
            const v = e.target.value ? parseInt(e.target.value) : null;
            if (v !== (item.predecessor_id || null)) handleFieldChange('predecessor', v);
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          style={{ ...inlineCtrl, textAlign: 'center' }}
        />
      </td>}
      {rv('contour') && <td style={{ ...tdBase, borderRight: '2px solid #94a3b8', width: colWidths.contour, background: editBg }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          <ContourVisual contour={(item.contour_type || 'flat') as ContourType} />
          <select value={item.contour_type || 'flat'} onChange={e => handleFieldChange('contour_type', e.target.value)}
            style={{ ...inlineCtrl }}>
            {contourOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
        </div>
      </td>}

      {/* Monthly value columns */}
      {months.map(m => {
        const key = periodKey(m, period);
        const val = monthlyVals[key] || 0;
        const intensity = maxVal > 0 ? val / maxVal : 0;
        const isEditing = editingCell === key;
        const hasManualEntry = isManualMode && manualVals[key] != null;
        const rowPartiallyAllocated = isManualMode && unallocated !== null && unallocated > 0.005;
        const bgColor = val > 0
          ? `rgba(59, 130, 246, ${0.05 + intensity * 0.25})`
          : rowPartiallyAllocated
            ? 'rgba(254, 202, 202, 0.35)'
            : (billableRowBg ?? 'transparent');
        // Live preview: unallocated remaining as user types into this cell
        const previewDraftNum = isEditing ? (parseFloat(cellDraft.replace(/[^0-9.]/g, '')) || 0) : 0;
        const otherAllocated = Object.entries(manualVals).filter(([k]) => k !== key).reduce((s, [, v]) => s + v, 0);
        const previewUnalloc = remCost - otherAllocated - previewDraftNum;
        const previewOver = previewUnalloc < -0.005;
        const previewFull = Math.abs(previewUnalloc) < 0.005;
        const cellIsEmpty = isEditing && cellDraft.trim() === '';
        const tooltipColor = previewOver ? '#ef4444' : previewFull ? '#10b981' : '#f8fafc';
        const tooltipLabel = previewOver
          ? `${fmtCompact(Math.abs(previewUnalloc))} over budget`
          : previewFull ? '✓ Fully allocated'
          : cellIsEmpty && previewUnalloc > 0.005
          ? `↵ Enter to fill ${fmtCompact(previewUnalloc)}`
          : `${fmtCompact(previewUnalloc)} remaining`;

        return (
          <td key={key}
            onClick={() => handleCellClick(key)}
            style={{
              padding: '0.15rem 0.2rem', textAlign: 'center',
              borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1',
              borderLeft: hasManualEntry ? '2px solid #f59e0b' : undefined,
              fontSize: '0.63rem', backgroundColor: bgColor,
              whiteSpace: 'nowrap', width: monthColWidth,
              color: val > 0 ? '#1e293b' : '#cbd5e1',
              cursor: canEditInline ? 'text' : 'default',
              position: isEditing ? 'relative' : undefined,
              overflow: isEditing ? 'visible' : undefined,
              zIndex: isEditing ? 10 : undefined,
            }}
          >
            {isEditing && (
              <div style={{
                position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
                backgroundColor: '#0f172a', color: tooltipColor,
                padding: '0.2rem 0.5rem', borderRadius: '4px',
                fontSize: '0.62rem', fontWeight: 600, whiteSpace: 'nowrap',
                pointerEvents: 'none', zIndex: 20, marginBottom: '3px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
              }}>
                {tooltipLabel}
                <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTop: '4px solid #0f172a' }} />
              </div>
            )}
            {isEditing ? (
              <input
                autoFocus
                type="text"
                inputMode="decimal"
                value={cellDraft}
                onChange={e => setCellDraft(e.target.value)}
                onBlur={() => {
                  if (skipBlurRef.current) { skipBlurRef.current = false; return; }
                  commitCell(key, cellDraft, null);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const fillDraft = cellDraft.trim() === '' && previewUnalloc > 0.005
                      ? String(Math.round(previewUnalloc * 100) / 100)
                      : cellDraft;
                    commitCell(key, fillDraft, null);
                  }
                  if (e.key === 'Escape') { e.preventDefault(); handleCellCancel(); }
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    skipBlurRef.current = true;
                    commitCell(key, cellDraft, e.shiftKey ? 'prev' : 'next');
                  }
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    skipBlurRef.current = true;
                    commitCell(key, cellDraft, 'next');
                  }
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    skipBlurRef.current = true;
                    commitCell(key, cellDraft, 'prev');
                  }
                }}
                style={{ width: '100%', border: 'none', background: 'transparent', textAlign: 'center', fontSize: '0.63rem', outline: 'none', fontFamily: 'inherit' }}
              />
            ) : (
              val > 0 ? ((mode === 'cost' || mode === 'billable') ? fmtCompact(val) : mode === 'manpower' ? val.toFixed(1) : val.toFixed(0)) : ''
            )}
          </td>
        );
      })}
    </tr>
  );
});

// ===== BULK EDIT BAR (for multi-select) =====
const BulkEditBar: React.FC<{
  items: PhaseScheduleItem[];
  selectedItems: Set<number>;
  laborRates: ProjectLaborRate[];
  bulkEditValues: { start_date: string; end_date: string; duration: string; contour_type: string; billable_rate_id: string };
  onBulkEditChange: (v: { start_date: string; end_date: string; duration: string; contour_type: string; billable_rate_id: string }) => void;
  onApply: () => void;
  onClear: () => void;
  bulkUpdating: boolean;
  showUndatedOnly: boolean;
  onToggleUndatedFilter: () => void;
  showPastDueOnly: boolean;
  onTogglePastDueFilter: () => void;
  hiddenCount: number;
  showHiddenItems: boolean;
  onToggleShowHidden: () => void;
  onMarkInactive: (ids: number[]) => void;
  onMarkActive: (ids: number[]) => void;
}> = ({ items, selectedItems, laborRates, bulkEditValues, onBulkEditChange, onApply, onClear, bulkUpdating, showUndatedOnly, onToggleUndatedFilter, showPastDueOnly, onTogglePastDueFilter, hiddenCount, showHiddenItems, onToggleShowHidden, onMarkInactive, onMarkActive }) => {
  const selectedCount = selectedItems.size;
  const undatedCount = items.filter(i => !i.start_date || !i.end_date).length;
  const pastDueCount = items.filter(i => {
    if (!i.end_date) return false;
    const endD = ymdToDate(i.end_date);
    if (!endD || endD >= startOfDay(new Date())) return false;
    const estQtyB = parseNum(i.quantity);
    const jtdQtyB = parseNum(i.quantity_installed);
    const isQtyDriven = new Set(['EA', 'LS', 'LF']).has((i.quantity_uom || '').toUpperCase());
    const pct = isQtyDriven && estQtyB > 0 ? Math.round(jtdQtyB / estQtyB * 100) : parseNum(i.percent_complete);
    const jtdC = parseNum(i.total_jtd_cost);
    const estC = parseNum(i.total_est_cost);
    const proj = pct > 0 ? Math.max(jtdC / (pct / 100), jtdC) : jtdC > estC ? jtdC : estC;
    return Math.max(0, proj - jtdC) > 0;
  }).length;
  const selectedLaborCount = items.filter(i => selectedItems.has(i.id) && (i.cost_types?.[0] || 0) === 1).length;

  const handleDurationChange = (val: string) => {
    const dur = parseInt(val);
    if (dur > 0 && bulkEditValues.start_date) {
      const parts = bulkEditValues.start_date.split('-');
      const sd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const newEnd = format(addDays(sd, dur - 1), 'yyyy-MM-dd');
      onBulkEditChange({ ...bulkEditValues, duration: val, end_date: newEnd });
    } else {
      onBulkEditChange({ ...bulkEditValues, duration: val });
    }
  };

  const inputStyle: React.CSSProperties = { padding: '0.4rem 0.6rem', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.85rem' };
  const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.7rem', fontWeight: 600, color: '#1e293b', marginBottom: '0.2rem' };

  if (selectedCount === 0) {
    return (
      <div className="card" style={{ marginBottom: '0.75rem', padding: '0.5rem 1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {undatedCount > 0 ? (
            <button onClick={onToggleUndatedFilter} style={{ background: showUndatedOnly ? '#f59e0b' : 'none', border: showUndatedOnly ? 'none' : '1px solid #f59e0b', borderRadius: '4px', padding: '0.15rem 0.5rem', cursor: 'pointer', fontSize: '0.82rem', color: showUndatedOnly ? '#fff' : '#f59e0b', fontWeight: 500 }}>
              {undatedCount} item{undatedCount !== 1 ? 's' : ''} without dates{showUndatedOnly ? ' ✕' : ''}
            </button>
          ) : (
            <span style={{ fontSize: '0.82rem', color: '#10b981', fontWeight: 500 }}>All items have dates assigned</span>
          )}
          {pastDueCount > 0 && (
            <button onClick={onTogglePastDueFilter} style={{ background: showPastDueOnly ? '#dc2626' : 'none', border: showPastDueOnly ? 'none' : '1px solid #dc2626', borderRadius: '4px', padding: '0.15rem 0.5rem', cursor: 'pointer', fontSize: '0.82rem', color: showPastDueOnly ? '#fff' : '#dc2626', fontWeight: 500 }}>
              {pastDueCount} item{pastDueCount !== 1 ? 's' : ''} past due{showPastDueOnly ? ' ✕' : ''}
            </button>
          )}
          {hiddenCount > 0 && (
            <button onClick={onToggleShowHidden} style={{ background: showHiddenItems ? '#6b7280' : 'none', border: showHiddenItems ? 'none' : '1px solid #6b7280', borderRadius: '4px', padding: '0.15rem 0.5rem', cursor: 'pointer', fontSize: '0.82rem', color: showHiddenItems ? '#fff' : '#6b7280', fontWeight: 500 }}>
              {hiddenCount} item{hiddenCount !== 1 ? 's' : ''} hidden{showHiddenItems ? ' ✕' : ''}
            </button>
          )}
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>— Select items using checkboxes to bulk edit</span>
        </div>
      </div>
    );
  }

  const hasValues = bulkEditValues.start_date || bulkEditValues.end_date || bulkEditValues.duration || bulkEditValues.contour_type || bulkEditValues.billable_rate_id;
  return (
    <div className="card" style={{ marginBottom: '0.75rem', padding: '0.6rem 1.5rem', border: '2px solid #3b82f6', backgroundColor: '#eff6ff' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#1e293b' }}>
          {selectedCount} item{selectedCount !== 1 ? 's' : ''} selected
        </span>
        <button onClick={onClear} style={{ background: 'none', border: 'none', fontSize: '0.8rem', cursor: 'pointer', color: '#64748b', textDecoration: 'underline' }}>
          Clear Selection
        </button>
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={labelStyle}>Start Date</label>
          <input type="date" value={bulkEditValues.start_date}
            onChange={e => onBulkEditChange({ ...bulkEditValues, start_date: e.target.value })}
            style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>End Date</label>
          <input type="date" value={bulkEditValues.end_date}
            onChange={e => onBulkEditChange({ ...bulkEditValues, end_date: e.target.value, duration: '' })}
            style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Duration (days)</label>
          <input type="number" value={bulkEditValues.duration} min={1}
            onChange={e => handleDurationChange(e.target.value)}
            placeholder="-" style={{ ...inputStyle, width: '80px' }} />
        </div>
        <div>
          <label style={labelStyle}>Contour</label>
          <select value={bulkEditValues.contour_type}
            onChange={e => onBulkEditChange({ ...bulkEditValues, contour_type: e.target.value })}
            style={inputStyle}>
            <option value="">— No Change —</option>
            {contourOptions.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Billing Rate</label>
          <select value={bulkEditValues.billable_rate_id}
            onChange={e => onBulkEditChange({ ...bulkEditValues, billable_rate_id: e.target.value })}
            style={inputStyle}
            title={selectedLaborCount === 0 ? 'No labor lines selected — billing rate only applies to labor (CT=L).' : `Applies to ${selectedLaborCount} labor line${selectedLaborCount === 1 ? '' : 's'}; non-labor lines are skipped.`}>
            <option value="">— No Change —</option>
            <option value="unrated">— Unrated —</option>
            {laborRates.map(r => (
              <option key={r.id} value={String(r.id)}>{r.label} (${Number(r.billable_rate).toFixed(0)}/hr)</option>
            ))}
          </select>
        </div>
        <button onClick={onApply} disabled={!hasValues || bulkUpdating}
          style={{
            padding: '0.4rem 1.25rem', border: 'none', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 500,
            cursor: hasValues && !bulkUpdating ? 'pointer' : 'default',
            backgroundColor: hasValues && !bulkUpdating ? '#3b82f6' : '#d1d5db', color: 'white'
          }}>
          {bulkUpdating ? 'Applying...' : `Apply to ${selectedCount} Item${selectedCount !== 1 ? 's' : ''}`}
        </button>
        {/* Mark Inactive / Restore — only show when selected items qualify */}
        {(() => {
          const selItems = items.filter(i => selectedItems.has(i.id));
          const activeSelected = selItems.filter(i => i.is_active !== false);
          const inactiveSelected = selItems.filter(i => i.is_active === false);
          const eligibleToHide = activeSelected.filter(i => {
            const isQtyDriven = new Set(['EA', 'LS', 'LF']).has((i.quantity_uom || '').toUpperCase());
            const estQ = parseNum(i.quantity); const jtdQ = parseNum(i.quantity_installed);
            const pct = isQtyDriven && estQ > 0 ? Math.round(jtdQ / estQ * 100) : parseNum(i.percent_complete);
            const jtdC = parseNum(i.total_jtd_cost); const estC = parseNum(i.total_est_cost);
            const proj = pct > 0 ? Math.max(jtdC / (pct / 100), jtdC) : jtdC > estC ? jtdC : estC;
            return Math.max(0, proj - jtdC) < 1;
          });
          const ineligibleCount = activeSelected.length - eligibleToHide.length;
          return (
            <>
              {eligibleToHide.length > 0 && (
                <button onClick={() => onMarkInactive(eligibleToHide.map(i => i.id))}
                  title={ineligibleCount > 0 ? `${ineligibleCount} selected item${ineligibleCount !== 1 ? 's' : ''} skipped — has remaining cost` : undefined}
                  style={{ padding: '0.4rem 0.9rem', border: '1px solid #6b7280', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer', backgroundColor: '#f9fafb', color: '#374151' }}>
                  Hide {eligibleToHide.length} Item{eligibleToHide.length !== 1 ? 's' : ''}
                  {ineligibleCount > 0 && <span style={{ color: '#94a3b8', fontWeight: 400 }}> ({ineligibleCount} skipped)</span>}
                </button>
              )}
              {inactiveSelected.length > 0 && (
                <button onClick={() => onMarkActive(inactiveSelected.map(i => i.id))}
                  style={{ padding: '0.4rem 0.9rem', border: '1px solid #3b82f6', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 500, cursor: 'pointer', backgroundColor: '#eff6ff', color: '#3b82f6' }}>
                  Restore {inactiveSelected.length} Item{inactiveSelected.length !== 1 ? 's' : ''}
                </button>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
};

// ===== BILLING RATES MODAL =====
// Edits the project's per-cost-type markup % (Material/Subs/Rentals/Equipment/Gen Conds)
// and the labor rate pool. The pool feeds the per-line Rate dropdown in the grid.
const BILLABLE_MARKUP_FIELDS: { key: keyof Project; label: string; ct: number; hint?: string }[] = [
  { key: 'billing_markup_labor',     label: 'Labor',              ct: 1, hint: 'Used for labor lines that have no rate assigned (cost-plus billing).' },
  { key: 'billing_markup_material',  label: 'Material',           ct: 2 },
  { key: 'billing_markup_subs',      label: 'Subcontracts',       ct: 3 },
  { key: 'billing_markup_rentals',   label: 'Rentals',            ct: 4 },
  { key: 'billing_markup_equipment', label: 'MEP Equipment',      ct: 5 },
  { key: 'billing_markup_genconds',  label: 'General Conditions', ct: 6 },
];

// ── Export Options Modal ──────────────────────────────────────────────────
const EXPORT_GROUPS = [
  { key: 'est',     label: 'Estimated' },
  { key: 'jtd',     label: 'JTD' },
  { key: 'proj',    label: 'Projected' },
  { key: 'rem',     label: 'Remaining' },
  { key: 'sched',   label: 'Schedule' },
  { key: 'bill',    label: 'Billing' },
  { key: 'monthly', label: 'Monthly Distribution' },
] as const;

const ExportOptionsModal: React.FC<{
  initialMode: GridMode;
  initialShift: string;
  onExport: (format: 'pdf' | 'excel', mode: GridMode, shift: string, groups: string[]) => void;
  onClose: () => void;
  loading: boolean;
}> = ({ initialMode, initialShift, onExport, onClose, loading }) => {
  const [format, setFormat]   = useState<'pdf' | 'excel'>('pdf');
  const [mode, setMode]       = useState<GridMode>(initialMode === 'manpower' || initialMode === 'billable' ? initialMode : initialMode);
  const [shift, setShift]     = useState(initialShift);
  const [groups, setGroups]   = useState<Set<string>>(new Set(EXPORT_GROUPS.map(g => g.key)));

  const toggleGroup = (key: string) =>
    setGroups(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: 'white', borderRadius: '10px', padding: '1.5rem', width: '380px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Export Phase Schedule</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
        </div>

        {/* Format */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.4rem' }}>Format</div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {(['pdf', 'excel'] as const).map(f => (
              <button key={f} onClick={() => setFormat(f)}
                style={{ flex: 1, padding: '0.5rem', border: `2px solid ${format === f ? '#3b82f6' : '#e2e8f0'}`, borderRadius: '6px',
                  background: format === f ? '#eff6ff' : 'white', color: format === f ? '#2563eb' : '#1e293b',
                  cursor: 'pointer', fontSize: '0.8rem', fontWeight: format === f ? 600 : 400 }}>
                {f === 'pdf' ? '📄 PDF' : '📊 Excel'}
              </button>
            ))}
          </div>
        </div>

        {/* Mode */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.4rem' }}>Distribution Mode</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {([['cost','$ Cost'],['qty','Qty'],['manpower','Manpower'],['billable','$ Billable']] as [GridMode,string][]).map(([m, lbl]) => (
              <button key={m} onClick={() => setMode(m)}
                style={{ padding: '0.35rem 0.7rem', border: `2px solid ${mode === m ? '#10b981' : '#e2e8f0'}`, borderRadius: '6px',
                  background: mode === m ? '#f0fdf4' : 'white', color: mode === m ? '#059669' : '#1e293b',
                  cursor: 'pointer', fontSize: '0.78rem', fontWeight: mode === m ? 600 : 400 }}>
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Shift (manpower only) */}
        {mode === 'manpower' && (
          <div style={{ marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.4rem' }}>Work Shift</div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              {SHIFT_OPTIONS.map(s => (
                <button key={s} onClick={() => setShift(s)}
                  style={{ flex: 1, padding: '0.35rem', border: `2px solid ${shift === s ? '#7c3aed' : '#e2e8f0'}`, borderRadius: '6px',
                    background: shift === s ? '#f5f3ff' : 'white', color: shift === s ? '#7c3aed' : '#1e293b',
                    cursor: 'pointer', fontSize: '0.78rem', fontWeight: shift === s ? 600 : 400 }}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Column groups */}
        <div style={{ marginBottom: '1.4rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.4rem' }}>Column Groups</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem 1rem' }}>
            {EXPORT_GROUPS.map(({ key, label }) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.8rem' }}>
                <input type="checkbox" checked={groups.has(key)} onChange={() => toggleGroup(key)}
                  style={{ width: '14px', height: '14px', cursor: 'pointer' }} />
                {label}
              </label>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
          <button onClick={onClose}
            style={{ padding: '0.5rem 1rem', border: '1px solid #e2e8f0', borderRadius: '6px', background: 'white', cursor: 'pointer', fontSize: '0.8rem' }}>
            Cancel
          </button>
          <button onClick={() => onExport(format, mode, shift, [...groups])} disabled={loading || groups.size === 0}
            style={{ padding: '0.5rem 1.2rem', border: 'none', borderRadius: '6px',
              background: loading || groups.size === 0 ? '#94a3b8' : '#3b82f6', color: 'white',
              cursor: loading || groups.size === 0 ? 'default' : 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
            {loading ? 'Exporting…' : `Export ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

const BillingRatesModal: React.FC<{
  projectId: number;
  project: Project;
  rates: ProjectLaborRate[];
  onClose: () => void;
}> = ({ projectId, project, rates, onClose }) => {
  const queryClient = useQueryClient();
  const { toast, confirm } = useTitanFeedback();

  const saveProject = useMutation({
    mutationFn: (data: Partial<Project>) => projectsApi.update(projectId, data).then(r => r.data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['project'] }); },
    onError: () => { toast.error('Failed to save markup'); },
  });

  const createRate = useMutation({
    mutationFn: () => projectLaborRatesApi.create(projectId, { label: 'New Rate', billable_rate: 0 }).then(r => r.data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['projectLaborRates'] }); },
  });
  const updateRate = useMutation({
    mutationFn: ({ id, data }: { id: number; data: { label?: string; billable_rate?: number } }) =>
      projectLaborRatesApi.update(id, data).then(r => r.data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['projectLaborRates'] }); },
  });
  const deleteRate = useMutation({
    mutationFn: (id: number) => projectLaborRatesApi.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['projectLaborRates'] }); },
  });

  const onMarkupBlur = (key: keyof Project, raw: string) => {
    const v = raw === '' ? 0 : parseFloat(raw);
    if (isNaN(v) || v < 0) return;
    if (v === (project[key] ?? 0)) return;
    saveProject.mutate({ [key]: v } as Partial<Project>);
  };

  const fmtPct = (v: number | null | undefined) =>
    v === null || v === undefined ? '0' : String(v);

  const inputStyle: React.CSSProperties = {
    padding: '0.3rem 0.5rem', border: '1px solid #cbd5e1', borderRadius: '4px',
    fontSize: '0.85rem', width: '100%', boxSizing: 'border-box'
  };

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ backgroundColor: 'white', borderRadius: '12px', width: '90%', maxWidth: '720px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#1e293b' }}>Billing Rates &amp; Markups</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>&times;</button>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '1.25rem 1.5rem' }}>
          {/* Markups */}
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', color: '#1e293b' }}>Markup % by Cost Type</h3>
          <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.72rem', color: '#64748b' }}>
            Applied to remaining cost on non-labor lines (e.g. 15.5 means +15.5%).
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '0.4rem 0.75rem', alignItems: 'center', marginBottom: '1.5rem' }}>
            {BILLABLE_MARKUP_FIELDS.map(f => (
              <React.Fragment key={f.key as string}>
                <label style={{ fontSize: '0.82rem', color: '#1e293b' }} title={f.hint}>
                  {f.label}
                  {f.hint && <span style={{ marginLeft: 6, color: '#94a3b8', fontSize: '0.7rem' }}>(cost-plus fallback)</span>}
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <input
                    type="number" step="0.1" min="0"
                    defaultValue={fmtPct(project[f.key] as number | null | undefined)}
                    onBlur={e => onMarkupBlur(f.key, e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    style={{ ...inputStyle, textAlign: 'right' }}
                  />
                  <span style={{ fontSize: '0.85rem', color: '#64748b' }}>%</span>
                </div>
              </React.Fragment>
            ))}
          </div>

          {/* Labor rate pool */}
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', color: '#1e293b' }}>Labor Rate Pool</h3>
          <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.72rem', color: '#64748b' }}>
            Define each billable labor rate once. Assign rates to individual labor phase lines in the schedule grid.
          </p>
          {(() => {
            const shopBurden = Number(project.shop_burden_billable_rate ?? 0);
            return (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={{ textAlign: 'left',  padding: '0.4rem 0.5rem', borderBottom: '1px solid #cbd5e1', fontSize: '0.75rem', color: '#64748b' }}>Label</th>
                    <th style={{ textAlign: 'right', padding: '0.4rem 0.5rem', borderBottom: '1px solid #cbd5e1', fontSize: '0.75rem', color: '#64748b', width: 120 }}>Billable $/hr</th>
                    {shopBurden > 0 && <th style={{ textAlign: 'right', padding: '0.4rem 0.5rem', borderBottom: '1px solid #cbd5e1', fontSize: '0.75rem', color: '#92400e', background: '#fef3c7', width: 140 }}>Shop Effective $/hr</th>}
                    <th style={{ padding: '0.4rem 0.5rem', borderBottom: '1px solid #cbd5e1', width: 40 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {rates.length === 0 && (
                    <tr><td colSpan={shopBurden > 0 ? 4 : 3} style={{ padding: '0.75rem 0.5rem', color: '#94a3b8', textAlign: 'center', fontSize: '0.8rem' }}>No rates yet. Click "Add Rate" below.</td></tr>
                  )}
                  {rates.map(r => {
                    const base = Number(r.billable_rate) || 0;
                    return (
                      <tr key={r.id}>
                        <td style={{ padding: '0.3rem 0.4rem', borderBottom: '1px solid #f1f5f9' }}>
                          <input defaultValue={r.label}
                            onBlur={e => {
                              const v = e.target.value.trim();
                              if (v && v !== r.label) updateRate.mutate({ id: r.id, data: { label: v } });
                            }}
                            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            style={inputStyle} />
                        </td>
                        <td style={{ padding: '0.3rem 0.4rem', borderBottom: '1px solid #f1f5f9' }}>
                          <input type="number" step="0.01" min="0"
                            defaultValue={r.billable_rate ?? 0}
                            onBlur={e => {
                              const v = parseFloat(e.target.value);
                              if (!isNaN(v) && v >= 0 && v !== Number(r.billable_rate)) updateRate.mutate({ id: r.id, data: { billable_rate: v } });
                            }}
                            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            style={{ ...inputStyle, textAlign: 'right' }} />
                        </td>
                        {shopBurden > 0 && (
                          <td style={{ padding: '0.3rem 0.5rem', borderBottom: '1px solid #f1f5f9', textAlign: 'right', background: '#fffbeb', fontSize: '0.8rem', fontWeight: 600, color: '#92400e' }}>
                            ${(base + shopBurden).toFixed(0)}/hr
                            <div style={{ fontSize: '0.62rem', fontWeight: 400, color: '#a16207' }}>${base.toFixed(0)} + ${shopBurden.toFixed(0)} burden</div>
                          </td>
                        )}
                        <td style={{ padding: '0.3rem 0.4rem', borderBottom: '1px solid #f1f5f9', textAlign: 'center' }}>
                          <button onClick={async () => {
                              const ok = await confirm({
                                title: 'Delete rate?',
                                message: `Delete rate "${r.label}"? Any lines assigned to it will become unrated.`,
                                danger: true,
                              });
                              if (ok) deleteRate.mutate(r.id);
                            }}
                            title="Delete rate"
                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '1rem', padding: 0 }}>&times;</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })()}
          <div style={{ marginTop: '0.6rem' }}>
            <button onClick={() => createRate.mutate()} disabled={createRate.isPending}
              style={{ padding: '0.35rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: '4px', background: 'white', cursor: 'pointer', fontSize: '0.78rem', color: '#1e293b' }}>
              + Add Rate
            </button>
          </div>

          {/* Shop Burden */}
          <h3 style={{ margin: '1.5rem 0 0.35rem 0', fontSize: '0.85rem', color: '#1e293b' }}>Shop Burden</h3>
          <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.72rem', color: '#64748b' }}>
            Extra billable amount added per hour on all shop labor lines (phase code prefixes 35, 45, 55).
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '0.4rem 0.75rem', alignItems: 'center' }}>
            <label style={{ fontSize: '0.82rem', color: '#1e293b' }}>Billable $/hr</label>
            <input
              type="number" step="0.01" min="0"
              defaultValue={Number(project.shop_burden_billable_rate ?? 0).toFixed(2)}
              onBlur={e => {
                const v = parseFloat(e.target.value);
                if (!isNaN(v) && v >= 0 && v !== Number(project.shop_burden_billable_rate ?? 0))
                  saveProject.mutate({ shop_burden_billable_rate: v });
              }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              style={{ ...inputStyle, textAlign: 'right' }}
            />
          </div>
        </div>

        <div style={{ padding: '0.75rem 1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} className="btn btn-primary" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>Done</button>
        </div>
      </div>
    </div>
  );
};

// ===== MAIN PAGE =====
const PhaseSchedule: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const { confirm, toast } = useTitanFeedback();
  const [viewMode, setViewMode] = useState<'gantt' | 'grid' | 'weekly'>('grid');
  const [gridMode, setGridMode] = useState<GridMode>('cost');
  // Shift settings per trade segment — shared localStorage key with CostTypeSchedule for consistency
  const shiftStorageKey = `costTypeSchedule_shifts_${projectId}`;
  const loadShiftSettings = useCallback((key: string): Record<string, DayShift> => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        const firstVal = Object.values(parsed)[0] as any;
        if (firstVal && 'hoursPerDay' in firstVal) return {}; // old incompatible format
        return parsed;
      }
    } catch {}
    return {};
  }, []);
  const [shiftSettings, setShiftSettings] = useState<Record<string, DayShift>>(() => loadShiftSettings(shiftStorageKey));
  const updateShiftDay = useCallback((segKey: string, day: keyof DayShift, val: number) => {
    setShiftSettings(prev => {
      const cur = prev[segKey] ?? { ...DEFAULT_DAY_SHIFT };
      const next = { ...prev, [segKey]: { ...cur, [day]: Math.max(0, Math.min(16, val)) } };
      try { localStorage.setItem(shiftStorageKey, JSON.stringify(next)); } catch {}
      scheduleSegmentsService.updateSegment(Number(projectId), segKey, { weekly_hours: weeklyHrsFromDay(next[segKey]) }).catch(() => {});
      return next;
    });
  }, [projectId, shiftStorageKey]);
  const [period, setPeriod] = useState<Period>(() => {
    const saved = localStorage.getItem('phaseSchedule_period');
    return (saved && (PERIOD_OPTIONS as readonly string[]).includes(saved) ? saved : 'month') as Period;
  });
  useEffect(() => { localStorage.setItem('phaseSchedule_period', period); }, [period]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showProvisionalModal, setShowProvisionalModal] = useState(false);
  const [showReconcileModal, setShowReconcileModal] = useState(false);
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [stratusSyncing, setStratusSyncing] = useState(false);
  const [editingItem, setEditingItem] = useState<PhaseScheduleItem | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<number>>(new Set());
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set());
  const [bulkEditValues, setBulkEditValues] = useState<{ start_date: string; end_date: string; duration: string; contour_type: string; billable_rate_id: string }>({ start_date: '', end_date: '', duration: '', contour_type: '', billable_rate_id: '' });
  const [filterText, setFilterText] = useState('');
  const [sortDir, setSortDir] = useState<'none' | 'asc' | 'desc'>('none');
  const [costTypeFilter, setCostTypeFilter] = useState<Set<number>>(new Set());
  const [prefixFilter, setPrefixFilter] = useState<Set<string>>(new Set());
  const [selectedJobFilter, setSelectedJobFilter] = useState<Set<string>>(new Set());
  const [showUndatedOnly, setShowUndatedOnly] = useState(false);
  const toggleUndatedFilter = useCallback(() => setShowUndatedOnly(v => !v), []);
  const [showUnratedOnly, setShowUnratedOnly] = useState(false);
  const toggleUnratedFilter = useCallback(() => {
    setShowUnratedOnly(v => {
      if (!v) setGridMode('billable');
      return !v;
    });
  }, []);
  const [showPastDueOnly, setShowPastDueOnly] = useState(false);
  const togglePastDueFilter = useCallback(() => setShowPastDueOnly(v => !v), []);
  const [showHiddenItems, setShowHiddenItems] = useState(false);
  const toggleShowHidden = useCallback(() => setShowHiddenItems(v => !v), []);

  const toggleCostTypeFilter = useCallback((ct: number) => {
    setCostTypeFilter(prev => {
      const next = new Set(prev);
      next.has(ct) ? next.delete(ct) : next.add(ct);
      return next;
    });
  }, []);

  const clearCostTypeFilter = useCallback(() => {
    setCostTypeFilter(new Set());
  }, []);

  const togglePrefixFilter = useCallback((prefix: string) => {
    setPrefixFilter(prev => {
      const next = new Set(prev);
      next.has(prefix) ? next.delete(prefix) : next.add(prefix);
      return next;
    });
  }, []);

  const clearPrefixFilter = useCallback(() => {
    setPrefixFilter(new Set());
  }, []);

  const toggleJobFilter = useCallback((job: string) => {
    setSelectedJobFilter(prev => {
      const next = new Set(prev);
      next.has(job) ? next.delete(job) : next.add(job);
      return next;
    });
  }, []);

  const toggleGroup = useCallback((costType: number) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(costType)) next.delete(costType);
      else next.add(costType);
      return next;
    });
  }, []);

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.getById(Number(projectId)).then(r => r.data),
  });

  const { data: phaseCodes = [], isLoading: loadingPhaseCodes } = useQuery({
    queryKey: ['phaseCodes', projectId],
    queryFn: () => phaseScheduleApi.getPhaseCodesByProject(Number(projectId)).then(r => r.data),
  });

  const { data: provisionalCodes = [] } = useQuery({
    queryKey: ['provisionalPhaseCodes', projectId],
    queryFn: () => phaseScheduleApi.listProvisional(Number(projectId)).then(r => r.data),
  });

  const { data: pendingReconciliations = [] } = useQuery({
    queryKey: ['pendingReconciliations', projectId],
    queryFn: () => phaseScheduleApi.listReconciliations(Number(projectId)).then(r => r.data),
  });

  const { data: scheduleItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['phaseScheduleItems', projectId],
    queryFn: () => phaseScheduleApi.getScheduleItems(Number(projectId)).then(r => r.data),
  });

  const { data: laborRates = [] } = useQuery({
    queryKey: ['projectLaborRates', projectId],
    queryFn: () => projectLaborRatesApi.list(Number(projectId)).then(r => r.data),
  });

  const { data: projectJobs = [] } = useQuery({
    queryKey: ['projectJobs', projectId],
    queryFn: () => vistaDataService.getProjectJobs(Number(projectId)),
    enabled: !!projectId,
  });

  const { data: segmentsData } = useQuery({
    queryKey: ['schedule-segments', projectId],
    queryFn: () => scheduleSegmentsService.getSegments(Number(projectId)),
    enabled: !!projectId,
  });
  const activeSegmentKeys = segmentsData?.activeKeys ?? [];

  const createMutation = useMutation({
    mutationFn: (data: { projectId: number; phaseCodeIds: number[]; groupBy: string }) => phaseScheduleApi.createItems(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
      setShowAddModal(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<PhaseScheduleItem> }) => phaseScheduleApi.updateItem(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
      setEditingItem(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => phaseScheduleApi.deleteItem(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
      setEditingItem(null);
    },
  });

  // Inline update (fire-and-forget, no panel close) with predecessor cascading
  const handleInlineUpdate = useCallback((id: number, data: Partial<PhaseScheduleItem>) => {
    phaseScheduleApi.updateItem(id, data).then(() => {
      // If end_date changed, cascade to successors (items whose predecessor_id = this item's row_number)
      const updatedItem = scheduleItems.find(i => i.id === id);
      const newEndDate = (data as any).end_date;
      if (newEndDate && updatedItem) {
        const successors = scheduleItems.filter(i => i.predecessor_id === updatedItem.row_number);
        successors.forEach(s => {
          const newStart = format(addDays(new Date(newEndDate + 'T00:00:00'), 1), 'yyyy-MM-dd');
          const sDur = getDuration(s.start_date, s.end_date);
          const cascadeData: any = { start_date: newStart };
          if (sDur > 0) {
            cascadeData.end_date = format(addDays(new Date(newStart + 'T00:00:00'), sDur - 1), 'yyyy-MM-dd');
          }
          phaseScheduleApi.updateItem(s.id, cascadeData);
        });
      }
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
    });
  }, [projectId, queryClient, scheduleItems]);

  const scheduledIds = useMemo(() => {
    const ids = new Set<number>();
    scheduleItems.forEach(item => item.phase_code_ids?.forEach(id => ids.add(id)));
    return ids;
  }, [scheduleItems]);

  const handleSwitchToWeekly = useCallback(async () => {
    // Warn if any items have a manually-entered JTD qty but no weekly production entries yet
    const conflicts = scheduleItems.filter(
      i => parseNum(i.quantity_installed) > 0 && i.weekly_entry_count === 0
    );
    if (conflicts.length > 0) {
      const ok = await confirm({
        title: 'JTD quantities exist in Phase Schedule',
        message: `${conflicts.length} item${conflicts.length === 1 ? '' : 's'} have JTD quantities entered directly in the grid. Switching to Weekly Production will manage those quantities through weekly entries going forward — existing values will remain until a weekly entry is saved for each item.`,
        confirmText: 'Open Weekly Production',
      });
      if (!ok) return;
    }
    setViewMode('weekly');
  }, [scheduleItems, confirm]);

  const dateBounds = useMemo(() => {
    let earliest: Date | null = null;
    let latest: Date | null = null;
    scheduleItems.forEach(item => {
      const s = ymdToDate(item.start_date);
      if (s && (!earliest || s < earliest)) earliest = s;
      const e = ymdToDate(item.end_date);
      if (e && (!latest || e > latest)) latest = e;
    });
    // Fall back to project dates so charts render even before item dates are assigned
    if (!earliest) earliest = ymdToDate(project?.start_date);
    if (!latest) latest = ymdToDate(project?.end_date);
    return { earliest, latest };
  }, [scheduleItems, project]);

  // Monthly buckets — used by the Gantt view and the dashboard chart, which
  // are not zoom-aware. Always monthly with a 1-month pad on each end.
  const months = useMemo(() => {
    if (!dateBounds.earliest || !dateBounds.latest) return [];
    return generateMonths(addMonths(dateBounds.earliest, -1), addMonths(dateBounds.latest, 1));
  }, [dateBounds]);

  // Period buckets — used by the Grid distribution columns. Pads by one
  // period on each end so cells near the boundary aren't visually clipped.
  const periods = useMemo(() => {
    if (!dateBounds.earliest || !dateBounds.latest) return [];
    return generatePeriods(
      addPeriod(dateBounds.earliest, -1, period),
      addPeriod(dateBounds.latest, 1, period),
      period
    );
  }, [dateBounds, period]);

  const totalEstCost = useMemo(() => scheduleItems.reduce((s, i) => s + parseNum(i.total_est_cost), 0), [scheduleItems]);
  const totalJtdCost = useMemo(() => scheduleItems.reduce((s, i) => s + parseNum(i.total_jtd_cost), 0), [scheduleItems]);

  const availablePrefixes = useMemo(() => {
    const set = new Set<string>();
    scheduleItems.forEach(i => {
      const display = i.phase_code_display || '';
      const prefix = display.split('-')[0]?.trim();
      if (prefix) set.add(prefix);
    });
    return Array.from(set).sort();
  }, [scheduleItems]);

  const jobFilteredPhaseCodeIds = useMemo(() => {
    if (selectedJobFilter.size === 0) return null;
    const ids = new Set<number>();
    phaseCodes.forEach(pc => { if (selectedJobFilter.has(pc.job)) ids.add(pc.id); });
    return ids;
  }, [phaseCodes, selectedJobFilter]);

  const hiddenCount = useMemo(() => scheduleItems.filter(i => i.is_active === false).length, [scheduleItems]);

  const filteredItems = useMemo(() => {
    // Always hide inactive items unless the user toggled "show hidden"
    let result = showHiddenItems ? scheduleItems : scheduleItems.filter(i => i.is_active !== false);
    if (jobFilteredPhaseCodeIds) {
      result = result.filter(i => i.phase_code_ids?.some(id => jobFilteredPhaseCodeIds.has(id)));
    }
    if (costTypeFilter.size > 0) {
      result = result.filter(i => i.cost_types?.some(ct => costTypeFilter.has(ct)));
    }
    if (prefixFilter.size > 0) {
      result = result.filter(i => {
        const prefix = (i.phase_code_display || '').split('-')[0]?.trim();
        return prefix ? prefixFilter.has(prefix) : false;
      });
    }
    if (filterText.trim()) {
      const raw = filterText.trim().toLowerCase();
      if (raw.includes('*')) {
        // Wildcard mode: * matches any characters (e.g. *30* = contains, 30* = starts with)
        const escaped = raw.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        const regex = new RegExp('^' + escaped + '$', 'i');
        result = result.filter(i =>
          regex.test(i.name) ||
          (i.phase_code_display && regex.test(i.phase_code_display))
        );
      } else {
        // Default: prefix match on phase code / name
        result = result.filter(i =>
          i.name.toLowerCase().startsWith(raw) ||
          (i.phase_code_display && i.phase_code_display.toLowerCase().startsWith(raw))
        );
      }
    }
    if (showUndatedOnly) {
      result = result.filter(i => !i.start_date || !i.end_date);
    }
    if (showUnratedOnly) {
      result = result.filter(i =>
        (i.cost_types?.[0] || 0) === 1 &&
        !i.billable_rate_id &&
        Math.max(0, parseNum(i.total_projected_cost) - parseNum(i.total_jtd_cost)) > 0
      );
    }
    if (showPastDueOnly) {
      result = result.filter(i => {
        if (!i.end_date) return false;
        const endD = ymdToDate(i.end_date);
        if (!endD || endD >= startOfDay(new Date())) return false;
        const isQtyDriven = new Set(['EA', 'LS', 'LF']).has((i.quantity_uom || '').toUpperCase());
        const estQ = parseNum(i.quantity);
        const jtdQ = parseNum(i.quantity_installed);
        const pct = isQtyDriven && estQ > 0 ? Math.round(jtdQ / estQ * 100) : parseNum(i.percent_complete);
        const jtdC = parseNum(i.total_jtd_cost);
        const estC = parseNum(i.total_est_cost);
        const proj = pct > 0 ? Math.max(jtdC / (pct / 100), jtdC) : jtdC > estC ? jtdC : estC;
        return Math.max(0, proj - jtdC) > 0;
      });
    }
    if (sortDir !== 'none') {
      result = [...result].sort((a, b) => {
        const cmp = a.name.localeCompare(b.name);
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return result;
  }, [scheduleItems, filterText, sortDir, costTypeFilter, prefixFilter, jobFilteredPhaseCodeIds, showUndatedOnly, showUnratedOnly, showPastDueOnly, showHiddenItems]);

  const costTypeGroups = useMemo((): CostTypeGroup[] => {
    const groupMap = new Map<number, PhaseScheduleItem[]>();
    filteredItems.forEach(item => {
      const ct = item.cost_types?.[0] || 1;
      if (!groupMap.has(ct)) groupMap.set(ct, []);
      groupMap.get(ct)!.push(item);
    });
    const groups: CostTypeGroup[] = [];
    for (let ct = 1; ct <= 6; ct++) {
      const items = groupMap.get(ct);
      if (!items || items.length === 0) continue;
      const estQty = items.reduce((s, i) => s + parseNum(i.quantity), 0);
      const estLf = items.reduce((s, i) => s + parseNum(i.stratus_qty_lf), 0);
      const estHrs = items.reduce((s, i) => s + parseNum(i.total_est_hours), 0);
      const estCost = items.reduce((s, i) => s + parseNum(i.total_est_cost), 0);
      const jtdQty = items.reduce((s, i) => s + parseNum(i.quantity_installed), 0);
      const jtdLf = items.reduce((s, i) => s + parseNum(i.stratus_installed_lf), 0);
      const jtdHrs = items.reduce((s, i) => s + parseNum(i.total_jtd_hours), 0);
      const jtdCost = items.reduce((s, i) => s + parseNum(i.total_jtd_cost), 0);
      const pctComp = estCost > 0 ? (jtdCost / estCost * 100) : 0;
      const projQty = estQty;
      const projLf = estLf;
      const projHrs = items.reduce((s, i) => {
        const eQ = parseNum(i.quantity); const jQ = parseNum(i.quantity_installed); const jH = parseNum(i.total_jtd_hours); const eH = parseNum(i.total_est_hours);
        const pi = jQ > 0 && jH > 0 ? jQ / jH : 0;
        return s + (pi > 0 ? Math.max(eQ / pi, jH) : jH > eH ? jH : eH);
      }, 0);
      const projCostField = items.reduce((s, i) => {
        const uom = (i.quantity_uom || '').toUpperCase();
        const eQ = parseNum(i.quantity); const jQ = parseNum(i.quantity_installed);
        const pct = ['EA', 'LS', 'LF'].includes(uom) && eQ > 0
          ? Math.round(jQ / eQ * 100)
          : parseNum(i.percent_complete);
        const jC = parseNum(i.total_jtd_cost); const eC = parseNum(i.total_est_cost);
        const p = pct > 0 ? Math.max(jC / (pct / 100), jC) : jC > eC ? jC : eC;
        return s + p;
      }, 0);
      const projCostVista = items.reduce((s, i) => {
        const vPC = parseNum(i.total_projected_cost); const jC = parseNum(i.total_jtd_cost);
        return s + (vPC > 0 ? Math.max(vPC, jC) : 0);
      }, 0);
      const remCost = items.reduce((s, i) => {
        const vPC = parseNum(i.total_projected_cost);
        if (vPC <= 0) return s;
        return s + Math.max(0, vPC - parseNum(i.total_jtd_cost));
      }, 0);
      const remHrs = items.reduce((s, i) => {
        const vPC = parseNum(i.total_projected_cost);
        if (vPC <= 0) return s;
        const jC = parseNum(i.total_jtd_cost);
        const jH = parseNum(i.total_jtd_hours);
        const eC = parseNum(i.total_est_cost);
        const eH = parseNum(i.total_est_hours);
        const jtdRate = jH > 0 ? jC / jH : 0;
        const estRate = eH > 0 ? eC / eH : 0;
        const rate = jtdRate > 0 ? jtdRate : estRate;
        if (rate <= 0) return s;
        return s + Math.max(0, vPC - jC) / rate;
      }, 0);
      const remQty = items.reduce((s, i) => {
        return s + Math.max(0, parseNum(i.quantity) - parseNum(i.quantity_installed));
      }, 0);
      const remLf = items.reduce((s, i) => {
        return s + Math.max(0, parseNum(i.stratus_qty_lf) - parseNum(i.stratus_installed_lf));
      }, 0);
      let earliestStart: string | null = null;
      let latestEnd: string | null = null;
      items.forEach(item => {
        if (item.start_date && (!earliestStart || item.start_date < earliestStart)) earliestStart = item.start_date;
        if (item.end_date && (!latestEnd || item.end_date > latestEnd)) latestEnd = item.end_date;
      });
      groups.push({
        costType: ct, name: COST_TYPE_NAMES[ct], color: COST_TYPE_COLORS[ct],
        items, estQty, estLf, estHrs, estCost, jtdQty, jtdLf, jtdHrs, jtdCost, pctComp,
        projQty, projLf, projHrs, projCostField, projCostVista,
        remQty, remLf, remHrs, remCost,
        earliestStart, latestEnd,
        duration: getDuration(earliestStart, latestEnd)
      });
    }
    return groups;
  }, [filteredItems]);

  // Selection callbacks
  const toggleItemSelection = useCallback((itemId: number) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
      return next;
    });
  }, []);

  const toggleGroupSelection = useCallback((costType: number) => {
    const group = costTypeGroups.find(g => g.costType === costType);
    if (!group) return;
    setSelectedItems(prev => {
      const next = new Set(prev);
      const groupIds = group.items.map(i => i.id);
      const allSelected = groupIds.every(id => next.has(id));
      if (allSelected) groupIds.forEach(id => next.delete(id));
      else groupIds.forEach(id => next.add(id));
      return next;
    });
  }, [costTypeGroups]);

  const toggleAllSelection = useCallback(() => {
    setSelectedItems(prev => prev.size === filteredItems.length ? new Set() : new Set(filteredItems.map(i => i.id)));
  }, [filteredItems]);

  const clearSelection = useCallback(() => {
    setSelectedItems(new Set());
    setBulkEditValues({ start_date: '', end_date: '', duration: '', contour_type: '', billable_rate_id: '' });
  }, []);

  const handleMarkInactive = useCallback(async (ids: number[]) => {
    await Promise.all(ids.map(id => phaseScheduleApi.updateItem(id, { is_active: false } as any)));
    queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
    clearSelection();
  }, [projectId, queryClient, clearSelection]);

  const handleMarkActive = useCallback(async (ids: number[]) => {
    await Promise.all(ids.map(id => phaseScheduleApi.updateItem(id, { is_active: true } as any)));
    queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
    clearSelection();
  }, [projectId, queryClient, clearSelection]);

  // Chart data — buckets follow the grid's period zoom, headcount uses the
  // selected shift's hrs-per-worker-per-period. Same math as the grid so the
  // chart and the on-screen Manpower column agree at every zoom level.
  const chartData = useMemo(() => {
    if (periods.length === 0) return null;

    const periodCost: number[] = new Array(periods.length).fill(0);
    const periodEstQty: number[] = new Array(periods.length).fill(0);
    const periodEstHrs: number[] = new Array(periods.length).fill(0);

    const parseLocalDate = (d: string): Date => {
      const parts = d.substring(0, 10).split('-');
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    };

    const activeLaborKeys = SEGMENT_DEFINITIONS.filter(d => d.isLabor && activeSegmentKeys.includes(d.key)).map(d => d.key);
    const avgShift = avgDayShiftFrom(shiftSettings, activeLaborKeys.length > 0 ? activeLaborKeys : SEGMENT_DEFINITIONS.filter(d => d.isLabor).map(d => d.key));
    const hpwp = hpwpFromDay(avgShift, period);

    // Per-segment headcount — builds a lookup by segment prefix so we can render
    // a stacked chart that mirrors the CostTypeSchedule breakdown.
    const laborSegKeys = SEGMENT_DEFINITIONS.filter(d => d.isLabor).map(d => d.key);
    const headcountBySegment: Record<string, number[]> = {};
    laborSegKeys.forEach(k => { headcountBySegment[k] = new Array(periods.length).fill(0); });

    // Phase code map (also covers expanded all_ids stored in phase_code_ids)
    const pcMap = new Map<number, PhaseCode>();
    phaseCodes.forEach(pc => {
      pcMap.set(pc.id, pc);
      pc.all_ids?.forEach(aid => { if (!pcMap.has(aid)) pcMap.set(aid, pc); });
    });

    scheduleItems.forEach(item => {
      if (!item.start_date || !item.end_date) return;
      const itemStart = parseLocalDate(item.start_date);
      const itemEnd = parseLocalDate(item.end_date);
      const startBucket = startOfPeriod(itemStart, period);
      const endBucket = startOfPeriod(itemEnd, period);
      const itemPeriods = periods.filter(p => p >= startBucket && p <= endBucket);
      if (itemPeriods.length === 0) return;

      const multipliers = getContourMultipliers(itemPeriods.length, (item.contour_type || 'flat') as ContourType);
      const isLabor = item.cost_types?.[0] === 1;

      const estCost = parseNum(item.total_est_cost);
      if (estCost > 0) {
        const perPeriodCost = estCost / itemPeriods.length;
        itemPeriods.forEach((p, i) => {
          const idx = periods.findIndex(pp => pp.getTime() === p.getTime());
          if (idx >= 0) periodCost[idx] += perPeriodCost * multipliers[i];
        });
      }

      if (isLabor) {
        const estHrs = parseNum(item.total_est_hours);
        const estQty = parseNum(item.quantity);
        // Headcount uses REMAINING hours (projected − JTD) to mirror the grid's
        // Manpower column — work already done shouldn't add to future crew.
        const jtdHrsItem = parseNum(item.total_jtd_hours);
        const remHrsItem = Math.max(0, computeProjHrs(item) - jtdHrsItem);
        if (remHrsItem > 0) {
          // Split rem hours across segments by the est_hours of linked phase codes
          const segEstH: Record<string, number> = {};
          let totalSegEstH = 0;
          item.phase_code_ids?.forEach(pcId => {
            const pc = pcMap.get(pcId);
            if (!pc) return;
            const prefix = pc.phase.split('-')[0] ?? '';
            const segKey = laborSegKeys.includes(prefix) ? prefix : '70';
            const h = Number(pc.est_hours) || 0;
            segEstH[segKey] = (segEstH[segKey] ?? 0) + h;
            totalSegEstH += h;
          });
          // No phase code mapping → default to PF Field (40)
          if (totalSegEstH === 0) { segEstH['40'] = 1; totalSegEstH = 1; }

          Object.entries(segEstH).forEach(([segKey, segH]) => {
            const segFrac = segH / totalSegEstH;
            const segRemHrs = remHrsItem * segFrac;
            const segShift = shiftSettings[segKey] ?? DEFAULT_DAY_SHIFT;
            const segHpwp = hpwpFromDay(segShift, period);
            const perPeriodRemHrs = segRemHrs / itemPeriods.length;
            itemPeriods.forEach((p, i) => {
              const idx = periods.findIndex(pp => pp.getTime() === p.getTime());
              if (idx >= 0) headcountBySegment[segKey][idx] += (perPeriodRemHrs * multipliers[i]) / segHpwp;
            });
          });
        }
        // PI baseline still uses the FULL estimate (estPi is a planning baseline,
        // not a forward-looking remaining-work figure).
        if (estHrs > 0) {
          const perPeriodHrs = estHrs / itemPeriods.length;
          const perPeriodQty = estQty / itemPeriods.length;
          itemPeriods.forEach((p, i) => {
            const idx = periods.findIndex(pp => pp.getTime() === p.getTime());
            if (idx >= 0) {
              periodEstHrs[idx] += perPeriodHrs * multipliers[i];
              if (estQty > 0) periodEstQty[idx] += perPeriodQty * multipliers[i];
            }
          });
        }
      }
    });

    const cumulativeCost: number[] = [];
    let running = 0;
    periodCost.forEach(v => { running += v; cumulativeCost.push(running); });

    const estPiLine: (number | null)[] = [];
    let cumQty = 0, cumHrs = 0;
    periods.forEach((_p, i) => {
      cumQty += periodEstQty[i];
      cumHrs += periodEstHrs[i];
      estPiLine.push(cumHrs > 0 ? cumQty / cumHrs : null);
    });

    const today = startOfPeriod(new Date(), period);
    const todayIdx = periods.findIndex(p => p >= today);
    const laborItems = scheduleItems.filter(i => i.cost_types?.[0] === 1);
    const totalJtdQtyVal = laborItems.reduce((s, i) => s + parseNum(i.quantity_installed), 0);
    const totalJtdHrsVal = laborItems.reduce((s, i) => s + parseNum(i.total_jtd_hours), 0);
    const actualPi = totalJtdHrsVal > 0 ? totalJtdQtyVal / totalJtdHrsVal : null;
    const actualPiLine: (number | null)[] = periods.map((_p, i) => {
      if (todayIdx >= 0 && i <= todayIdx && actualPi !== null) return actualPi;
      return null;
    });

    const jtdLine: (number | null)[] = periods.map((_p, i) => {
      if (todayIdx >= 0 && i <= todayIdx) return totalJtdCost;
      return null;
    });

    const labels = periods.map(p => periodLabel(p, period));

    const projRev = Number(project?.projected_revenue ?? 0);
    const projCostVal = Number(project?.projected_cost ?? 0);
    const revMultiplier = projRev > 0 && projCostVal > 0 ? projRev / projCostVal : 0;
    const revenueData = periodCost.map(c => c * revMultiplier);

    // Billable chart data
    const lrMap = new Map<number, number>();
    laborRates.forEach(r => lrMap.set(r.id, Number(r.billable_rate) || 0));
    const markup = buildMarkupByCt(project);
    const shopBurden = Number(project?.shop_burden_billable_rate ?? 0);
    const periodBillable: number[] = new Array(periods.length).fill(0);
    const billableByCt: Record<number, number> = {};
    const remCostByCt: Record<number, number> = {};
    scheduleItems.forEach(item => {
      const ct = item.cost_types?.[0] || 0;
      const vals = computeMonthlyValues(item, periods, 'billable', hpwp, lrMap, markup, period, shopBurden);
      let itemBillable = 0;
      periods.forEach((p, i) => {
        const key = periodKey(p, period);
        if (vals[key]) { periodBillable[i] += vals[key]; itemBillable += vals[key]; }
      });
      billableByCt[ct] = (billableByCt[ct] || 0) + itemBillable;
      const vPC = parseNum(item.total_projected_cost);
      const jtdC = parseNum(item.total_jtd_cost);
      remCostByCt[ct] = (remCostByCt[ct] || 0) + Math.max(0, (vPC > 0 ? Math.max(vPC, jtdC) : 0) - jtdC);
    });
    const cumulativeBillable: number[] = [];
    let runB = 0;
    periodBillable.forEach(v => { runB += v; cumulativeBillable.push(runB); });

    // Remaining cost per period (projected − JTD) — same formula as the grid's Cost column.
    // Used for GM%, margin, and the cumulative cost line in Billable mode.
    // periodCost (est budget) stays in place for the non-billable cashflow chart.
    const periodRemCost: number[] = new Array(periods.length).fill(0);
    scheduleItems.forEach(item => {
      const vals = computeMonthlyValues(item, periods, 'cost', hpwp, undefined, undefined, period);
      periods.forEach((p, i) => {
        const key = periodKey(p, period);
        if (vals[key]) periodRemCost[i] += vals[key];
      });
    });
    const cumulativeRemCost: number[] = [];
    let runRC = 0;
    periodRemCost.forEach(v => { runRC += v; cumulativeRemCost.push(runRC); });

    const marginData = periodBillable.map((b, i) => b - periodRemCost[i]);
    const totalBillable = runB;
    const totalCostRemaining = periodRemCost.reduce((a, b) => a + b, 0);
    const gmPct = totalBillable > 0 ? (totalBillable - totalCostRemaining) / totalBillable * 100 : null;

    // Total project billable = JTD portion (billed at same rates) + remaining billable
    // Also track JTD billable and cost by cost type for the total margin doughnut.
    let totalJtdBillable = 0;
    let totalProjectCost = 0;
    const jtdBillableByCt: Record<number, number> = {};
    const jtdCostByCt: Record<number, number> = {};
    scheduleItems.forEach(item => {
      const ct = item.cost_types?.[0] || 0;
      const jtdHrs = parseNum(item.total_jtd_hours);
      const jtdC = parseNum(item.total_jtd_cost);
      const vPC = parseNum(item.total_projected_cost);
      totalProjectCost += vPC > 0 ? Math.max(vPC, jtdC) : jtdC;
      jtdCostByCt[ct] = (jtdCostByCt[ct] || 0) + jtdC;
      if (ct === 1 && item.billable_rate_id) {
        const rate = lrMap.get(item.billable_rate_id) || 0;
        if (rate > 0) {
          const burden = shopBurden > 0 && isShopItem(item) ? shopBurden : 0;
          const jb = jtdHrs * (rate + burden);
          totalJtdBillable += jb;
          jtdBillableByCt[ct] = (jtdBillableByCt[ct] || 0) + jb;
        } else {
          const jb = jtdC * (1 + (markup[ct] || 0) / 100);
          totalJtdBillable += jb;
          jtdBillableByCt[ct] = (jtdBillableByCt[ct] || 0) + jb;
        }
      } else {
        const jb = jtdC * (1 + (markup[ct] || 0) / 100);
        totalJtdBillable += jb;
        jtdBillableByCt[ct] = (jtdBillableByCt[ct] || 0) + jb;
      }
    });
    const totalProjectBillable = totalJtdBillable + totalBillable;
    const forecastGmPct = totalProjectBillable > 0 ? (totalProjectBillable - totalProjectCost) / totalProjectBillable * 100 : null;

    // Cumulative chart: offset by JTD so lines start at the already-completed baseline
    const cumulativeBillableTotal = cumulativeBillable.map(v => v + totalJtdBillable);
    const cumulativeCostTotal = cumulativeRemCost.map(v => v + totalJtdCost);

    const unratedItems = scheduleItems.filter(item => {
      const ct = item.cost_types?.[0] || 0;
      if (ct !== 1) return false;
      const remCostItem = Math.max(0, parseNum(item.total_projected_cost) - parseNum(item.total_jtd_cost));
      if (remCostItem <= 0) return false;
      return !item.billable_rate_id;
    });
    const unratedCount = unratedItems.length;
    const unratedCost = unratedItems.reduce((s, i) => s + Math.max(0, parseNum(i.total_projected_cost) - parseNum(i.total_jtd_cost)), 0);

    // Margin by cost type includes JTD + remaining for the total project picture
    const marginByCt: Record<number, number> = {};
    [1, 2, 3, 4, 5, 6].forEach(ct => {
      const totalBillCt = (billableByCt[ct] || 0) + (jtdBillableByCt[ct] || 0);
      const totalCostCt = (remCostByCt[ct] || 0) + (jtdCostByCt[ct] || 0);
      if (totalBillCt || totalCostCt) marginByCt[ct] = totalBillCt - totalCostCt;
    });

    // Total headcount is the sum across all segments
    const headcount = periods.map((_, i) => laborSegKeys.reduce((sum, k) => sum + headcountBySegment[k][i], 0));

    // Raw remaining cost = what the grid's Rem Cost column totals (no date filtering).
    // totalCostRemaining excludes past-due items (their periods are all in the past).
    // The difference is the cost on items that are past their end date.
    const rawTotalRemCost = scheduleItems.reduce((sum, item) => {
      const vPC = parseNum(item.total_projected_cost);
      const jtdC = parseNum(item.total_jtd_cost);
      const proj = vPC > 0 ? Math.max(vPC, jtdC) : jtdC;
      return sum + Math.max(0, proj - jtdC);
    }, 0);
    const pastDueExcludedCost = Math.max(0, rawTotalRemCost - totalCostRemaining);

    // EST GM%: estimated hours × billing rate vs estimated cost (budget scenario)
    let totalEstBillable = 0;
    let totalEstCost = 0;
    scheduleItems.forEach(item => {
      const ct = item.cost_types?.[0] || 0;
      const estHrs = parseNum(item.total_est_hours);
      const estC = parseNum(item.total_est_cost);
      totalEstCost += estC;
      if (ct === 1 && item.billable_rate_id) {
        const rate = lrMap.get(item.billable_rate_id) || 0;
        if (rate > 0) {
          const burden = shopBurden > 0 && isShopItem(item) ? shopBurden : 0;
          totalEstBillable += estHrs * (rate + burden);
        } else {
          totalEstBillable += estC * (1 + (markup[ct] || 0) / 100);
        }
      } else {
        totalEstBillable += estC * (1 + (markup[ct] || 0) / 100);
      }
    });
    const estGmPct = totalEstBillable > 0 ? (totalEstBillable - totalEstCost) / totalEstBillable * 100 : null;

    // JTD GM%: what has actually been billed vs what has been spent so far
    const totalJtdCostCalc = scheduleItems.reduce((s, i) => s + parseNum(i.total_jtd_cost), 0);
    const jtdGmPct = totalJtdBillable > 0 ? (totalJtdBillable - totalJtdCostCalc) / totalJtdBillable * 100 : null;

    return { labels, headcount, headcountBySegment, cumulativeCost, jtdLine, estPiLine, actualPiLine, revenueData, periodBillable, cumulativeBillable, cumulativeRemCost, cumulativeBillableTotal, cumulativeCostTotal, marginData, totalBillable, totalCostRemaining, gmPct, totalProjectBillable, totalProjectCost, forecastGmPct, unratedCount, unratedCost, marginByCt, pastDueExcludedCost, estGmPct, jtdGmPct };
  }, [scheduleItems, periods, period, shiftSettings, activeSegmentKeys, totalJtdCost, project?.projected_revenue, project?.projected_cost, laborRates, project, phaseCodes]);

  const handleAdd = (ids: number[], groupBy: string) => {
    createMutation.mutate({ projectId: Number(projectId), phaseCodeIds: ids, groupBy });
  };

  const handleSave = (id: number, data: Partial<PhaseScheduleItem>) => {
    updateMutation.mutate({ id, data });
  };

  const handleDelete = (id: number) => {
    deleteMutation.mutate(id);
  };

  const handleBulkEditApply = async () => {
    if (selectedItems.size === 0) return;
    setBulkUpdating(true);
    const targets = scheduleItems.filter(i => selectedItems.has(i.id));
    let skippedLinked = 0;
    try {
      await Promise.all(targets.map(item => {
        const updates: any = {};
        const linked = (item.linked_resolved_count || 0) > 0;
        if (bulkEditValues.start_date && !linked) updates.start_date = bulkEditValues.start_date;
        if (bulkEditValues.end_date && !linked) updates.end_date = bulkEditValues.end_date;
        if (bulkEditValues.duration && !linked) {
          const startStr = bulkEditValues.start_date || item.start_date;
          if (startStr) {
            const dur = parseInt(bulkEditValues.duration);
            if (dur > 0) {
              const parts = startStr.substring(0, 10).split('-');
              const sd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
              updates.end_date = format(addDays(sd, dur - 1), 'yyyy-MM-dd');
            }
          }
        }
        if (bulkEditValues.contour_type) updates.contour_type = bulkEditValues.contour_type;
        if (bulkEditValues.billable_rate_id) {
          const isLabor = (item.cost_types?.[0] || 0) === 1;
          if (isLabor) {
            updates.billable_rate_id = bulkEditValues.billable_rate_id === 'unrated' ? null : parseInt(bulkEditValues.billable_rate_id, 10);
          }
        }
        if (linked && (bulkEditValues.start_date || bulkEditValues.end_date || bulkEditValues.duration)) {
          skippedLinked += 1;
        }
        if (Object.keys(updates).length === 0) return Promise.resolve();
        return phaseScheduleApi.updateItem(item.id, updates);
      }));
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
      clearSelection();
      if (skippedLinked > 0) {
        toast.info(`Skipped date updates on ${skippedLinked} GC-linked phase${skippedLinked === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      console.error('Bulk edit error:', err);
    } finally {
      setBulkUpdating(false);
    }
  };

  const handleStratusSync = async () => {
    const ok = await confirm({
      title: 'Sync quantities from Stratus?',
      message:
        'For each schedule item whose phase code matches Stratus parts, this overwrites the LF / EA quantity and installed-quantity from the latest Stratus import:\n\n' +
        '• LF rows → SUM(length) of pipe-classified parts\n' +
        '• EA rows → COUNT of parts\n' +
        '• Items with no UOM yet are auto-tagged: LF if pipe parts exist for the phase, otherwise EA\n' +
        '• Items tagged LS (or anything other than LF/EA) are skipped\n' +
        '• Items with no matching Stratus parts are left alone\n\n' +
        'Hours and costs are not touched. Manually entered LF/EA values for matched rows will be replaced.',
      confirmText: 'Sync',
    });
    if (!ok) return;
    setStratusSyncing(true);
    try {
      const res = await phaseScheduleApi.syncStratusQuantities(Number(projectId));
      const { updated, skipped, import_id, message } = res.data;
      if (!import_id) {
        toast.warning(message || 'No Stratus import found for this project. Upload one on the Stratus module first.');
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['phaseScheduleItems', projectId] });
      if (updated.length === 0) {
        toast.warning(`No quantities updated. ${skipped.length} item(s) skipped (no linked phase codes match Stratus, or item is tagged LS).`);
      } else {
        const inferred = updated.filter((u) => u.uom_inferred).length;
        const inferredNote = inferred > 0 ? ` (UOM auto-set on ${inferred})` : '';
        toast.success(`Synced ${updated.length} item${updated.length === 1 ? '' : 's'} from Stratus${inferredNote}.${skipped.length ? ` ${skipped.length} skipped.` : ''}`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Stratus sync failed.');
    } finally {
      setStratusSyncing(false);
    }
  };

  const handleExport = async (
    format: 'pdf' | 'excel',
    exportMode: GridMode,
    exportShift: string,
    exportGroups: string[],
  ) => {
    setExportLoading(true);
    try {
      const filtersActive = filteredItems.length < scheduleItems.length;
      const itemIds = filtersActive ? filteredItems.map(i => i.id) : undefined;
      const dateStr = new Date().toISOString().split('T')[0];
      const safeName = project?.number || String(projectId);

      if (format === 'excel') {
        const response = await phaseScheduleApi.downloadExcel(
          Number(projectId), exportMode, itemIds, exportGroups, exportShift,
        );
        const url = window.URL.createObjectURL(new Blob([response.data],
          { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `Phase-Schedule-${safeName}-${dateStr}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        const view = viewMode === 'weekly' ? 'grid' : viewMode;
        const response = await phaseScheduleApi.downloadPdf(
          Number(projectId), view, exportMode, itemIds, exportGroups, exportShift,
        );
        const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        const viewLabel = view === 'gantt' ? 'Gantt' : 'Grid';
        a.download = `Phase-Schedule-${viewLabel}-${safeName}-${dateStr}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
      }
      setShowExportModal(false);
    } catch (err) {
      console.error('Export failed:', err);
      toast.error('Export failed. Please try again.');
    } finally {
      setExportLoading(false);
    }
  };

  if (loadingPhaseCodes || loadingItems) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <div>
      {/* Header: charts on top — content switches based on selected grid mode */}
      {gridMode === 'manpower' && chartData ? (
        <div style={{ display: 'flex', gap: '0.875rem', alignItems: 'flex-start', marginBottom: '0.6rem' }}>
          {/* Shift Schedule card */}
          <div style={{ flexShrink: 0, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ padding: '0.5rem 0.75rem', background: '#eef2f7', borderBottom: '1px solid #e2e8f0', fontSize: '0.68rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Shift Schedule
            </div>
            <div style={{ display: 'flex', alignItems: 'center', padding: '0.25rem 0.75rem', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <span style={{ flex: 1, fontSize: '0.6rem', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Trade</span>
              {DAY_SHIFT_LABELS.map((lbl, i) => (
                <span key={i} style={{ width: 32, textAlign: 'center', fontSize: '0.6rem', fontWeight: 700, color: i >= 5 ? '#f59e0b' : '#64748b', flexShrink: 0 }}>{lbl}</span>
              ))}
              <span style={{ width: 40, textAlign: 'right', fontSize: '0.6rem', color: '#94a3b8', flexShrink: 0 }}>Wk</span>
            </div>
            {SEGMENT_DEFINITIONS.filter(d => d.isLabor && (activeSegmentKeys.length > 0 ? activeSegmentKeys.includes(d.key) : true)).map((def, ri) => {
              const s = shiftSettings[def.key] ?? { ...DEFAULT_DAY_SHIFT };
              const total = weeklyHrsFromDay(s);
              return (
                <div key={def.key} style={{ display: 'flex', alignItems: 'center', padding: '0.28rem 0.75rem', borderBottom: '1px solid #f1f5f9', background: ri % 2 === 0 ? '#fff' : '#f8fafc' }}>
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 110 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: LABOR_CHART_COLORS[def.key] ?? '#6b7280', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.7rem', color: '#374151', whiteSpace: 'nowrap' }}>{def.label}</span>
                  </div>
                  {DAY_SHIFT_KEYS.map((day, di) => (
                    <input key={day} type="number" min={0} max={16} step={0.5} value={s[day]}
                      onChange={e => updateShiftDay(def.key, day, Number(e.target.value))}
                      style={{ width: 32, padding: '0.15rem 0', border: '1px solid #e2e8f0', borderRadius: 3, fontSize: '0.7rem', textAlign: 'center', fontFamily: 'inherit', flexShrink: 0, background: di >= 5 ? '#fffbeb' : '#fff', color: s[day] === 0 ? '#cbd5e1' : '#1e293b' }}
                    />
                  ))}
                  <span style={{ width: 40, textAlign: 'right', fontSize: '0.7rem', fontWeight: 600, color: '#3b82f6', flexShrink: 0 }}>{total}h</span>
                </div>
              );
            })}
          </div>
          {/* Labor Resources by Month */}
          <CopyChartCard title="Labor Resources by Month" height={160}>
            <Line
              data={{ labels: chartData.labels, datasets: SEGMENT_DEFINITIONS.filter(d => d.isLabor && chartData.headcountBySegment[d.key]?.some(v => v > 0)).map(def => ({ label: def.label, data: chartData.headcountBySegment[def.key] ?? [], borderColor: LABOR_CHART_COLORS[def.key] ?? '#6b7280', backgroundColor: (LABOR_CHART_COLORS[def.key] ?? '#6b7280') + '18', tension: 0.4, pointRadius: 0, pointHoverRadius: 5, borderWidth: 2, fill: false })) }}
              options={{
                maintainAspectRatio: false, responsive: true,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                  legend: { display: true, position: 'top', labels: { boxWidth: 12, boxHeight: 2, font: { size: 10 }, padding: 8, usePointStyle: true, pointStyleWidth: 12 } },
                  tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${(ctx.parsed.y ?? 0).toFixed(1)} workers` } },
                },
                scales: {
                  x: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, maxRotation: 45, color: '#64748b' } },
                  y: { grid: { color: '#f1f5f9' }, beginAtZero: true, ticks: { font: { size: 9 }, color: '#64748b' } },
                },
              }}
            />
          </CopyChartCard>
          {/* Revenue by Month */}
          <CopyChartCard
            title={<>Revenue by Month{!project?.projected_revenue && <span style={{ fontSize: '0.6rem', color: '#94a3b8', fontWeight: 400, textTransform: 'none', letterSpacing: 0, marginLeft: '0.35rem' }}>(projected cost — add revenue to project to scale)</span>}</>}
            height={160}
          >
            <Bar
              data={{ labels: chartData.labels, datasets: [{ label: project?.projected_revenue ? 'Revenue' : 'Projected Cost', data: chartData.revenueData, backgroundColor: '#10b98170', borderColor: '#10b981', borderWidth: 1, borderRadius: 2 }] }}
              options={{
                maintainAspectRatio: false, responsive: true,
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => { const v = ctx.parsed.y ?? 0; if (v >= 1000000) return `$${(v / 1000000).toFixed(1)}M`; if (v >= 1000) return `$${Math.round(v / 1000)}K`; return `$${Math.round(v)}`; } } } },
                scales: {
                  x: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, maxRotation: 45, color: '#64748b' } },
                  y: { grid: { color: '#f1f5f9' }, beginAtZero: true, ticks: { font: { size: 9 }, color: '#64748b', callback: v => { const n = Number(v); if (n >= 1000000) return `$${(n / 1000000).toFixed(1)}M`; if (n >= 1000) return `$${Math.round(n / 1000)}K`; return `$${n}`; } } },
                },
              }}
            />
          </CopyChartCard>
        </div>
      ) : gridMode === 'billable' && chartData ? (
        <div style={{ display: 'flex', gap: '0.875rem', alignItems: 'flex-start', marginBottom: '0.6rem' }}>
          {/* GM% stats card */}
          <div style={{ flexShrink: 0, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ padding: '0.5rem 0.75rem', background: '#eef2f7', borderBottom: '1px solid #e2e8f0', fontSize: '0.68rem', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Billable Summary
            </div>
            <div style={{ padding: '0.75rem', display: 'flex', gap: '1.25rem' }}>
              {/* Left column — billing metrics */}
              <div style={{ minWidth: 120 }}>
                {(() => {
                  const fmtBig = (v: number) => Math.abs(v) >= 1e6 ? `$${(v/1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `$${Math.round(v/1000)}K` : `$${Math.round(v)}`;
                  const margin = chartData.totalBillable - chartData.totalCostRemaining;
                  const excl = chartData.pastDueExcludedCost;
                  const gmColor = (v: number | null) => v == null ? '#64748b' : v >= 10 ? '#10b981' : v >= 0 ? '#d97706' : '#ef4444';
                  return (
                    <>
                      {/* Forecast GM% — big, with Est and JTD sub-metrics */}
                      <div style={{ marginBottom: '0.6rem' }}>
                        <div style={{ fontSize: '0.58rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.1rem' }}>Forecast GM%</div>
                        <div style={{ fontSize: '1.6rem', fontWeight: 700, color: gmColor(chartData.forecastGmPct), lineHeight: 1 }}>
                          {chartData.forecastGmPct != null ? `${chartData.forecastGmPct.toFixed(1)}%` : '—'}
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                          <div title="Est GM%: billable at current rates vs estimated cost">
                            <div style={{ fontSize: '0.55rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Est</div>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: gmColor(chartData.estGmPct) }}>
                              {chartData.estGmPct != null ? `${chartData.estGmPct.toFixed(1)}%` : '—'}
                            </div>
                          </div>
                          <div style={{ width: 1, background: '#e2e8f0', alignSelf: 'stretch' }} />
                          <div title="JTD GM%: billable on JTD hours vs JTD cost spent">
                            <div style={{ fontSize: '0.55rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>JTD</div>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: gmColor(chartData.jtdGmPct) }}>
                              {chartData.jtdGmPct != null ? `${chartData.jtdGmPct.toFixed(1)}%` : '—'}
                            </div>
                          </div>
                        </div>
                      </div>
                      {/* Remaining metrics */}
                      {[
                        { label: 'Proj. Billable', value: fmtBig(chartData.totalProjectBillable), color: '#db2777', warning: null },
                        { label: 'Rem. Billable',  value: fmtBig(chartData.totalBillable),        color: '#9d174d', warning: null },
                        { label: 'Rem. Cost',      value: fmtBig(chartData.totalCostRemaining),   color: '#64748b',
                          warning: excl > 0 ? `+${fmtBig(excl)} on past-due items excluded from forecast` : null },
                        { label: 'Rem. Margin',    value: fmtBig(margin), color: margin >= 0 ? '#10b981' : '#ef4444', warning: null },
                      ].map(s => (
                        <div key={s.label} style={{ marginBottom: '0.6rem' }}>
                          <div style={{ fontSize: '0.58rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.1rem' }}>{s.label}</div>
                          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: s.color, lineHeight: 1 }}>{s.value}</div>
                          {s.warning && (
                            <div title={s.warning} style={{ marginTop: '0.2rem', display: 'inline-flex', alignItems: 'center', gap: 3, background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 3, padding: '1px 5px', cursor: 'default' }}>
                              <span style={{ fontSize: '0.6rem', color: '#92400e', fontWeight: 600 }}>⚠ {s.warning}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </>
                  );
                })()}
                {chartData.unratedCount > 0 && (
                  <button onClick={toggleUnratedFilter} style={{ marginTop: '0.5rem', padding: '0.4rem 0.5rem', background: showUnratedOnly ? '#dc2626' : '#fef2f2', border: `1px solid ${showUnratedOnly ? '#dc2626' : '#fecaca'}`, borderRadius: 4, cursor: 'pointer', textAlign: 'left', width: '100%' }}>
                    <div style={{ fontSize: '0.62rem', fontWeight: 700, color: showUnratedOnly ? '#fff' : '#dc2626', marginBottom: '0.15rem' }}>
                      {chartData.unratedCount} Unrated Item{chartData.unratedCount !== 1 ? 's' : ''}{showUnratedOnly ? ' ✕' : ''}
                    </div>
                    <div style={{ fontSize: '0.6rem', color: showUnratedOnly ? '#fecaca' : '#7f1d1d' }}>
                      {(() => { const v = chartData.unratedCost; if (v >= 1e6) return `$${(v/1e6).toFixed(1)}M`; if (v >= 1e3) return `$${Math.round(v/1000)}K`; return `$${Math.round(v)}`; })()} labor cost with no billing rate
                    </div>
                  </button>
                )}
              </div>
              {/* Right column — GMP section, only when projected_revenue is set */}
              {project?.projected_revenue ? (() => {
                const fmtBig = (v: number) => Math.abs(v) >= 1e6 ? `$${(v/1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `$${Math.round(v/1000)}K` : `$${Math.round(v)}`;
                const cap = Number(project.projected_revenue);
                const forecast = chartData.totalProjectBillable;
                const vsCap = cap - forecast;
                const overCap = vsCap < 0;
                const effectiveBillable = Math.min(forecast, cap);
                const effGmPct = effectiveBillable > 0
                  ? (effectiveBillable - chartData.totalProjectCost) / effectiveBillable * 100
                  : null;
                return (
                  <div style={{ minWidth: 110, borderLeft: '1px solid #e2e8f0', paddingLeft: '1.25rem' }}>
                    <div style={{ fontSize: '0.58rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.6rem' }}>GMP</div>
                    {[
                      { label: 'GMP Cap', value: fmtBig(cap), color: '#374151' },
                      { label: overCap ? 'Over Cap' : 'Under Cap', value: `${overCap ? '-' : '+'}${fmtBig(Math.abs(vsCap))}`, color: overCap ? '#ef4444' : '#10b981' },
                      { label: 'Eff. GM%', value: effGmPct != null ? `${effGmPct.toFixed(1)}%` : '—', color: effGmPct != null ? (effGmPct >= 0 ? '#10b981' : '#ef4444') : '#64748b' },
                    ].map(s => (
                      <div key={s.label} style={{ marginBottom: '0.6rem' }}>
                        <div style={{ fontSize: '0.58rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.1rem' }}>{s.label}</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 700, color: s.color, lineHeight: 1 }}>{s.value}</div>
                      </div>
                    ))}
                  </div>
                );
              })() : null}
            </div>
          </div>
          {/* Monthly Billable & Margin (combined) */}
          <CopyChartCard title="Monthly Billable &amp; Margin" height={160}>
            <ReactChart
              type="bar"
              data={{ labels: chartData.labels, datasets: [
                { type: 'bar' as const, label: 'Billable', data: chartData.periodBillable, backgroundColor: '#db277740', borderColor: '#db2777', borderWidth: 1, borderRadius: 2, order: 2 },
                { type: 'line' as const, label: 'Margin', data: chartData.marginData, borderColor: '#10b981', backgroundColor: 'transparent', borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: 0.3, order: 1 },
              ] }}
              options={{
                maintainAspectRatio: false, responsive: true,
                plugins: { legend: { display: true, position: 'top' as const, labels: { font: { size: 9 }, boxWidth: 10, padding: 6, usePointStyle: true } }, tooltip: { mode: 'index' as const, intersect: false, callbacks: { label: (ctx: any) => { const v = ctx.parsed.y ?? 0; const lbl = ctx.dataset.label || ''; if (Math.abs(v) >= 1e6) return `${lbl}: $${(v/1e6).toFixed(1)}M`; if (Math.abs(v) >= 1e3) return `${lbl}: $${Math.round(v/1000)}K`; return `${lbl}: $${Math.round(v)}`; } } } },
                scales: {
                  x: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, maxRotation: 45, color: '#64748b' } },
                  y: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, color: '#64748b', callback: (v: any) => { const n = Number(v); if (Math.abs(n) >= 1e6) return `$${(n/1e6).toFixed(1)}M`; if (Math.abs(n) >= 1e3) return `$${Math.round(n/1000)}K`; return `$${n}`; } } },
                },
              }}
            />
          </CopyChartCard>
          {/* Cumulative Billable vs Cost */}
          <CopyChartCard title="Cumulative Billable vs Cost" height={160}>
            <Line
              data={{ labels: chartData.labels, datasets: [
                { label: 'Billable', data: chartData.cumulativeBillableTotal, borderColor: '#db2777', backgroundColor: '#db277718', fill: true, tension: 0.4, pointRadius: 0, pointHoverRadius: 5, borderWidth: 2 },
                { label: 'Cost', data: chartData.cumulativeCostTotal, borderColor: '#64748b', backgroundColor: 'transparent', fill: false, tension: 0.4, pointRadius: 0, pointHoverRadius: 5, borderWidth: 1.5, borderDash: [5, 3] },
              ] }}
              options={{
                maintainAspectRatio: false, responsive: true,
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: true, position: 'top', labels: { font: { size: 9 }, boxWidth: 10, padding: 6, usePointStyle: true } }, tooltip: { callbacks: { label: ctx => { const v = ctx.parsed.y ?? 0; const lbl = ctx.dataset.label || ''; if (v >= 1e6) return `${lbl}: $${(v/1e6).toFixed(1)}M`; if (v >= 1e3) return `${lbl}: $${Math.round(v/1000)}K`; return `${lbl}: $${Math.round(v)}`; } } } },
                scales: {
                  x: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, maxRotation: 45, color: '#64748b' } },
                  y: { grid: { color: '#f1f5f9' }, beginAtZero: true, ticks: { font: { size: 9 }, color: '#64748b', callback: v => { const n = Number(v); if (n >= 1e6) return `$${(n/1e6).toFixed(1)}M`; if (n >= 1e3) return `$${Math.round(n/1000)}K`; return `$${n}`; } } },
                },
              }}
            />
          </CopyChartCard>
          {/* Margin by Cost Type (doughnut) */}
          <CopyChartCard title="Margin by Cost Type" height={160} flex={0.6}>
            {(() => {
              const entries = Object.entries(chartData.marginByCt)
                .map(([ct, v]) => ({ ct: Number(ct), v }))
                .filter(e => Math.abs(e.v) > 0.5);
              if (entries.length === 0) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', fontSize: '0.75rem' }}>No data</div>;
              const fmtV = (v: number) => Math.abs(v) >= 1e6 ? `$${(v/1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `$${Math.round(v/1000)}K` : `$${Math.round(v)}`;
              return (
                <Doughnut
                  data={{
                    labels: entries.map(e => CT_LABELS[e.ct] || `CT${e.ct}`),
                    datasets: [{ data: entries.map(e => Math.abs(e.v)), backgroundColor: entries.map(e => e.v >= 0 ? (CT_COLORS[e.ct] || '#64748b') + 'bb' : '#ef444488'), borderColor: entries.map(e => e.v >= 0 ? (CT_COLORS[e.ct] || '#64748b') : '#ef4444'), borderWidth: 1.5 }],
                  }}
                  options={{
                    maintainAspectRatio: false, responsive: true, cutout: '60%',
                    plugins: {
                      legend: { display: true, position: 'right' as const, labels: { font: { size: 9 }, boxWidth: 10, padding: 4, usePointStyle: true, generateLabels: chart => chart.data.labels!.map((lbl, i) => ({ text: `${lbl}: ${fmtV(entries[i].v)}`, fillStyle: (chart.data.datasets[0].backgroundColor as string[])[i], strokeStyle: (chart.data.datasets[0].borderColor as string[])[i], lineWidth: 1.5, hidden: false, index: i })) } },
                      tooltip: { callbacks: { label: ctx => { const e = entries[ctx.dataIndex]; return `${CT_LABELS[e.ct] || `CT${e.ct}`}: ${fmtV(e.v)}${e.v < 0 ? ' (loss)' : ''}`; } } },
                    },
                  }}
                />
              );
            })()}
          </CopyChartCard>
        </div>
      ) : chartData ? (
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.6rem', alignItems: 'stretch' }}>
          <CopyChartCard
            title="Manpower (Workers)"
            height="110px"
            cardStyle={{ background: 'white', borderRadius: '8px', padding: '0.4rem 0.5rem 0.2rem' }}
            titleStyle={{ fontSize: '0.6rem', fontWeight: 600, color: '#64748b', marginBottom: '0.2rem', letterSpacing: 0 }}
          >
            <Line
              data={{ labels: chartData.labels, datasets: SEGMENT_DEFINITIONS.filter(d => d.isLabor && chartData.headcountBySegment[d.key]?.some(v => v > 0)).map(def => ({ label: def.label, data: chartData.headcountBySegment[def.key] ?? [], borderColor: LABOR_CHART_COLORS[def.key] ?? '#6b7280', backgroundColor: (LABOR_CHART_COLORS[def.key] ?? '#6b7280') + '18', tension: 0.4, pointRadius: 0, pointHitRadius: 8, borderWidth: 1.5, fill: false })) }}
              options={{
                responsive: true, maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: true, position: 'top', labels: { font: { size: 7 }, boxWidth: 8, padding: 3, usePointStyle: true } }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${(ctx.parsed.y ?? 0).toFixed(1)} workers` } } },
                scales: {
                  x: { ticks: { font: { size: 7 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5 }, grid: { display: false } },
                  y: { ticks: { font: { size: 7 } }, grid: { color: '#f1f5f9' }, beginAtZero: true }
                }
              }}
            />
          </CopyChartCard>
          <CopyChartCard
            title="Cashflow (Cumulative)"
            height="110px"
            cardStyle={{ background: 'white', borderRadius: '8px', padding: '0.4rem 0.5rem 0.2rem' }}
            titleStyle={{ fontSize: '0.6rem', fontWeight: 600, color: '#64748b', marginBottom: '0.2rem', letterSpacing: 0 }}
          >
            <Line
              data={{ labels: chartData.labels, datasets: [
                { label: 'Planned', data: chartData.cumulativeCost, borderColor: '#3b82f6', borderDash: [6, 3], backgroundColor: 'rgba(59,130,246,0.08)', fill: true, tension: 0.4, pointRadius: 0, pointHitRadius: 8, borderWidth: 1.5 },
                { label: 'Actual (JTD)', data: chartData.jtdLine, borderColor: '#10b981', backgroundColor: 'transparent', fill: false, tension: 0, pointRadius: 0, borderWidth: 1.5, spanGaps: false }
              ] }}
              options={{
                responsive: true, maintainAspectRatio: false,
                plugins: {
                  legend: { display: true, position: 'top', labels: { font: { size: 7 }, boxWidth: 8, padding: 4 } },
                  tooltip: { callbacks: { label: (ctx) => { const v = ctx.parsed.y ?? 0; const lbl = ctx.dataset.label || ''; if (v >= 1000000) return `${lbl}: $${(v / 1000000).toFixed(2)}M`; if (v >= 1000) return `${lbl}: $${(v / 1000).toFixed(0)}K`; return `${lbl}: $${v.toFixed(0)}`; } } }
                },
                scales: {
                  x: { ticks: { font: { size: 7 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5 }, grid: { display: false } },
                  y: { ticks: { font: { size: 7 }, callback: (v) => typeof v === 'number' ? (v >= 1000000 ? `$${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `$${(v / 1000).toFixed(0)}K` : `$${v}`) : v }, grid: { color: '#f1f5f9' } }
                }
              }}
            />
          </CopyChartCard>
          <CopyChartCard
            title="Productivity Index (Labor)"
            height="110px"
            cardStyle={{ background: 'white', borderRadius: '8px', padding: '0.4rem 0.5rem 0.2rem' }}
            titleStyle={{ fontSize: '0.6rem', fontWeight: 600, color: '#64748b', marginBottom: '0.2rem', letterSpacing: 0 }}
          >
            <Line
              data={{ labels: chartData.labels, datasets: [
                { label: 'Estimated PI', data: chartData.estPiLine, borderColor: '#3b82f6', borderDash: [6, 3], backgroundColor: 'rgba(59,130,246,0.08)', fill: true, tension: 0.4, pointRadius: 0, pointHitRadius: 8, borderWidth: 1.5 },
                { label: 'Actual PI', data: chartData.actualPiLine, borderColor: '#10b981', backgroundColor: 'transparent', fill: false, tension: 0, pointRadius: 0, borderWidth: 2, spanGaps: false }
              ] }}
              options={{
                responsive: true, maintainAspectRatio: false,
                plugins: {
                  legend: { display: true, position: 'top', labels: { font: { size: 7 }, boxWidth: 8, padding: 4 } },
                  tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label || ''}: ${(ctx.parsed.y ?? 0).toFixed(2)} qty/hr` } }
                },
                scales: {
                  x: { ticks: { font: { size: 7 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5 }, grid: { display: false } },
                  y: { ticks: { font: { size: 7 }, callback: (v) => typeof v === 'number' ? v.toFixed(1) : v }, grid: { color: '#f1f5f9' }, beginAtZero: true }
                }
              }}
            />
          </CopyChartCard>
        </div>
      ) : null}
      {/* Single horizontal toolbar: title · stats · view/mode/shift/zoom · spacer · actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ flexShrink: 0 }}>
          <Link to={`/projects/${projectId}`} style={{ color: '#64748b', textDecoration: 'none', fontSize: '0.72rem' }}>&larr; Back to Project</Link>
          <h1 style={{ margin: '0.1rem 0 0', fontSize: '1.15rem', lineHeight: 1.1 }}>Phase Schedule</h1>
          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{project?.name || 'Project'}</div>
        </div>
        <div style={{ display: 'flex', gap: '0.9rem', flexShrink: 0 }}>
          {[
            { label: 'Est', value: fmtCompact(totalEstCost), color: '#1e293b' },
            { label: 'JTD', value: fmtCompact(totalJtdCost), color: '#3b82f6' },
            { label: 'Rem', value: fmtCompact(totalEstCost - totalJtdCost), color: '#10b981' },
            { label: 'Items', value: String(scheduleItems.length), color: '#64748b' },
          ].map(s => (
            <div key={s.label} style={{ display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
              <span style={{ fontSize: '0.6rem', color: '#94a3b8', textTransform: 'uppercase' }}>{s.label}</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: s.color }}>{s.value}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden' }}>
          <button onClick={() => setViewMode('gantt')} style={{ padding: '0.3rem 0.6rem', border: 'none', backgroundColor: viewMode === 'gantt' ? '#3b82f6' : 'white', color: viewMode === 'gantt' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>Gantt</button>
          <button onClick={() => setViewMode('grid')} style={{ padding: '0.3rem 0.6rem', border: 'none', borderLeft: '1px solid #e2e8f0', backgroundColor: viewMode === 'grid' ? '#3b82f6' : 'white', color: viewMode === 'grid' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>Grid</button>
          <button onClick={handleSwitchToWeekly} style={{ padding: '0.3rem 0.6rem', border: 'none', borderLeft: '1px solid #e2e8f0', backgroundColor: viewMode === 'weekly' ? '#7c3aed' : 'white', color: viewMode === 'weekly' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>Weekly Prod</button>
        </div>
        {(viewMode === 'grid') && (
          <div style={{ display: 'flex', border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden' }}>
            <button onClick={() => setGridMode('cost')} style={{ padding: '0.3rem 0.6rem', border: 'none', backgroundColor: gridMode === 'cost' ? '#10b981' : 'white', color: gridMode === 'cost' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>$ Cost</button>
            <button onClick={() => setGridMode('qty')} style={{ padding: '0.3rem 0.6rem', border: 'none', borderLeft: '1px solid #e2e8f0', backgroundColor: gridMode === 'qty' ? '#10b981' : 'white', color: gridMode === 'qty' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>Qty</button>
            <button onClick={() => setGridMode('manpower')} style={{ padding: '0.3rem 0.6rem', border: 'none', borderLeft: '1px solid #e2e8f0', backgroundColor: gridMode === 'manpower' ? '#10b981' : 'white', color: gridMode === 'manpower' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>Manpower</button>
            <button onClick={() => setGridMode('billable')} title="Customer billing forecast using labor rates + cost-type markup %" style={{ padding: '0.3rem 0.6rem', border: 'none', borderLeft: '1px solid #e2e8f0', backgroundColor: gridMode === 'billable' ? '#db2777' : 'white', color: gridMode === 'billable' ? 'white' : '#1e293b', cursor: 'pointer', fontSize: '0.75rem' }}>$ Billable</button>
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }} />
        <button className="btn btn-primary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }} onClick={() => setShowAddModal(true)}>Add Phase Codes</button>
        <button
          onClick={() => setShowProvisionalModal(true)}
          title="Manually enter phase codes when Vista isn't set up yet (for billing forecasts on new projects)"
          style={{
            padding: '0.3rem 0.75rem', fontSize: '0.75rem',
            border: '1px solid #fde68a', borderRadius: '6px',
            backgroundColor: '#fefce8', color: '#854d0e', cursor: 'pointer',
          }}
        >
          ✎ Manual Codes
        </button>
        <button
          onClick={() => setShowBillingModal(true)}
          title="Configure billable labor rates and markup % by cost type"
          style={{
            padding: '0.3rem 0.75rem', fontSize: '0.75rem',
            border: '1px solid #e2e8f0', borderRadius: '6px',
            backgroundColor: 'white', color: '#1e293b', cursor: 'pointer',
          }}
        >
          💲 Billing Rates
        </button>
        <button
          onClick={handleStratusSync}
          disabled={stratusSyncing || scheduleItems.length === 0}
          title="Sync LF / EA quantities from the latest Stratus import"
          style={{
            padding: '0.3rem 0.75rem', fontSize: '0.75rem',
            border: '1px solid #e2e8f0', borderRadius: '6px',
            backgroundColor: stratusSyncing ? '#f1f5f9' : 'white',
            color: stratusSyncing ? '#94a3b8' : '#1e293b',
            cursor: stratusSyncing || scheduleItems.length === 0 ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', gap: '0.3rem'
          }}
        >
          {stratusSyncing ? 'Syncing...' : '☁ Sync Qty from Stratus'}
        </button>
        <button
          onClick={() => setShowExportModal(true)}
          disabled={scheduleItems.length === 0}
          style={{
            padding: '0.3rem 0.75rem', fontSize: '0.75rem',
            border: '1px solid #e2e8f0', borderRadius: '6px',
            backgroundColor: 'white', color: '#1e293b',
            cursor: scheduleItems.length === 0 ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', gap: '0.3rem'
          }}
        >
          ↓ Export
        </button>
      </div>

      {/* Job filter row */}
      {projectJobs.length > 1 && (
        <div style={{ marginBottom: '0.5rem', display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Jobs:</span>
          <button
            onClick={() => setSelectedJobFilter(new Set())}
            style={{
              fontSize: '0.7rem', padding: '0.2rem 0.5rem', borderRadius: '4px',
              border: selectedJobFilter.size === 0 ? '2px solid #3b82f6' : '1px solid #cbd5e1',
              background: selectedJobFilter.size === 0 ? '#eff6ff' : '#fff',
              cursor: 'pointer', fontWeight: selectedJobFilter.size === 0 ? 600 : 400,
            }}
          >
            All Jobs ({projectJobs.length})
          </button>
          {projectJobs.map(j => (
            <button
              key={j.job}
              onClick={() => toggleJobFilter(j.job)}
              title={j.job_description}
              style={{
                fontSize: '0.7rem', padding: '0.2rem 0.5rem', borderRadius: '4px',
                border: selectedJobFilter.has(j.job) ? '2px solid #3b82f6' : '1px solid #cbd5e1',
                background: selectedJobFilter.has(j.job) ? '#eff6ff' : '#fff',
                cursor: 'pointer', fontWeight: selectedJobFilter.has(j.job) ? 600 : 400,
              }}
            >
              {j.job}
            </button>
          ))}
          {selectedJobFilter.size > 0 && selectedJobFilter.size <= 2 && (() => {
            const descs = projectJobs.filter(j => selectedJobFilter.has(j.job)).map(j => j.job_description).filter(Boolean);
            return descs.length ? (
              <span style={{ fontSize: '0.7rem', color: '#475569', fontStyle: 'italic', marginLeft: '0.25rem' }}>
                — {descs.join(', ')}
              </span>
            ) : null;
          })()}
        </div>
      )}

      {/* Reconciliation review banner */}
      {pendingReconciliations.length > 0 && (
        <div style={{ marginBottom: '0.6rem', padding: '0.5rem 0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
          <div style={{ fontSize: '0.82rem', color: '#854d0e' }}>
            <b>{pendingReconciliations.length}</b> provisional code{pendingReconciliations.length === 1 ? '' : 's'} {pendingReconciliations.length === 1 ? 'has' : 'have'} new Vista data — review before customer forecasts update.
          </div>
          <button onClick={() => setShowReconcileModal(true)}
            style={{ padding: '0.3rem 0.75rem', border: 'none', borderRadius: '6px', backgroundColor: '#854d0e', color: 'white', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 500 }}>
            Review
          </button>
        </div>
      )}

      {/* Bulk edit bar (shared across Gantt and Grid views) */}
      {scheduleItems.length > 0 && (
        <BulkEditBar items={scheduleItems} selectedItems={selectedItems} laborRates={laborRates}
          bulkEditValues={bulkEditValues} onBulkEditChange={setBulkEditValues}
          onApply={handleBulkEditApply} onClear={clearSelection} bulkUpdating={bulkUpdating}
          showUndatedOnly={showUndatedOnly} onToggleUndatedFilter={toggleUndatedFilter}
          showPastDueOnly={showPastDueOnly} onTogglePastDueFilter={togglePastDueFilter}
          hiddenCount={hiddenCount} showHiddenItems={showHiddenItems} onToggleShowHidden={toggleShowHidden}
          onMarkInactive={handleMarkInactive} onMarkActive={handleMarkActive} />
      )}
      {bulkUpdating && (
        <div style={{ textAlign: 'center', padding: '1rem', color: '#3b82f6', fontSize: '0.9rem' }}>
          Updating... Please wait.
        </div>
      )}

      {/* Main view */}
      {scheduleItems.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <div style={{ fontSize: '1.1rem', color: '#64748b', marginBottom: '1rem' }}>
            No phase codes scheduled yet
          </div>
          <div style={{ fontSize: '0.9rem', color: '#94a3b8', marginBottom: '1.5rem' }}>
            {phaseCodes.length > 0
              ? `${phaseCodes.length} phase codes available from Vista. Click "Add Phase Codes" to start scheduling.`
              : 'Import phase codes via Vista Data Settings to get started.'}
          </div>
          {phaseCodes.length > 0 && (
            <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>Add Phase Codes</button>
          )}
        </div>
      ) : (
        viewMode === 'weekly'
          ? <div style={{ height: 'calc(100vh - 195px)', minHeight: 480, display: 'flex', flexDirection: 'column' }}>
              <WeeklyProductionGrid
                projectId={Number(projectId)}
                projectStartDate={project?.start_date ?? project?.effective_start_date}
                projectEndDate={project?.end_date ?? project?.effective_end_date}
                externalItems={filteredItems as any}
              />
            </div>
          : viewMode === 'gantt'
          ? <GanttView items={filteredItems} allItems={scheduleItems} months={months} projectId={Number(projectId)} onUpdate={handleInlineUpdate} onEdit={setEditingItem} costTypeGroups={costTypeGroups} collapsedGroups={collapsedGroups} onToggleGroup={toggleGroup}
              selectedItems={selectedItems} onToggleItem={toggleItemSelection} onToggleGroupSelection={toggleGroupSelection} onToggleAll={toggleAllSelection}
              filterText={filterText} onFilterChange={setFilterText}
              sortDir={sortDir} onSortChange={() => setSortDir(d => d === 'none' ? 'asc' : d === 'asc' ? 'desc' : 'none')}
              ctFilter={costTypeFilter} onCtFilterToggle={toggleCostTypeFilter} onCtFilterClear={clearCostTypeFilter}
              availablePrefixes={availablePrefixes} prefixFilter={prefixFilter} onPrefixFilterToggle={togglePrefixFilter} onPrefixFilterClear={clearPrefixFilter} />
          : <div style={{ display: 'flex', flexDirection: 'column' }}>
              {/* Grid zoom toolbar — mirrors Gantt zoom toolbar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', justifyContent: 'flex-end' }}>
                <span style={{ fontSize: '0.65rem', color: '#94a3b8', marginRight: 4 }}>Zoom:</span>
                {(['week', 'month', 'quarter', 'year'] as Period[]).map(z => (
                  <button key={z} onClick={() => setPeriod(z)}
                    style={{ padding: '2px 10px', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', borderRadius: 4,
                      background: period === z ? '#3b82f6' : '#fff', color: period === z ? '#fff' : '#64748b',
                      border: `1px solid ${period === z ? '#3b82f6' : '#cbd5e1'}` }}>
                    {z.charAt(0).toUpperCase() + z.slice(1)}
                  </button>
                ))}
              </div>
              <GridView items={filteredItems} allItems={scheduleItems} months={periods} mode={gridMode} shift={avgDayShiftFrom(shiftSettings, SEGMENT_DEFINITIONS.filter(d => d.isLabor && (activeSegmentKeys.length > 0 ? activeSegmentKeys.includes(d.key) : true)).map(d => d.key))} period={period} laborRates={laborRates} markupByCt={buildMarkupByCt(project)} shopBurdenBillable={Number(project?.shop_burden_billable_rate ?? 0)} projectId={Number(projectId)} onUpdate={handleInlineUpdate} onEdit={setEditingItem} costTypeGroups={costTypeGroups} collapsedGroups={collapsedGroups} onToggleGroup={toggleGroup}
                selectedItems={selectedItems} onToggleItem={toggleItemSelection} onToggleGroupSelection={toggleGroupSelection} onToggleAll={toggleAllSelection}
                filterText={filterText} onFilterChange={setFilterText}
                sortDir={sortDir} onSortChange={() => setSortDir(d => d === 'none' ? 'asc' : d === 'asc' ? 'desc' : 'none')}
                ctFilter={costTypeFilter} onCtFilterToggle={toggleCostTypeFilter} onCtFilterClear={clearCostTypeFilter}
                availablePrefixes={availablePrefixes} prefixFilter={prefixFilter} onPrefixFilterToggle={togglePrefixFilter} onPrefixFilterClear={clearPrefixFilter} />
            </div>
      )}

      {/* Add Phase Codes Modal */}
      {showAddModal && (
        <AddPhaseCodesModal
          phaseCodes={phaseCodes}
          scheduledIds={scheduledIds}
          onAdd={handleAdd}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {showProvisionalModal && (
        <ProvisionalCodesModal
          projectId={Number(projectId)}
          defaultJob={project?.number || ''}
          onClose={() => setShowProvisionalModal(false)}
        />
      )}

      {showReconcileModal && (
        <ReconciliationDialog
          projectId={Number(projectId)}
          rows={pendingReconciliations}
          onClose={() => setShowReconcileModal(false)}
        />
      )}

      {/* Billing Rates Modal */}
      {showBillingModal && project && (
        <BillingRatesModal
          projectId={Number(projectId)}
          project={project}
          rates={laborRates}
          onClose={() => setShowBillingModal(false)}
        />
      )}

      {/* Export Options Modal */}
      {showExportModal && (
        <ExportOptionsModal
          initialMode={gridMode}
          initialShift={nearestShiftKey(avgDayShiftFrom(shiftSettings, SEGMENT_DEFINITIONS.filter(d => d.isLabor && (activeSegmentKeys.length > 0 ? activeSegmentKeys.includes(d.key) : true)).map(d => d.key)))}
          loading={exportLoading}
          onExport={handleExport}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* Edit Panel */}
      {editingItem && (
        <EditItemPanel
          key={editingItem.id}
          item={editingItem}
          months={months}
          projectId={Number(projectId)}
          provisionalCodes={provisionalCodes}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  );
};

export default PhaseSchedule;
