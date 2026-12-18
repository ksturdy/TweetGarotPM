import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  fadeGainReportApi,
  FadeGainFilters,
  FadeGainEntry,
} from '../../services/fadeGainReport';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useAuth } from '../../context/AuthContext';
import '../../styles/SalesPipeline.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

// ── Formatters ────────────────────────────────────────────────────────────────

const fmtCurrency = (v: number | null | undefined): string => {
  if (v === null || v === undefined || isNaN(Number(v))) return '-';
  const n = Number(v);
  if (n === 0) return '$0';
  return (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString();
};

const fmtK = (v: number): string => {
  if (v === 0) return '$0';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
};

const fmtDate = (d: string | null | undefined): string => {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

// ── Colors ────────────────────────────────────────────────────────────────────

const GAIN_COLOR  = 'rgba(5, 150, 105, 0.88)';
const FADE_COLOR  = 'rgba(220, 38, 38, 0.88)';
const GAIN_DIM    = 'rgba(5, 150, 105, 0.18)';
const FADE_DIM    = 'rgba(220, 38, 38, 0.18)';
const GAIN_BORDER = '#059669';
const FADE_BORDER = '#dc2626';

const netColor = (v: number) => v >= 0 ? '#059669' : '#dc2626';

// ── Cost Type Descriptions ────────────────────────────────────────────────────

const COST_TYPE_LABELS: Record<string, string> = {
  // Numeric codes (Vista/DB integers)
  '1': 'Labor',
  '2': 'Material',
  '3': 'Subcontracts',
  '4': 'Rentals',
  '5': 'MEP Equipment',
  '6': 'General Conditions',
  // Letter codes (some tenants use letter-based types)
  'L': 'Labor',
  'M': 'Material',
  'S': 'Subcontract',
  'E': 'Equipment',
  'O': 'Other / Overhead',
  'B': 'Burden',
  'T': 'Tools',
  'F': 'Fees',
  'I': 'Insurance',
  'P': 'Permits',
  'R': 'Rental',
  'U': 'Utilities',
};

const costTypeDesc = (code: any): string => {
  if (code == null) return '';
  const key = String(code);
  return COST_TYPE_LABELS[key] ?? COST_TYPE_LABELS[key.toUpperCase()] ?? '';
};

// ── Chart helpers (module-level, no closure deps) ─────────────────────────────

const CHART_TOOLTIP = {
  callbacks: {
    label: (ctx: any) => {
      const v = ctx.parsed.x ?? ctx.parsed.y;
      return ` ${fmtCurrency(v)}`;
    },
  },
};

const onChartHover = (_e: any, els: any[], chart: any) => {
  chart.canvas.style.cursor = els.length ? 'pointer' : 'default';
};

// ── KPI Card ──────────────────────────────────────────────────────────────────

interface KpiCardProps {
  label: string;
  value: string;
  sub?: string;
  gradient: string;
  icon: React.ReactNode;
}

const KpiCard: React.FC<KpiCardProps> = ({ label, value, sub, gradient, icon }) => (
  <div style={{
    background: '#fff',
    borderRadius: '12px',
    padding: '1rem 1.25rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.875rem',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e5e7eb',
    position: 'relative',
    overflow: 'hidden',
    flex: '1 1 160px',
    minWidth: 0,
  }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: gradient }} />
    <div style={{
      width: '44px', height: '44px', borderRadius: '0.5rem',
      background: gradient,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0,
    }}>
      {icon}
    </div>
    <div style={{ minWidth: 0, flex: 1 }}>
      <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.03em', marginBottom: '2px' }}>{label}</div>
      <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#002356', lineHeight: 1.2 }}>
        {value}
        {sub && <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', marginLeft: '6px' }}>{sub}</span>}
      </div>
    </div>
  </div>
);

// ── Multi-Select Dropdown ─────────────────────────────────────────────────────

interface MultiSelectProps {
  label: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (values: string[]) => void;
  width?: number;
}

const MultiSelect: React.FC<MultiSelectProps> = ({ label, options, selected, onChange, width = 160 }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, minWidth: 200 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current && !btnRef.current.contains(target) &&
        dropdownRef.current && !dropdownRef.current.contains(target)
      ) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleOpen = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 4, left: rect.left, minWidth: Math.max(rect.width, 200) });
    }
    setOpen(o => !o);
  };

  const toggle = (val: string) => {
    onChange(selected.includes(val) ? selected.filter(v => v !== val) : [...selected, val]);
  };

  const displayLabel = selected.length === 0
    ? `All ${label}`
    : selected.length === 1
      ? (options.find(o => o.value === selected[0])?.label ?? selected[0])
      : `${selected.length} ${label}`;

  const isActive = selected.length > 0;

  return (
    <div style={{ position: 'relative', minWidth: `${width}px` }}>
      <button
        ref={btnRef}
        onClick={handleOpen}
        style={{
          width: '100%',
          padding: '6px 10px',
          fontSize: '0.78rem',
          border: `1px solid ${isActive ? '#4338ca' : '#d1d5db'}`,
          borderRadius: '6px',
          background: isActive ? '#eef2ff' : '#fff',
          color: isActive ? '#4338ca' : '#374151',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '6px',
          fontWeight: isActive ? 600 : 400,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{displayLabel}</span>
        <span style={{ flexShrink: 0, opacity: 0.6, fontSize: '0.65rem' }}>▾</span>
      </button>
      {open && createPortal(
        <div
          ref={dropdownRef}
          style={{
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            minWidth: pos.minWidth,
            zIndex: 9999,
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '300px',
          }}
        >
          <div style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: '10px', flexShrink: 0 }}>
            <button onClick={() => onChange(options.map(o => o.value))} style={{ fontSize: '0.7rem', color: '#4338ca', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontWeight: 600 }}>Select All</button>
            <button onClick={() => onChange([])} style={{ fontSize: '0.7rem', color: '#6b7280', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>Clear</button>
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {options.map(opt => (
              <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', cursor: 'pointer', fontSize: '0.8rem', color: '#1e293b' }}
                onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(opt.value)}
                  onChange={() => toggle(opt.value)}
                  style={{ accentColor: '#4338ca', width: '14px', height: '14px', flexShrink: 0 }}
                />
                {opt.label}
              </label>
            ))}
            {options.length === 0 && (
              <div style={{ padding: '10px 12px', fontSize: '0.78rem', color: '#94a3b8', fontStyle: 'italic' }}>No options</div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

// ── Recognized Pill Toggle ────────────────────────────────────────────────────

type RecognizedFilter = 'all' | 'recognized' | 'unrecognized';

const RecognizedToggle: React.FC<{ value: RecognizedFilter; onChange: (v: RecognizedFilter) => void }> = ({ value, onChange }) => {
  const opts: { v: RecognizedFilter; label: string }[] = [
    { v: 'all', label: 'All' },
    { v: 'recognized', label: 'Recognized' },
    { v: 'unrecognized', label: 'Unrecognized' },
  ];
  return (
    <div style={{ display: 'flex', border: '1px solid #d1d5db', borderRadius: '6px', overflow: 'hidden', fontSize: '0.78rem' }}>
      {opts.map(o => (
        <button key={o.v} onClick={() => onChange(o.v)} style={{
          padding: '6px 10px',
          background: value === o.v ? '#4338ca' : '#fff',
          color: value === o.v ? '#fff' : '#374151',
          border: 'none',
          cursor: 'pointer',
          fontWeight: value === o.v ? 600 : 400,
          whiteSpace: 'nowrap',
        }}>{o.label}</button>
      ))}
    </div>
  );
};

// ── Sortable Table Header ─────────────────────────────────────────────────────

interface ThProps {
  label: string;
  sortKey: string;
  current: string;
  dir: 'asc' | 'desc';
  onSort: (key: string) => void;
  align?: 'left' | 'right' | 'center';
}

const Th: React.FC<ThProps> = ({ label, sortKey, current, dir, onSort, align = 'left' }) => {
  const active = current === sortKey;
  return (
    <th
      onClick={() => onSort(sortKey)}
      style={{
        padding: '8px 10px',
        background: '#1a2b4a',
        color: '#fff',
        fontSize: '0.68rem',
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        textAlign: align,
        userSelect: 'none',
      }}
    >
      {label} {active ? (dir === 'asc' ? '▲' : '▼') : <span style={{ opacity: 0.3 }}>▼</span>}
    </th>
  );
};

// ── Active filter chip ────────────────────────────────────────────────────────

const FilterChip: React.FC<{ value: string; onClear: () => void }> = ({ value, onClear }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '20px',
    padding: '2px 8px 2px 10px', fontSize: '0.74rem', color: '#4338ca', fontWeight: 600,
  }}>
    {value}
    <button
      onClick={e => { e.stopPropagation(); onClear(); }}
      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', fontSize: '0.75rem', padding: '0 1px', lineHeight: 1 }}
    >✕</button>
  </span>
);

// ── Group By labels ───────────────────────────────────────────────────────────

const GROUP_BY_LABELS: Record<string, string> = {
  groups_affected: 'Groups Affected',
  market:          'Market',
  pm_name:         'PM',
  department_name: 'Department',
  category:        'Category',
  cost_type:       'Cost Type',
  project:         'Project',
};

// ── Main Component ────────────────────────────────────────────────────────────

type ChartFilterField = 'category' | 'pm_name' | 'department_name' | 'group';
interface ChartFilter { field: ChartFilterField; value: string; }

const FadeAndGainReport: React.FC = () => {
  const { tenant } = useAuth();

  // ── Chart container refs (for PDF canvas capture) ────────────────────────
  const catContainerRef  = useRef<HTMLDivElement>(null);
  const grpContainerRef  = useRef<HTMLDivElement>(null);
  const pmContainerRef   = useRef<HTMLDivElement>(null);
  const deptContainerRef = useRef<HTMLDivElement>(null);

  // ── Logo (for PDF export) ──────────────────────────────────────────────────
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>();
  useEffect(() => {
    if (!tenant?.settings?.branding?.logo_url) return;
    const token = localStorage.getItem('token');
    const xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/tenant/logo', true);
    xhr.responseType = 'blob';
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.onload = () => {
      if (xhr.status !== 200) return;
      const reader = new FileReader();
      reader.onloadend = () => setLogoDataUrl(reader.result as string);
      reader.readAsDataURL(xhr.response);
    };
    xhr.send();
  }, [tenant]);

  // ── Filters ────────────────────────────────────────────────────────────────
  const [teamIds, setTeamIds]           = useState<string[]>([]);
  const [pmIds, setPmIds]               = useState<string[]>([]);
  const [deptCodes, setDeptCodes]       = useState<string[]>([]);
  const [markets, setMarkets]           = useState<string[]>([]);
  const [costTypes, setCostTypes]       = useState<string[]>([]);
  const [categories, setCategories]     = useState<string[]>([]);
  const [groups, setGroups]             = useState<string[]>([]);
  const [recognized, setRecognized]     = useState<RecognizedFilter>('all');
  const [statuses, setStatuses]         = useState<string[]>([]);
  const [startDate, setStartDate]       = useState('');
  const [endDate, setEndDate]           = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [chartFilter, setChartFilter]   = useState<ChartFilter | null>(null);
  const [groupBy, setGroupBy]           = useState<'none'|'groups_affected'|'market'|'pm_name'|'department_name'|'category'|'cost_type'|'project'>('none');

  // ── Table sort ─────────────────────────────────────────────────────────────
  const [sortKey, setSortKey] = useState<string>('amount');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  // ── Queries ────────────────────────────────────────────────────────────────
  const filters: FadeGainFilters = useMemo(() => ({
    teamIds:         teamIds.map(Number),
    pmIds:           pmIds.map(Number),
    departmentCodes: deptCodes,
    markets,
    costTypes,
    categories,
    groupsAffected:  groups,
    recognized,
    statuses,
    startDate:       startDate || undefined,
    endDate:         endDate   || undefined,
  }), [teamIds, pmIds, deptCodes, markets, costTypes, categories, groups, recognized, statuses, startDate, endDate]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['fade-gain-report', filters],
    queryFn: () => fadeGainReportApi.getData(filters),
    staleTime: 60_000,
    retry: 1,
  });

  const { data: opts } = useQuery({
    queryKey: ['fade-gain-filter-options'],
    queryFn: () => fadeGainReportApi.getFilterOptions(),
    staleTime: 300_000,
    retry: 1,
  });

  // ── Sorted + chart-filtered detail rows ───────────────────────────────────
  const sortedDetail = useMemo(() => {
    if (!data?.detail) return [];
    const rows = [...data.detail];
    rows.sort((a: FadeGainEntry, b: FadeGainEntry) => {
      let va: any, vb: any;
      switch (sortKey) {
        case 'amount':          va = Number(a.amount);        vb = Number(b.amount); break;
        case 'project_number':  va = a.project_number;        vb = b.project_number; break;
        case 'pm_name':         va = a.pm_name ?? '';         vb = b.pm_name ?? ''; break;
        case 'department_name': va = a.department_name ?? ''; vb = b.department_name ?? ''; break;
        case 'market':          va = a.market ?? '';          vb = b.market ?? ''; break;
        case 'category':        va = a.category ?? '';        vb = b.category ?? ''; break;
        case 'created_at':      va = a.created_at;            vb = b.created_at; break;
        case 'snapshot_date':   va = a.snapshot_date ?? '';   vb = b.snapshot_date ?? ''; break;
        default: va = 0; vb = 0;
      }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return rows;
  }, [data?.detail, sortKey, sortDir]);

  const displayRows = useMemo(() => {
    if (!chartFilter) return sortedDetail;
    return sortedDetail.filter(row => {
      switch (chartFilter.field) {
        case 'category':        return (row.category ?? 'Uncategorized') === chartFilter.value;
        case 'pm_name':         return (row.pm_name ?? 'Unknown PM') === chartFilter.value;
        case 'department_name': return (row.department_name ?? 'Unknown') === chartFilter.value;
        case 'group':           return (row.groups_affected ?? []).includes(chartFilter.value);
        default:                return true;
      }
    });
  }, [sortedDetail, chartFilter]);

  // ── Grouped sections for the detail table ─────────────────────────────────
  interface GroupSection { label: string; rows: FadeGainEntry[]; gain: number; fade: number; net: number; }
  const groupedData = useMemo((): GroupSection[] | null => {
    if (groupBy === 'none') return null;
    const map = new Map<string, GroupSection>();
    const add = (key: string, row: FadeGainEntry) => {
      if (!map.has(key)) map.set(key, { label: key, rows: [], gain: 0, fade: 0, net: 0 });
      const g = map.get(key)!;
      g.rows.push(row);
      const a = Number(row.amount) || 0;
      if (a >= 0) g.gain += a; else g.fade += a;
      g.net += a;
    };
    for (const row of displayRows) {
      switch (groupBy) {
        case 'groups_affected': {
          const tags = row.groups_affected ?? [];
          tags.length > 0 ? tags.forEach(t => add(t, row)) : add('Untagged', row);
          break;
        }
        case 'market':          add(row.market ?? 'No Market', row); break;
        case 'pm_name':         add(row.pm_name ?? 'No PM', row); break;
        case 'department_name': add(row.department_name ?? 'No Department', row); break;
        case 'category':        add(row.category ?? 'Uncategorized', row); break;
        case 'cost_type':       add(costTypeDesc(row.cost_type) || String(row.cost_type ?? 'Unknown'), row); break;
        case 'project':         add(`${row.project_number} — ${row.project_name}`, row); break;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [displayRows, groupBy]);

  // ── Chart data (with dimming when a filter is active) ─────────────────────
  const categoryChartData = useMemo(() => {
    const rows = data?.by_category ?? [];
    const isF = chartFilter?.field === 'category';
    const sel = chartFilter?.value;
    return {
      labels: rows.map(r => r.category),
      datasets: [
        {
          label: 'Gain',
          data: rows.map(r => r.gain),
          backgroundColor: rows.map(r => isF ? (r.category === sel ? GAIN_COLOR : GAIN_DIM) : GAIN_COLOR),
          borderColor: GAIN_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
        {
          label: 'Fade',
          data: rows.map(r => r.fade),
          backgroundColor: rows.map(r => isF ? (r.category === sel ? FADE_COLOR : FADE_DIM) : FADE_COLOR),
          borderColor: FADE_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
      ],
    };
  }, [data?.by_category, chartFilter]);

  const groupsChartData = useMemo(() => {
    const rows = (data?.by_groups_affected ?? []).slice(0, 10);
    const isF = chartFilter?.field === 'group';
    const sel = chartFilter?.value;
    return {
      labels: rows.map(r => r.group),
      datasets: [
        {
          label: 'Gain',
          data: rows.map(r => r.gain),
          backgroundColor: rows.map(r => isF ? (r.group === sel ? GAIN_COLOR : GAIN_DIM) : GAIN_COLOR),
          borderColor: GAIN_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
        {
          label: 'Fade',
          data: rows.map(r => r.fade),
          backgroundColor: rows.map(r => isF ? (r.group === sel ? FADE_COLOR : FADE_DIM) : FADE_COLOR),
          borderColor: FADE_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
      ],
    };
  }, [data?.by_groups_affected, chartFilter]);

  const pmChartData = useMemo(() => {
    const rows = (data?.by_pm ?? []).slice(0, 10);
    const isF = chartFilter?.field === 'pm_name';
    const sel = chartFilter?.value;
    return {
      labels: rows.map(r => r.pm_name),
      datasets: [
        {
          label: 'Gain',
          data: rows.map(r => r.gain),
          backgroundColor: rows.map(r => isF ? (r.pm_name === sel ? GAIN_COLOR : GAIN_DIM) : GAIN_COLOR),
          borderColor: GAIN_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
        {
          label: 'Fade',
          data: rows.map(r => r.fade),
          backgroundColor: rows.map(r => isF ? (r.pm_name === sel ? FADE_COLOR : FADE_DIM) : FADE_COLOR),
          borderColor: FADE_BORDER, borderWidth: 1, stack: 'stack', borderRadius: 4,
        },
      ],
    };
  }, [data?.by_pm, chartFilter]);

  const deptChartData = useMemo(() => {
    const rows = data?.by_department ?? [];
    const isF = chartFilter?.field === 'department_name';
    const sel = chartFilter?.value;
    return {
      labels: rows.map(r => r.department_name),
      datasets: [{
        label: 'Net',
        data: rows.map(r => r.net),
        backgroundColor: rows.map(r => {
          const full = r.net >= 0 ? GAIN_COLOR : FADE_COLOR;
          const dim  = r.net >= 0 ? GAIN_DIM   : FADE_DIM;
          return isF ? (r.department_name === sel ? full : dim) : full;
        }),
        borderColor: rows.map(r => r.net >= 0 ? GAIN_BORDER : FADE_BORDER),
        borderWidth: 1, borderRadius: 4,
      }],
    };
  }, [data?.by_department, chartFilter]);

  // ── Chart options (with click-to-filter) ──────────────────────────────────
  const categoryOpts = useMemo(() => ({
    indexAxis: 'x' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: true, position: 'bottom' as const, labels: { font: { size: 10 }, boxWidth: 10, padding: 8 } },
      tooltip: CHART_TOOLTIP,
    },
    onClick: (_e: any, els: any[]) => {
      if (!els.length) { setChartFilter(null); return; }
      const val = data?.by_category[els[0].index]?.category ?? '';
      setChartFilter(f => f?.field === 'category' && f.value === val ? null : { field: 'category', value: val });
    },
    onHover: onChartHover,
    scales: {
      x: { stacked: true, ticks: { font: { size: 10 }, maxRotation: 35 }, grid: { display: false } },
      y: { stacked: true, ticks: { callback: (v: any) => fmtK(Number(v)), font: { size: 10 } }, grid: { color: 'rgba(0,0,0,0.05)' } },
    },
  }), [data?.by_category]);

  const groupsOpts = useMemo(() => ({
    indexAxis: 'y' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: true, position: 'bottom' as const, labels: { font: { size: 10 }, boxWidth: 10, padding: 8 } },
      tooltip: CHART_TOOLTIP,
    },
    onClick: (_e: any, els: any[]) => {
      if (!els.length) { setChartFilter(null); return; }
      const val = (data?.by_groups_affected ?? []).slice(0, 10)[els[0].index]?.group ?? '';
      setChartFilter(f => f?.field === 'group' && f.value === val ? null : { field: 'group', value: val });
    },
    onHover: onChartHover,
    scales: {
      x: { stacked: true, ticks: { callback: (v: any) => fmtK(Number(v)), font: { size: 10 } }, grid: { color: 'rgba(0,0,0,0.05)' } },
      y: { stacked: true, ticks: { font: { size: 10 } }, grid: { display: false } },
    },
  }), [data?.by_groups_affected]);

  const pmOpts = useMemo(() => ({
    indexAxis: 'y' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: true, position: 'bottom' as const, labels: { font: { size: 10 }, boxWidth: 10, padding: 8 } },
      tooltip: CHART_TOOLTIP,
    },
    onClick: (_e: any, els: any[]) => {
      if (!els.length) { setChartFilter(null); return; }
      const val = (data?.by_pm ?? []).slice(0, 10)[els[0].index]?.pm_name ?? '';
      setChartFilter(f => f?.field === 'pm_name' && f.value === val ? null : { field: 'pm_name', value: val });
    },
    onHover: onChartHover,
    scales: {
      x: { stacked: true, ticks: { callback: (v: any) => fmtK(Number(v)), font: { size: 10 } }, grid: { color: 'rgba(0,0,0,0.05)' } },
      y: { stacked: true, ticks: { font: { size: 10 } }, grid: { display: false } },
    },
  }), [data?.by_pm]);

  const deptOpts = useMemo(() => ({
    indexAxis: 'y' as const,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: CHART_TOOLTIP,
    },
    onClick: (_e: any, els: any[]) => {
      if (!els.length) { setChartFilter(null); return; }
      const val = data?.by_department[els[0].index]?.department_name ?? '';
      setChartFilter(f => f?.field === 'department_name' && f.value === val ? null : { field: 'department_name', value: val });
    },
    onHover: onChartHover,
    scales: {
      x: { ticks: { callback: (v: any) => fmtK(Number(v)), font: { size: 10 } }, grid: { color: 'rgba(0,0,0,0.05)' } },
      y: { ticks: { font: { size: 10 } }, grid: { display: false } },
    },
  }), [data?.by_department]);

  // ── Computed KPIs ──────────────────────────────────────────────────────────
  const s = data?.summary;
  const recognizedPct = s && (Math.abs(s.total_gain) + Math.abs(s.total_fade)) > 0
    ? Math.round(Math.abs(s.recognized_amount) / (Math.abs(s.total_gain) + Math.abs(s.total_fade)) * 100)
    : 0;

  // ── Filter option lists ────────────────────────────────────────────────────
  const teamOpts    = (opts?.teams ?? []).map(t => ({ value: String(t.id), label: t.name }));
  const pmOpts2     = (opts?.pms ?? []).map(p => ({ value: String(p.id), label: p.name }));
  const deptOpts2   = (opts?.departments ?? []).map(d => ({ value: d.department_number, label: d.name }));
  const marketOpts  = (opts?.markets ?? []).map(m => ({ value: m, label: m }));
  const ctOpts      = (opts?.cost_types ?? []).map(c => ({ value: c, label: c }));
  const catOpts     = (opts?.categories ?? []).map(c => ({ value: c, label: c }));
  const groupOpts   = (opts?.groups_affected ?? []).map(g => ({ value: g, label: g }));
  const statusOpts  = (opts?.statuses ?? ['Open', 'Soft-Closed', 'Hard-Closed']).map(sv => ({ value: sv, label: sv }));

  const activeFilterCount = [teamIds, pmIds, deptCodes, markets, costTypes, categories, groups, statuses]
    .filter(f => f.length > 0).length + (recognized !== 'all' ? 1 : 0) + (startDate ? 1 : 0) + (endDate ? 1 : 0);

  // ── PDF Export ─────────────────────────────────────────────────────────────
  const handleExportPdf = () => {
    if (!data) return;
    type RGB3 = [number, number, number];
    const INDIGO: RGB3 = [67, 56, 202];
    const NAVY:   RGB3 = [26, 43, 74];
    const SLATE:  RGB3 = [30, 41, 59];
    const LGRAY:  RGB3 = [100, 116, 139];
    const GREEN:  RGB3 = [5, 150, 105];
    const RED:    RGB3 = [220, 38, 38];

    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const ML = 36, MR = 36;
    const cW = W - ML - MR;

    const fmtAmt = (v: number) =>
      v === 0 ? '$0' : v > 0
        ? `+$${Math.round(v).toLocaleString()}`
        : `-$${Math.abs(Math.round(v)).toLocaleString()}`;

    const drawDecorations = () => {
      doc.setFillColor(...INDIGO);
      doc.rect(0, 0, W, 4, 'F');
      if (logoDataUrl) {
        try { doc.addImage(logoDataUrl, 'PNG', W - 170, 10, 130, 36); } catch {}
      }
      const pageCount = (doc as any).internal.getNumberOfPages();
      const pageNum   = (doc as any).internal.getCurrentPageInfo().pageNumber;
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...LGRAY);
      doc.text(
        `Gain & Fade Report  —  Generated ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
        ML, H - 18
      );
      doc.text(`Page ${pageNum} of ${pageCount}`, W - MR, H - 18, { align: 'right' });
    };

    // ── Page 1: header ──────────────────────────────────────────────────────
    drawDecorations();

    let y = 42;
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text('Gain & Fade Report', ML, y);

    // Active filter summary
    const filterParts: string[] = [];
    if (statuses.length)      filterParts.push(`Status: ${statuses.join(', ')}`);
    if (pmIds.length)         filterParts.push(`${pmIds.length} PM${pmIds.length > 1 ? 's' : ''} selected`);
    if (deptCodes.length)     filterParts.push(`${deptCodes.length} dept${deptCodes.length > 1 ? 's' : ''} selected`);
    if (markets.length)       filterParts.push(`Markets: ${markets.join(', ')}`);
    if (costTypes.length)     filterParts.push(`Cost types: ${costTypes.join(', ')}`);
    if (categories.length)    filterParts.push(`Categories: ${categories.join(', ')}`);
    if (groups.length)        filterParts.push(`Groups: ${groups.join(', ')}`);
    if (recognized !== 'all') filterParts.push(recognized === 'recognized' ? 'Recognized only' : 'Unrecognized only');
    if (startDate || endDate) filterParts.push(`Date: ${startDate || '…'} → ${endDate || '…'}`);
    if (chartFilter)          filterParts.push(`Chart filter: ${chartFilter.value}`);

    y += 14;
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...LGRAY);
    const filterStr = filterParts.length
      ? 'Filters: ' + filterParts.join('  ·  ')
      : `All projects  ·  ${data.summary.entry_count} entries  ·  ${data.summary.project_count} projects`;
    const filterLines = doc.splitTextToSize(filterStr, cW - 160);
    filterLines.forEach((line: string) => { doc.text(line, ML, y); y += 11; });

    // ── KPI strip ───────────────────────────────────────────────────────────
    y += 4;
    const sum = data.summary;
    const kpis: Array<{ label: string; value: string; color: RGB3 }> = [
      { label: 'Total Gain',   value: fmtCurrency(sum.total_gain),                                    color: GREEN },
      { label: 'Total Fade',   value: fmtCurrency(sum.total_fade),                                    color: RED },
      { label: 'Net',          value: sum.net > 0 ? `+${fmtCurrency(sum.net)}` : fmtCurrency(sum.net), color: sum.net >= 0 ? GREEN : RED },
      { label: 'Projects',     value: String(sum.project_count),                                      color: SLATE },
      { label: 'Entries',      value: String(sum.entry_count),                                        color: SLATE },
      { label: 'Recognized',   value: fmtCurrency(sum.recognized_amount),                             color: [8, 145, 178] as RGB3 },
      { label: 'Unrecognized', value: fmtCurrency(sum.unrecognized_amount),                           color: [217, 119, 6] as RGB3 },
    ];
    const stripH = 30;
    const kpiW   = cW / kpis.length;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(ML, y, cW, stripH, 3, 3, 'FD');
    kpis.forEach((kpi, i) => {
      const cx = ML + kpiW * i + kpiW / 2;
      doc.setFontSize(5.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...LGRAY);
      doc.text(kpi.label.toUpperCase(), cx, y + 10, { align: 'center' });
      doc.setFontSize(8.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...kpi.color);
      doc.text(kpi.value, cx, y + 23, { align: 'center' });
    });
    y += stripH + 10;

    // ── Charts 2×2 ──────────────────────────────────────────────────────────
    const getCanvasImg = (el: HTMLDivElement | null): string | null => {
      if (!el) return null;
      const canvas = el.querySelector('canvas');
      if (!canvas) return null;
      try { return canvas.toDataURL('image/png'); } catch { return null; }
    };
    const chartDefs = [
      { containerRef: catContainerRef,  title: 'By Category',                    hasData: data.by_category.length > 0 },
      { containerRef: grpContainerRef,  title: 'Gain / Fade by Groups Affected', hasData: data.by_groups_affected.length > 0 },
      { containerRef: pmContainerRef,   title: 'Gain / Fade by PM',              hasData: data.by_pm.length > 0 },
      { containerRef: deptContainerRef, title: 'Net by Department',              hasData: data.by_department.length > 0 },
    ];
    const hasCharts = chartDefs.some(c => c.hasData);
    if (hasCharts) {
      const cardW = (cW - 10) / 2;
      const cardH = 158;
      chartDefs.forEach(({ containerRef, title, hasData }, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = ML + col * (cardW + 10);
        const cy = y + row * (cardH + 8);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(229, 231, 235);
        doc.roundedRect(cx, cy, cardW, cardH, 3, 3, 'FD');
        doc.setFillColor(248, 250, 252);
        doc.rect(cx, cy, cardW, 17, 'F');
        doc.setFontSize(7.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY);
        doc.text(title, cx + 8, cy + 12);
        const img = hasData ? getCanvasImg(containerRef.current) : null;
        if (img) {
          doc.addImage(img, 'PNG', cx + 4, cy + 19, cardW - 8, cardH - 22);
        } else {
          doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(...LGRAY);
          doc.text(hasData ? 'Chart unavailable' : 'No data', cx + cardW / 2, cy + cardH / 2 + 10, { align: 'center' });
        }
      });
      y += 2 * (cardH + 8) + 10;
    }

    // ── Cost type table ──────────────────────────────────────────────────────
    if (data.by_cost_type.length > 0) {
      doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY);
      doc.text('Breakdown by Cost Type', ML, y + 9);
      y += 15;
      autoTable(doc, {
        startY: y,
        head: [['Code', 'Description', 'Entries', 'Gain', 'Fade', 'Net']],
        body: data.by_cost_type.map(r => [
          String(r.cost_type),
          costTypeDesc(r.cost_type) || '-',
          String(r.count),
          fmtCurrency(r.gain),
          fmtCurrency(r.fade),
          fmtCurrency(r.net),
        ]),
        foot: [['Total', '', String(sum.entry_count), fmtCurrency(sum.total_gain), fmtCurrency(sum.total_fade), fmtCurrency(sum.net)]],
        showFoot: 'lastPage',
        margin: { left: ML, right: MR },
        styles: { fontSize: 7.5, cellPadding: 4, textColor: SLATE, lineColor: [226, 232, 240] as RGB3, lineWidth: 0.5 },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255] as RGB3, fontStyle: 'bold', fontSize: 7 },
        footStyles: { fillColor: [241, 245, 249] as RGB3, textColor: SLATE, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] as RGB3 },
        columnStyles: {
          0: { halign: 'left', cellWidth: 40 },
          1: { halign: 'left' },
          2: { halign: 'right', cellWidth: 50 },
          3: { halign: 'right', cellWidth: 90 },
          4: { halign: 'right', cellWidth: 90 },
          5: { halign: 'right', cellWidth: 90 },
        },
        didParseCell: (d: any) => {
          if (d.section !== 'body') return;
          if (d.column.index === 3) d.cell.styles.textColor = GREEN;
          if (d.column.index === 4) d.cell.styles.textColor = RED;
          if (d.column.index === 5) {
            const v = parseFloat(String(d.cell.raw).replace(/[$,]/g, ''));
            if (!isNaN(v)) d.cell.styles.textColor = v >= 0 ? GREEN : RED;
          }
        },
        didDrawPage: drawDecorations,
      });
      y = (doc as any).lastAutoTable.finalY + 14;
    }

    // ── Detail table ─────────────────────────────────────────────────────────
    if (y > H - 80) { doc.addPage(); drawDecorations(); y = 50; }
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY);
    doc.text(
      `Detail — ${displayRows.length}${chartFilter ? ` of ${sortedDetail.length}` : ''} entries` +
      (groupBy !== 'none' ? `  |  Grouped by ${GROUP_BY_LABELS[groupBy]}` : '') +
      (chartFilter ? `  |  Chart filter: ${chartFilter.value}` : ''),
      ML, y + 9
    );
    y += 15;

    const toRow = (row: FadeGainEntry) => [
      fmtAmt(Number(row.amount)),
      `${row.project_number} — ${row.project_name}`,
      row.pm_name ?? '-',
      row.department_name ?? '-',
      row.market ?? '-',
      row.category ?? '-',
      costTypeDesc(row.cost_type) || String(row.cost_type ?? '-'),
      (row.groups_affected ?? []).join(', ') || '-',
      row.recognized_in_financials ? 'Yes' : 'No',
      fmtDate(row.snapshot_date ?? row.created_at),
      [row.body, row.reasoning].filter(Boolean).join(' — ') || '-',
    ];

    const pdfBody: any[] = [];
    const groupHeaderIdxs = new Set<number>();
    if (groupedData) {
      for (let gi = 0; gi < groupedData.length; gi++) {
        const grp = groupedData[gi];
        // gap row between groups
        if (gi > 0) {
          groupHeaderIdxs.add(pdfBody.length);
          pdfBody.push([{ content: '', colSpan: 11, styles: { fillColor: [241, 245, 249] as [number,number,number], cellPadding: 5 } }]);
        }
        // navy group header
        groupHeaderIdxs.add(pdfBody.length);
        pdfBody.push([{
          content: `${grp.label}   |   ${grp.rows.length} ${grp.rows.length === 1 ? 'entry' : 'entries'}   |   Gain ${fmtCurrency(grp.gain)}   Fade ${fmtCurrency(grp.fade)}   Net ${fmtAmt(grp.net)}`,
          colSpan: 11,
          styles: {
            fillColor: NAVY,
            fontStyle: 'bold' as const,
            textColor: [255, 255, 255] as [number,number,number],
            fontSize: 8,
            cellPadding: { top: 6, bottom: 6, left: 10, right: 10 },
          },
        }]);
        grp.rows.forEach(row => pdfBody.push(toRow(row)));
      }
    } else {
      displayRows.forEach(row => pdfBody.push(toRow(row)));
    }

    autoTable(doc, {
      startY: y,
      head: [['Amount', 'Project', 'PM', 'Dept', 'Market', 'Category', 'Cost Type', 'Groups Affected', 'Recog.', 'Date', 'Description']],
      body: pdfBody,
      margin: { left: ML, right: MR },
      styles: { fontSize: 7, cellPadding: 3.5, textColor: SLATE, lineColor: [226, 232, 240] as RGB3, lineWidth: 0.5, overflow: 'ellipsize' },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255] as RGB3, fontStyle: 'bold', fontSize: 6.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] as RGB3 },
      columnStyles: {
        0:  { halign: 'right',  cellWidth: 62 },
        1:  { cellWidth: 72 },
        2:  { cellWidth: 60 },
        3:  { cellWidth: 55 },
        4:  { cellWidth: 48 },
        5:  { cellWidth: 55 },
        6:  { cellWidth: 60 },
        7:  { cellWidth: 68 },
        8:  { halign: 'center', cellWidth: 36 },
        9:  { cellWidth: 52 },
        10: { cellWidth: 'auto' as any },
      },
      didParseCell: (d: any) => {
        if (d.section !== 'body') return;
        if (groupHeaderIdxs.has(d.row.index)) return; // group header rows already styled
        const val = String(d.cell.raw ?? '');
        if (d.column.index === 0) {
          if (val.startsWith('+')) d.cell.styles.textColor = GREEN;
          else if (val.startsWith('-')) d.cell.styles.textColor = RED;
        }
        if (d.column.index === 8 && val === 'Yes') d.cell.styles.textColor = GREEN;
      },
      didDrawPage: drawDecorations,
    });

    doc.save(`GainFade_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="marketing-page">
      {/* Header */}
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to="/reports" style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              &larr; Back to Reports
            </Link>
            <h1>Gain &amp; Fade Report</h1>
            <div className="sales-subtitle">Identify margin growth and erosion across projects, PMs, departments, and affected groups</div>
          </div>
        </div>
        {data && (
          <button
            onClick={handleExportPdf}
            style={{
              padding: '8px 18px', background: '#1a2b4a', color: '#fff',
              border: 'none', borderRadius: '8px', cursor: 'pointer',
              fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px',
              flexShrink: 0,
            }}
          >
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24"><path d="M12 3v13M7 11l5 5 5-5M4 20h16" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Export PDF
          </button>
        )}
      </div>

      {/* Filters */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px', marginBottom: '1.25rem', overflow: 'hidden' }}>
        <div
          onClick={() => setFiltersExpanded(x => !x)}
          style={{ padding: '10px 16px', background: '#f8fafc', borderBottom: filtersExpanded ? '1px solid #e5e7eb' : 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', userSelect: 'none' }}
        >
          <span style={{ fontWeight: 600, fontSize: '0.82rem', color: '#1a2b4a' }}>
            Filters {activeFilterCount > 0 && <span style={{ background: '#4338ca', color: '#fff', borderRadius: '10px', padding: '1px 7px', fontSize: '0.68rem', marginLeft: '6px' }}>{activeFilterCount}</span>}
          </span>
          <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{filtersExpanded ? '▲ Collapse' : '▼ Expand'}</span>
        </div>

        {filtersExpanded && (
          <div style={{ padding: '12px 16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px', alignItems: 'flex-end' }}>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Team</div>
                <MultiSelect label="Teams" options={teamOpts} selected={teamIds} onChange={setTeamIds} width={140} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>PM</div>
                <MultiSelect label="PMs" options={pmOpts2} selected={pmIds} onChange={setPmIds} width={160} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Department</div>
                <MultiSelect label="Departments" options={deptOpts2} selected={deptCodes} onChange={setDeptCodes} width={160} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Market</div>
                <MultiSelect label="Markets" options={marketOpts} selected={markets} onChange={setMarkets} width={140} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Status</div>
                <MultiSelect label="Statuses" options={statusOpts} selected={statuses} onChange={setStatuses} width={140} />
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'flex-end' }}>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Cost Type</div>
                <MultiSelect label="Cost Types" options={ctOpts} selected={costTypes} onChange={setCostTypes} width={140} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Category</div>
                <MultiSelect label="Categories" options={catOpts} selected={categories} onChange={setCategories} width={150} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Groups Affected</div>
                <MultiSelect label="Groups" options={groupOpts} selected={groups} onChange={setGroups} width={160} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Recognition</div>
                <RecognizedToggle value={recognized} onChange={setRecognized} />
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Date Range</div>
                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                  <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                    style={{ padding: '5px 8px', fontSize: '0.78rem', border: '1px solid #d1d5db', borderRadius: '6px', color: '#374151' }} />
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>–</span>
                  <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                    style={{ padding: '5px 8px', fontSize: '0.78rem', border: '1px solid #d1d5db', borderRadius: '6px', color: '#374151' }} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: '3px' }}>Group By</div>
                <select
                  value={groupBy}
                  onChange={e => setGroupBy(e.target.value as typeof groupBy)}
                  style={{
                    padding: '6px 10px', fontSize: '0.78rem', border: `1px solid ${groupBy !== 'none' ? '#4338ca' : '#d1d5db'}`,
                    borderRadius: '6px', color: groupBy !== 'none' ? '#4338ca' : '#374151',
                    background: groupBy !== 'none' ? '#eef2ff' : '#fff', cursor: 'pointer', fontWeight: groupBy !== 'none' ? 600 : 400,
                  }}
                >
                  <option value="none">None (flat list)</option>
                  <option value="groups_affected">Groups Affected</option>
                  <option value="market">Market</option>
                  <option value="pm_name">PM</option>
                  <option value="department_name">Department</option>
                  <option value="category">Category</option>
                  <option value="cost_type">Cost Type</option>
                  <option value="project">Project</option>
                </select>
              </div>
              {activeFilterCount > 0 && (
                <button
                  onClick={() => { setTeamIds([]); setPmIds([]); setDeptCodes([]); setMarkets([]); setCostTypes([]); setCategories([]); setGroups([]); setRecognized('all'); setStatuses([]); setStartDate(''); setEndDate(''); }}
                  style={{ padding: '6px 12px', fontSize: '0.75rem', background: 'none', border: '1px solid #e5e7eb', borderRadius: '6px', color: '#6b7280', cursor: 'pointer', alignSelf: 'flex-end' }}
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8', fontSize: '0.9rem' }}>Loading...</div>
      ) : isError ? (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '1.5rem 2rem', color: '#dc2626' }}>
          <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>Failed to load report data</div>
          <div style={{ fontSize: '0.82rem', color: '#b91c1c', fontFamily: 'monospace' }}>
            {(error as any)?.response?.data?.detail || (error as any)?.message || 'Unknown error'}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.5rem' }}>Check the backend server logs for details.</div>
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
            <KpiCard label="Total Gain" value={fmtCurrency(s?.total_gain ?? 0)}
              gradient="linear-gradient(135deg, #059669 0%, #10b981 100%)"
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M17 7h4v4" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>} />
            <KpiCard label="Total Fade" value={fmtCurrency(s?.total_fade ?? 0)}
              gradient="linear-gradient(135deg, #dc2626 0%, #ef4444 100%)"
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path d="M3 7l6 6 4-4 8 8" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M17 17h4v-4" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>} />
            <KpiCard label="Net Gain / Fade" value={fmtCurrency(s?.net ?? 0)}
              gradient={(s?.net ?? 0) >= 0 ? 'linear-gradient(135deg, #059669 0%, #10b981 100%)' : 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)'}
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path d="M12 2v20M2 12h20" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"/></svg>} />
            <KpiCard label="Projects Affected" value={String(s?.project_count ?? 0)} sub={`${s?.entry_count ?? 0} entries`}
              gradient="linear-gradient(135deg, #4338ca 0%, #6366f1 100%)"
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" stroke="#fff" strokeWidth="2"/><rect x="14" y="3" width="7" height="7" rx="1" stroke="#fff" strokeWidth="2"/><rect x="3" y="14" width="7" height="7" rx="1" stroke="#fff" strokeWidth="2"/><rect x="14" y="14" width="7" height="7" rx="1" stroke="#fff" strokeWidth="2"/></svg>} />
            <KpiCard label="Recognized" value={fmtCurrency(s?.recognized_amount ?? 0)} sub={`${recognizedPct}%`}
              gradient="linear-gradient(135deg, #0891b2 0%, #06b6d4 100%)"
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>} />
            <KpiCard label="Unrecognized" value={fmtCurrency(s?.unrecognized_amount ?? 0)}
              gradient="linear-gradient(135deg, #d97706 0%, #f59e0b 100%)"
              icon={<svg width="20" height="20" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke="#fff" strokeWidth="2"/><path d="M12 7v5.5M12 17v.5" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"/></svg>} />
          </div>

          {/* Charts 2×2 */}
          {(data?.detail.length ?? 0) > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>

              {/* By Category */}
              <div style={{ background: '#fff', border: `1px solid ${chartFilter?.field === 'category' ? '#c7d2fe' : '#e5e7eb'}`, borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ padding: '9px 14px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#1a2b4a' }}>By Category</span>
                  {chartFilter?.field === 'category' && <FilterChip value={chartFilter.value} onClear={() => setChartFilter(null)} />}
                </div>
                <div ref={catContainerRef} style={{ height: '200px', padding: '10px 12px 8px' }}>
                  <Bar data={categoryChartData} options={categoryOpts} />
                </div>
              </div>

              {/* By Groups Affected */}
              <div style={{ background: '#fff', border: `1px solid ${chartFilter?.field === 'group' ? '#c7d2fe' : '#e5e7eb'}`, borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ padding: '9px 14px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#1a2b4a' }}>Gain / Fade by Groups Affected</span>
                  {chartFilter?.field === 'group' && <FilterChip value={chartFilter.value} onClear={() => setChartFilter(null)} />}
                </div>
                <div ref={grpContainerRef} style={{ height: '200px', padding: '10px 12px 8px' }}>
                  {(data?.by_groups_affected.length ?? 0) > 0 ? (
                    <Bar data={groupsChartData} options={groupsOpts} />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'center', padding: '0 1.5rem' }}>
                      Tag entries with Groups Affected in Monthly Projections to populate this chart
                    </div>
                  )}
                </div>
              </div>

              {/* By PM */}
              <div style={{ background: '#fff', border: `1px solid ${chartFilter?.field === 'pm_name' ? '#c7d2fe' : '#e5e7eb'}`, borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ padding: '9px 14px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#1a2b4a' }}>Gain / Fade by PM</span>
                  {chartFilter?.field === 'pm_name' && <FilterChip value={chartFilter.value} onClear={() => setChartFilter(null)} />}
                </div>
                <div ref={pmContainerRef} style={{ height: '200px', padding: '10px 12px 8px' }}>
                  <Bar data={pmChartData} options={pmOpts} />
                </div>
              </div>

              {/* By Department */}
              <div style={{ background: '#fff', border: `1px solid ${chartFilter?.field === 'department_name' ? '#c7d2fe' : '#e5e7eb'}`, borderRadius: '10px', overflow: 'hidden' }}>
                <div style={{ padding: '9px 14px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#1a2b4a' }}>Net by Department</span>
                  {chartFilter?.field === 'department_name' && <FilterChip value={chartFilter.value} onClear={() => setChartFilter(null)} />}
                </div>
                <div ref={deptContainerRef} style={{ height: '200px', padding: '10px 12px 8px' }}>
                  {(data?.by_department.length ?? 0) > 0 ? (
                    <Bar data={deptChartData} options={deptOpts} />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', fontSize: '0.8rem' }}>
                      No department data
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Cost Type Breakdown */}
          {(data?.by_cost_type.length ?? 0) > 0 && (
            <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px', marginBottom: '1.25rem', overflow: 'hidden' }}>
              <div style={{ padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', fontSize: '0.82rem', fontWeight: 600, color: '#1a2b4a' }}>
                Breakdown by Cost Type
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      {[
                        { h: 'Code',        align: 'left'  },
                        { h: 'Description', align: 'left'  },
                        { h: 'Entries',     align: 'right' },
                        { h: 'Gain',        align: 'right' },
                        { h: 'Fade',        align: 'right' },
                        { h: 'Net',         align: 'right' },
                      ].map(({ h, align }) => (
                        <th key={h} style={{ padding: '7px 12px', background: '#1a2b4a', color: '#fff', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: align as any, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data?.by_cost_type.map((row, i) => {
                      const desc = costTypeDesc(row.cost_type);
                      return (
                        <tr key={row.cost_type} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 700, color: '#1a2b4a', fontFamily: 'monospace', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>{row.cost_type}</td>
                          <td style={{ padding: '7px 12px', color: '#374151' }}>
                            {desc ? desc : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>—</span>}
                          </td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', color: '#64748b' }}>{row.count}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', color: '#059669', fontWeight: 600 }}>{fmtCurrency(row.gain)}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{fmtCurrency(row.fade)}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 700, color: netColor(row.net) }}>{fmtCurrency(row.net)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f1f5f9', borderTop: '2px solid #e2e8f0' }}>
                      <td style={{ padding: '7px 12px', fontWeight: 700, color: '#1a2b4a' }}>Total</td>
                      <td style={{ padding: '7px 12px' }} />
                      <td style={{ padding: '7px 12px', textAlign: 'right', color: '#64748b', fontWeight: 600 }}>{s?.entry_count ?? 0}</td>
                      <td style={{ padding: '7px 12px', textAlign: 'right', color: '#059669', fontWeight: 700 }}>{fmtCurrency(s?.total_gain ?? 0)}</td>
                      <td style={{ padding: '7px 12px', textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{fmtCurrency(s?.total_fade ?? 0)}</td>
                      <td style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 700, color: netColor(s?.net ?? 0) }}>{fmtCurrency(s?.net ?? 0)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Detail Table */}
          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#1a2b4a' }}>
                Detail —{' '}
                {chartFilter
                  ? <>{displayRows.length} of {sortedDetail.length} entries</>
                  : <>{sortedDetail.length} entries</>}
                {groupBy !== 'none' && (
                  <span style={{ marginLeft: '10px', fontSize: '0.74rem', fontWeight: 500, color: '#4338ca', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '10px', padding: '1px 8px' }}>
                    Grouped by {GROUP_BY_LABELS[groupBy]}
                  </span>
                )}
              </span>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                {chartFilter && <FilterChip value={chartFilter.value} onClear={() => setChartFilter(null)} />}
                {groupBy !== 'none' && (
                  <button onClick={() => setGroupBy('none')} style={{ fontSize: '0.72rem', color: '#6b7280', background: 'none', border: '1px solid #e5e7eb', borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}>
                    Remove grouping
                  </button>
                )}
              </div>
            </div>

            {displayRows.length === 0 ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.9rem' }}>
                {sortedDetail.length === 0
                  ? <>No gain/fade entries match the current filters. Entries are added in Monthly Projections → <em>Gain/Fade</em> tab on a project.</>
                  : `No entries match the chart selection "${chartFilter?.value}".`}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr>
                      <Th label="Amount"      sortKey="amount"          current={sortKey} dir={sortDir} onSort={handleSort} align="right" />
                      <Th label="Project"     sortKey="project_number"  current={sortKey} dir={sortDir} onSort={handleSort} />
                      <Th label="PM"          sortKey="pm_name"         current={sortKey} dir={sortDir} onSort={handleSort} />
                      <Th label="Dept"        sortKey="department_name" current={sortKey} dir={sortDir} onSort={handleSort} />
                      <Th label="Market"      sortKey="market"          current={sortKey} dir={sortDir} onSort={handleSort} />
                      <Th label="Category"    sortKey="category"        current={sortKey} dir={sortDir} onSort={handleSort} />
                      <th style={{ padding: '8px 10px', background: '#1a2b4a', color: '#fff', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600, whiteSpace: 'nowrap' }}>Groups Affected</th>
                      <th style={{ padding: '8px 10px', background: '#1a2b4a', color: '#fff', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600, whiteSpace: 'nowrap', textAlign: 'center' }}>Recog.</th>
                      <Th label="Date"        sortKey="snapshot_date"   current={sortKey} dir={sortDir} onSort={handleSort} />
                      <th style={{ padding: '8px 10px', background: '#1a2b4a', color: '#fff', fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }}>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const renderRow = (row: FadeGainEntry, i: number) => {
                        const amt = Number(row.amount);
                        const isGain = amt >= 0;
                        return (
                          <tr key={row.id} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, color: isGain ? '#059669' : '#dc2626', whiteSpace: 'nowrap' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <span style={{ fontSize: '0.65rem' }}>{isGain ? '▲' : '▼'}</span>
                                {fmtCurrency(amt)}
                              </span>
                            </td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                              <Link to={`/projects/${row.project_id}/financials`} style={{ color: '#4338ca', textDecoration: 'none', fontWeight: 600 }}>
                                {row.project_number}
                              </Link>
                              <div style={{ fontSize: '0.68rem', color: '#64748b', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {row.project_name}
                              </div>
                            </td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#374151' }}>{row.pm_name ?? '-'}</td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#374151' }}>{row.department_name ?? '-'}</td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#374151' }}>{row.market ?? '-'}</td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                              {row.category ? (
                                <span style={{ background: '#ede9fe', color: '#6d28d9', borderRadius: '4px', padding: '2px 7px', fontSize: '0.72rem', fontWeight: 600 }}>{row.category}</span>
                              ) : '-'}
                            </td>
                            <td style={{ padding: '8px 10px', maxWidth: '160px' }}>
                              {(row.groups_affected ?? []).length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
                                  {row.groups_affected!.map(g => (
                                    <span key={g} style={{ background: '#fef3c7', color: '#92400e', borderRadius: '4px', padding: '1px 6px', fontSize: '0.68rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{g}</span>
                                  ))}
                                </div>
                              ) : '-'}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                              {row.recognized_in_financials
                                ? <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.9rem' }}>✓</span>
                                : <span style={{ color: '#d1d5db', fontSize: '0.75rem' }}>–</span>}
                            </td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#64748b', fontSize: '0.74rem' }}>
                              {fmtDate(row.snapshot_date ?? row.created_at)}
                            </td>
                            <td style={{ padding: '8px 10px', minWidth: '220px', maxWidth: '380px' }}>
                              {row.body ? (
                                <div style={{ color: '#374151', lineHeight: 1.4, wordBreak: 'break-word' }}>{row.body}</div>
                              ) : '-'}
                              {row.reasoning && (
                                <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4, wordBreak: 'break-word' }}>
                                  {row.reasoning}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      };

                      if (groupedData) {
                        return groupedData.map((grp, grpIndex) => (
                          <React.Fragment key={grp.label}>
                            {grpIndex > 0 && (
                              <tr><td colSpan={10} style={{ height: '10px', background: '#f1f5f9', padding: 0 }} /></tr>
                            )}
                            <tr>
                              <td colSpan={10} style={{ padding: '9px 14px', background: '#1a2b4a' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                  <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#ffffff' }}>{grp.label}</span>
                                  <div style={{ display: 'flex', gap: '18px', alignItems: 'center' }}>
                                    <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{grp.rows.length} {grp.rows.length === 1 ? 'entry' : 'entries'}</span>
                                    <span style={{ fontSize: '0.74rem', color: '#6ee7b7', fontWeight: 600 }}>Gain {fmtCurrency(grp.gain)}</span>
                                    <span style={{ fontSize: '0.74rem', color: '#fca5a5', fontWeight: 600 }}>Fade {fmtCurrency(grp.fade)}</span>
                                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: grp.net >= 0 ? '#6ee7b7' : '#fca5a5' }}>Net {fmtCurrency(grp.net)}</span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                            {grp.rows.map((row, i) => renderRow(row, i))}
                          </React.Fragment>
                        ));
                      }
                      return displayRows.map((row, i) => renderRow(row, i));
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default FadeAndGainReport;
