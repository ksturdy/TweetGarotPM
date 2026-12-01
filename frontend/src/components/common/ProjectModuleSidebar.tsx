import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import ConstructionIcon from '@mui/icons-material/Construction';
import DescriptionIcon from '@mui/icons-material/Description';
import DateRangeIcon from '@mui/icons-material/DateRange';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import AssessmentIcon from '@mui/icons-material/Assessment';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import FolderIcon from '@mui/icons-material/Folder';
import ForumIcon from '@mui/icons-material/Forum';
import './ProjectModuleSidebar.css';

interface ModuleGroup {
  label: string;
  icon: React.ReactNode;
  modules: { path: string; label: string; search?: string }[];
}

const MODULE_GROUPS: ModuleGroup[] = [
  {
    label: 'Pre-Construction',
    icon: <AssignmentTurnedInIcon />,
    modules: [
      { path: 'pre-job-checklist', label: 'Pre-Job Checklist' },
      { path: 'companies', label: 'Companies' },
    ],
  },
  {
    label: 'Close-Out',
    icon: <AssessmentIcon />,
    modules: [
      { path: 'post-job-meeting', label: 'Post Job Meeting' },
    ],
  },
  {
    label: 'Field',
    icon: <ConstructionIcon />,
    modules: [
      { path: 'daily-reports', label: 'Daily Reports' },
      { path: 'issues', label: 'Field Issues' },
      { path: 'photos', label: 'Photos' },
      { path: 'weekly-goals', label: 'Weekly Goal Plans' },
      { path: 'safety', label: 'Safety' },
    ],
  },
  {
    label: 'Documents',
    icon: <DescriptionIcon />,
    modules: [
      { path: 'rfis', label: 'RFIs' },
      { path: 'submittals', label: 'Submittals' },
      { path: 'change-orders', label: 'Change Orders' },
      { path: 'specifications', label: 'Specifications' },
      { path: 'drawings', label: 'Drawings' },
    ],
  },
  {
    label: 'Correspondence',
    icon: <ForumIcon />,
    modules: [
      { path: 'meetings', label: 'Meetings' },
    ],
  },
  {
    label: 'Schedule',
    icon: <DateRangeIcon />,
    modules: [
      { path: 'schedule', label: 'Summary',   search: '?tab=summary' },
      { path: 'schedule', label: 'Cost Type', search: '?tab=cost-type' },
      { path: 'schedule', label: 'Phase',     search: '?tab=phase' },
      { path: 'gc-schedule', label: 'GC Schedule' },
    ],
  },
  {
    label: 'Cost & Finance',
    icon: <AccountBalanceIcon />,
    modules: [
      { path: 'financials', label: 'Financials' },
      { path: 'cash-flow', label: 'Cash Flow' },
      { path: 'cost-model', label: 'Cost Model' },
      { path: 'stratus', label: 'Stratus' },
    ],
  },
  {
    label: 'Reports',
    icon: <AssessmentIcon />,
    modules: [
      { path: 'reports/health', label: 'Project Health' },
      { path: 'reports/labor-forecast', label: 'Labor Forecast' },
      { path: 'reports/cash-flow', label: 'Cash Flow' },
      { path: 'reports/gain-fade', label: 'Gain / Fade' },
      { path: 'reports/issues-log', label: 'Issues Log' },
      { path: 'reports/change-orders', label: 'Change Order Log' },
      { path: 'reports/rfis', label: 'RFI Log' },
      { path: 'reports/submittals', label: 'Submittal Log' },
    ],
  },
];

const EXPANDED_KEY = 'project-modules-expanded';

const getInitialExpanded = (): string[] => {
  const stored = localStorage.getItem(EXPANDED_KEY);
  if (stored) {
    try { return JSON.parse(stored); } catch { /* fall through */ }
  }
  return MODULE_GROUPS.map(g => g.label);
};

