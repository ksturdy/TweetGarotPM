import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useTitanFeedback } from '../../context/TitanFeedbackContext';
import { useSocket } from '../../hooks/useSocket';
import { getSocket } from '../../services/socket';
import { dmApi } from '../../services/directMessages';
import { notificationsApi } from '../../services/notifications';
import ScrollToTop from './ScrollToTop';
import Sidebar from './Sidebar';
import ProjectModuleSidebar from './ProjectModuleSidebar';
import FeedbackIcon from '@mui/icons-material/Feedback';
import SyncIcon from '@mui/icons-material/Sync';
import MenuIcon from '@mui/icons-material/Menu';
import NotificationBell from './NotificationBell';
import ChatButton from '../messaging/ChatButton';
import ChatPanel from '../messaging/ChatPanel';
import { vistaDataService } from '../../services/vistaData';
import './Layout.css';

interface LayoutProps {
  children: React.ReactNode;
}

const COLLAPSED_KEY = 'sidebar-collapsed';
const PROJECT_SIDEBAR_COLLAPSED_KEY = 'project-modules-sidebar-collapsed';

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { user, tenant, logout } = useAuth();
  const { toast } = useTitanFeedback();
  const location = useLocation();
  useSocket(); // Initialize WebSocket connection
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  });
  const [projectSidebarCollapsed, setProjectSidebarCollapsed] = useState(() =>
    localStorage.getItem(PROJECT_SIDEBAR_COLLAPSED_KEY) === 'true'
  );

  const toggleProjectSidebarCollapse = useCallback(() => {
    setProjectSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem(PROJECT_SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  }, []);

  const [lastVistaSync, setLastVistaSync] = useState<string | null>(null);

  // Unread counts for tab title badge (shares cache with ChatButton + NotificationBell)
  const { data: dmCountData } = useQuery({
    queryKey: ['dm-unread-count'],
    queryFn: () => dmApi.getUnreadCount().then(r => r.data),
    refetchInterval: 30000,
  });
  const { data: notifCountData } = useQuery({
    queryKey: ['notifications-unread-count'],
    queryFn: () => notificationsApi.getUnreadCount().then(r => r.data),
    refetchInterval: 15000,
  });

  // Update browser tab title with combined unread count
  useEffect(() => {
    const total = (dmCountData?.count ?? 0) + (notifCountData?.count ?? 0);
    document.title = total > 0 ? `(${total}) TITAN PM` : 'TITAN PM';
  }, [dmCountData, notifCountData]);

  // Toast when a DM arrives and the chat panel is closed
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handleReceive = (data: { conversationId: number; message: { sender_id: number; sender_first_name: string; sender_last_name: string; body: string } }) => {
      if (chatOpen) return;
      if (data.message.sender_id === user?.id) return;
      const name = `${data.message.sender_first_name} ${data.message.sender_last_name}`.trim();
      const preview = data.message.body?.length > 60 ? data.message.body.slice(0, 57) + '...' : data.message.body;
      toast.info(`${name}: ${preview}`);
    };
    socket.on('dm:receive', handleReceive);
    return () => { socket.off('dm:receive', handleReceive); };
  }, [chatOpen, user?.id, toast]);

  // Close sidebar on route change (mobile/tablet)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Fetch last Vista sync time
  useEffect(() => {
    vistaDataService.getStats()
      .then(stats => {
        const dates = [
          stats.last_contracts_import,
          stats.last_work_orders_import,
          stats.last_employees_import,
          stats.last_customers_import,
          stats.last_vendors_import,
        ].filter(Boolean).map(d => new Date(d!).getTime());
        if (dates.length > 0) {
          setLastVistaSync(new Date(Math.max(...dates)).toLocaleString());
        }
      })
      .catch(() => { /* ignore - Vista may not be configured */ });
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(prev => !prev);
  }, []);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem(COLLAPSED_KEY, String(next));
      return next;
    });
  }, []);

  // Get tenant branding
  const logoUrl = tenant?.settings?.branding?.logo_url;
  const companyName = tenant?.settings?.branding?.company_name || tenant?.name;


  // Detect project sub-pages: /projects/123 or /projects/123/anything
  const PROJECT_ID_RE = /^\/projects\/(\d+)/;
  const projectMatch = location.pathname.match(PROJECT_ID_RE);
  const activeProjectId = projectMatch ? projectMatch[1] : null;

  return (
    <div className="layout">
      <ScrollToTop />
      <header className="header">
        <div className="header-content">
          <div className="header-left">
            <button className="hamburger-btn" onClick={toggleSidebar} aria-label="Toggle navigation">
              <MenuIcon />
            </button>
            <Link to="/" className="logo-default">
              <div className="logo-shield">
                <svg width="32" height="36" viewBox="0 0 32 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                  {/* Dark half (left) */}
                  <path d="M16 2L2 8V16C2 24.8 8.2 32.8 16 35V2Z" fill="#3B7DD8"/>
                  {/* Light half (right) */}
                  <path d="M16 2L30 8V16C30 24.8 23.8 32.8 16 35V2Z" fill="#7CB8F2"/>
                  {/* Subtle outline */}
                  <path d="M16 2L2 8V16C2 24.8 8.2 32.8 16 35C23.8 32.8 30 24.8 30 16V8L16 2Z" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.5"/>
                </svg>
              </div>
              <div className="logo-text">
                <div className="logo-titan">TITAN</div>
              </div>
            </Link>
            <Link to="/feedback" className="header-feedback-btn" title="Send Feedback">
              <FeedbackIcon fontSize="small" />
              <span className="feedback-label">Feedback</span>
            </Link>
          </div>
          <div className="header-center">
          </div>
          <div className="header-right">
            {lastVistaSync && (
              <span className="vista-sync-indicator" title={`Last Vista sync: ${lastVistaSync}`}>
                <SyncIcon fontSize="small" />
                <span className="vista-sync-text">Vista: {lastVistaSync}</span>
              </span>
            )}
            <ChatButton onClick={() => setChatOpen(prev => !prev)} isOpen={chatOpen} />
            <NotificationBell />
            <div className="user-menu">
              <span className="user-name">
                {user?.firstName} {user?.lastName}
              </span>
              <button onClick={logout} className="btn btn-header btn-sm">
                Logout
              </button>
            </div>
            {logoUrl && (
              <img src={logoUrl} alt={companyName || 'Company logo'} className="company-logo-image" />
            )}
          </div>
        </div>
      </header>
      {sidebarOpen && <div className="sidebar-overlay" onClick={closeSidebar} />}
      <div className="layout-body">
        <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} isCollapsed={sidebarCollapsed} onToggleCollapse={toggleSidebarCollapse} />
        <main className={`main ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''} ${activeProjectId ? 'project-sidebar-visible' : ''} ${activeProjectId && projectSidebarCollapsed ? 'project-sidebar-collapsed' : ''}`}>
          {children}
        </main>
        {activeProjectId && (
          <ProjectModuleSidebar
            projectId={activeProjectId}
            isCollapsed={projectSidebarCollapsed}
            onToggleCollapse={toggleProjectSidebarCollapse}
          />
        )}
      </div>
      {chatOpen && <ChatPanel onClose={() => setChatOpen(false)} />}
    </div>
  );
};

export default Layout;
