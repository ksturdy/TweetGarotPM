import React from 'react';
import { Link } from 'react-router-dom';
import AssessmentIcon from '@mui/icons-material/Assessment';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import ScheduleIcon from '@mui/icons-material/Schedule';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import GroupsIcon from '@mui/icons-material/Groups';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import EngineeringIcon from '@mui/icons-material/Engineering';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import SyncAltIcon from '@mui/icons-material/SyncAlt';
import CalendarViewMonthIcon from '@mui/icons-material/CalendarViewMonth';
import BarChartIcon from '@mui/icons-material/BarChart';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import '../marketing/MarketingList.css';
import '../../styles/SalesPipeline.css';

const reports = [
  {
    name: 'Company Health',
    Icon: MonitorHeartIcon,
    path: '/reports/company-health',
    desc: 'Backlog, pipeline, labor, and revenue forecast — executive overview of company health',
    color: '#1a2b4a',
    bg: '#f0f4ff',
  },
  {
    name: 'Weekly Sales',
    Icon: TrendingUpIcon,
    path: '/reports/weekly-sales',
    desc: 'Weekly opportunity activity and pipeline changes by location',
    color: '#f97316',
    bg: '#fff7ed',
  },
  {
    name: 'Executive Report',
    Icon: AssessmentIcon,
    path: '/reports/executive-report',
    desc: 'Company-wide financial snapshot with KPIs and project rankings',
    color: '#3b82f6',
    bg: '#eff6ff',
  },
  {
    name: 'Opportunity Fit Analysis',
    Icon: ShowChartIcon,
    path: '/reports/backlog-fit',
    desc: 'Pipeline capacity gap analysis and opportunity fit scoring',
    color: '#8b5cf6',
    bg: '#f5f3ff',
  },
  {
    name: 'Backlog Analysis',
    Icon: AccountBalanceIcon,
    path: '/reports/backlog-analysis',
    desc: 'FY backlog burn, gross margin coverage, SG&A months covered, and pipeline summary',
    color: '#1a2b4a',
    bg: '#f0f4ff',
  },
  {
    name: 'Cash Flow',
    Icon: AccountBalanceIcon,
    path: '/reports/cash-flow',
    desc: 'Project billing, collections, and cash position',
    color: '#10b981',
    bg: '#ecfdf5',
  },
  {
    name: 'Buyout Metric',
    Icon: ShoppingCartIcon,
    path: '/reports/buyout-metric',
    desc: 'Project buyout status by cost type',
    color: '#f59e0b',
    bg: '#fffbeb',
  },
  {
    name: 'Labor Forecast',
    Icon: GroupsIcon,
    path: '/projects/labor-forecast',
    desc: 'Projected labor hours and headcount across active projects',
    color: '#ec4899',
    bg: '#fdf2f8',
  },
  {
    name: 'Revenue Forecast',
    Icon: AttachMoneyIcon,
    path: '/projects/projected-revenue',
    desc: 'Projected revenue recognition across active projects',
    color: '#14b8a6',
    bg: '#f0fdfa',
  },
  {
    name: 'PM Workload',
    Icon: EngineeringIcon,
    path: '/reports/pm-workload',
    desc: 'Capacity health and overload signals by project manager',
    color: '#dc2626',
    bg: '#fef2f2',
  },
  {
    name: 'Project Manager Report',
    Icon: HealthAndSafetyIcon,
    path: '/reports/pm-report',
    desc: 'Open job health, financial trends, and AI-generated PM assessments',
    color: '#7c3aed',
    bg: '#f5f3ff',
  },
  {
    name: 'Monthly Projections',
    Icon: CompareArrowsIcon,
    path: '/reports/projections-report',
    desc: 'Snapshot-to-snapshot deltas, notes, tasks, and gain/fade per project',
    color: '#0891b2',
    bg: '#ecfeff',
  },
  {
    name: 'Gain & Fade Report',
    Icon: SyncAltIcon,
    path: '/reports/fade-gain',
    desc: 'Margin growth and erosion across projects — drill into root causes by PM, department, category, and affected groups',
    color: '#4338ca',
    bg: '#eef2ff',
  },
  {
    name: 'Rolling 12 Revenue',
    Icon: CalendarViewMonthIcon,
    path: '/reports/rolling-12',
    desc: 'Secured, awarded, and weighted pursuit revenue across the next 12 months',
    color: '#2563eb',
    bg: '#eff6ff',
  },
  {
    name: '2027 Budget Forecast',
    Icon: BarChartIcon,
    path: '/reports/budget-2027',
    desc: 'Fixed Jan–Dec 2027 revenue forecast with SG&A and scenario analysis for budget planning',
    color: '#7c3aed',
    bg: '#f5f3ff',
  },
  {
    name: 'Historical Revenue',
    Icon: BarChartIcon,
    path: '/reports/historical-revenue',
    desc: 'Revenue by year stacked by market, department, PM, or customer',
    color: '#0f766e',
    bg: '#f0fdfa',
  },
  {
    name: 'Phase Report',
    Icon: EngineeringIcon,
    path: '/reports/phase-report',
    desc: 'Vista job hours by phase — est vs JTD, filtered by department, status, bill method, and team',
    color: '#0f766e',
    bg: '#f0fdfa',
  },
  {
    name: 'Scheduled Reports',
    Icon: ScheduleIcon,
    path: '/reports/scheduled',
    desc: 'Automated report delivery and email schedules',
    color: '#06b6d4',
    bg: '#ecfeff',
  },
];

const ReportsHub: React.FC = () => {
  return (
    <div className="marketing-page">
      <div className="sales-page-header">
        <div className="sales-page-title">
          <div>
            <Link to="/" style={{ color: '#6b7280', textDecoration: 'none', fontSize: '0.875rem', display: 'block', marginBottom: '0.5rem' }}>
              &larr; Back to Dashboard
            </Link>
            <h1>Reports</h1>
            <div className="sales-subtitle">Analytics, insights, and scheduled report delivery</div>
          </div>
        </div>
      </div>

      <div className="marketing-grid">
        {reports.map((report) => (
          <Link
            key={report.name}
            to={report.path}
            className="marketing-category-card"
            style={{ '--category-color': report.color } as React.CSSProperties}
          >
            <div className="category-icon-wrapper" style={{ background: report.bg }}>
              <div className="category-icon">
                <report.Icon style={{ fontSize: '2rem', color: report.color }} />
              </div>
            </div>
            <div className="category-content">
              <h3 className="category-name">{report.name}</h3>
              <p className="category-desc">{report.desc}</p>
            </div>
            <div className="category-arrow">&rarr;</div>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default ReportsHub;