interface Props {
  projectId: string;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const ProjectModuleSidebar: React.FC<Props> = ({ projectId, isCollapsed, onToggleCollapse }) => {
  const location = useLocation();

  const [expandedGroups, setExpandedGroups] = useState<string[]>(getInitialExpanded);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState(0);
  const [flyoutRight, setFlyoutRight] = useState(0);
  const hoverTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleGroup = (label: string) => {
    setExpandedGroups(prev => {
      const next = prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label];
      localStorage.setItem(EXPANDED_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleGroupMouseEnter = useCallback((label: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    const rect = e.currentTarget.getBoundingClientRect();
    setFlyoutTop(rect.top);
    setFlyoutRight(window.innerWidth - rect.left + 8);
    setHoveredGroup(label);
  }, []);

  const handleGroupMouseLeave = useCallback(() => {
    hoverTimeout.current = setTimeout(() => setHoveredGroup(null), 80);
  }, []);

  const handleFlyoutMouseEnter = useCallback(() => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
  }, []);

  const handleFlyoutMouseLeave = useCallback(() => {
    setHoveredGroup(null);
  }, []);

  // Close flyout on navigation
  useEffect(() => {
    setHoveredGroup(null);
  }, [location.pathname, location.search]);

  const isModuleActive = useCallback((mod: { path: string; search?: string }) => {
    const base = `/projects/${projectId}/${mod.path}`;
    const pathMatch = location.pathname === base || location.pathname.startsWith(base + '/');
    if (!pathMatch) return false;
    if (mod.search !== undefined) {
      const expectedTab = new URLSearchParams(mod.search).get('tab');
      const currentTab = new URLSearchParams(location.search).get('tab');
      return expectedTab === 'summary'
        ? !currentTab || currentTab === 'summary'
        : currentTab === expectedTab;
    }
    return true;
  }, [projectId, location.pathname, location.search]);

  const isGroupActive = useCallback((group: ModuleGroup) =>
    group.modules.some(m => isModuleActive(m)),
  [isModuleActive]);

  const isOverviewActive = location.pathname === `/projects/${projectId}/info`;

  return (
    <aside className={`project-module-sidebar ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Drawer-pull handle — always visible on the left edge */}
      <button
        className="project-module-handle"
        onClick={onToggleCollapse}
        title={isCollapsed ? 'Expand modules' : 'Collapse modules'}
        aria-label={isCollapsed ? 'Expand modules' : 'Collapse modules'}
      >
        {isCollapsed ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </button>

      {/* Overview link at the top */}
      <div className="project-module-sidebar-header">
        {isCollapsed ? (
          <Link
            to={`/projects/${projectId}/info`}
            className={`project-module-overview-icon ${isOverviewActive ? 'active' : ''}`}
            title="Project Overview"
          >
            <span className="project-module-icon"><FolderIcon /></span>
          </Link>
        ) : (
          <Link
            to={`/projects/${projectId}/info`}
            className={`project-module-overview-link ${isOverviewActive ? 'active' : ''}`}
          >
            <span className="project-module-icon"><FolderIcon /></span>
            <span>Overview</span>
          </Link>
        )}
      </div>

      {/* Scrollable group nav */}
      <div className="project-module-sidebar-content">
        <nav className="project-module-nav">
          {MODULE_GROUPS.map(group => {
            const active = isGroupActive(group);
            const expanded = expandedGroups.includes(group.label);

            if (isCollapsed) {
              return (
                <button
                  key={group.label}
                  className={`project-module-item ${active ? 'active' : ''}`}
                  title={group.label}
                  onMouseEnter={(e) => handleGroupMouseEnter(group.label, e)}
                  onMouseLeave={handleGroupMouseLeave}
                >
                  <span className="project-module-icon">{group.icon}</span>
                </button>
              );
            }

            return (
              <div key={group.label} className="project-module-section">
                <button
                  className={`project-module-item ${active ? 'active' : ''}`}
                  onClick={() => toggleGroup(group.label)}
                >
                  <span className="project-module-icon">{group.icon}</span>
                  <span className="project-module-label">{group.label}</span>
                  <span className="project-module-expand-icon">
                    {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
                  </span>
                </button>
                {expanded && (
                  <div className="project-module-children">
                    {group.modules.map(mod => (
                      <Link
                        key={mod.label}
                        to={`/projects/${projectId}/${mod.path}${mod.search ?? ''}`}
                        className={`project-module-child-item ${isModuleActive(mod) ? 'active' : ''}`}
                      >
                        {mod.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Flyout — collapsed mode only */}
      {isCollapsed && hoveredGroup && (() => {
        const group = MODULE_GROUPS.find(g => g.label === hoveredGroup);
        if (!group) return null;
        return (
          <div
            className="project-modules-flyout"
            style={{ top: flyoutTop, right: flyoutRight }}
            onMouseEnter={handleFlyoutMouseEnter}
            onMouseLeave={handleFlyoutMouseLeave}
          >
            <div className="project-modules-flyout-header">
              <span className="project-modules-flyout-header-icon">{group.icon}</span>
              {group.label}
            </div>
            <div className="project-modules-flyout-items">
              {group.modules.map(mod => (
                <Link
                  key={mod.label}
                  to={`/projects/${projectId}/${mod.path}${mod.search ?? ''}`}
                  className={`project-modules-flyout-item ${isModuleActive(mod) ? 'active' : ''}`}
                  onClick={() => setHoveredGroup(null)}
                >
                  {mod.label}
                </Link>
              ))}
            </div>
          </div>
        );
      })()}
    </aside>
  );
};

export default ProjectModuleSidebar;
