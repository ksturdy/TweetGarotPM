// @refresh reset
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom';
import { Line, Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import OpportunityModal from '../components/opportunities/OpportunityModal';
import { renderMarketIcon, getMarketGradient } from '../utils/marketIcons';
import opportunitiesService, { Opportunity as OpportunityType } from '../services/opportunities';
import { employeesApi } from '../services/employees';
import { teamsApi } from '../services/teams';
import { LOCATION_GROUPS } from '../constants/locationGroups';
import { useAuth } from '../context/AuthContext';
import '../styles/SalesPipeline.css';
import { exportListToPdf } from '../utils/listExportPdf';

// Register ChartJS components (excluding datalabels globally)
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface SalesOpportunity {
  id: number;
  date: string;
  lastActivityAt: string;
  name: string;
  description: string;
  value: number;
  stage: 'lead' | 'qualified' | 'proposal' | 'negotiation' | 'won';
  stageName: string;
  probability: number | string;
  salesperson: {
    name: string;
    initials: string;
    color: string;
  };
  facilityLocationName: string;
  company: string;
  market: string;
  locationGroup?: string;
  icon: React.ReactNode;
  iconGradient: string;
}

const SalesPipeline: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const locationState = location.state as { selectedOpportunityId?: number; myItemsOnly?: boolean } | null;
  const [view, setView] = useState<'table' | 'board'>('table');
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOpportunity, setSelectedOpportunity] = useState<OpportunityType | null>(null);
  const [sortColumn, setSortColumn] = useState<string>('activity');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [selectedLocationGroup, setSelectedLocationGroup] = useState<string>('');
  const [selectedSalesperson, setSelectedSalesperson] = useState<string>('all');
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [myOpportunitiesOnly, setMyOpportunitiesOnly] = useState(locationState?.myItemsOnly ?? false);
  const [myTeamOnly, setMyTeamOnly] = useState(false);
  const [excludedStages, setExcludedStages] = useState<Set<string>>(new Set(['Lost', 'Passed']));
  // Awarded sub-status filter: values are the raw awarded_status string ('' = Not in Vista)
  const [excludedAwardedStatuses, setExcludedAwardedStatuses] = useState<Set<string>>(new Set(['In Progress', 'Completed']));
  const [stageFilterOpen, setStageFilterOpen] = useState(false);
  const stageFilterRef = useRef<HTMLDivElement>(null);
  const [salespersonOpen, setSalespersonOpen] = useState(false);
  const [salespersonSearch, setSalespersonSearch] = useState('');
  const salespersonRef = useRef<HTMLDivElement>(null);
  const tableSectionRef = useRef<HTMLDivElement>(null);
  const [chartMarketFilter, setChartMarketFilter] = useState<string | null>(null);
  const [chartStageFilter, setChartStageFilter] = useState<string | null>(null);
  const [chartLocationFilter, setChartLocationFilter] = useState<string | null>(null);

  // Close stage filter dropdown on outside click
  useEffect(() => {
    if (!stageFilterOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (stageFilterRef.current && !stageFilterRef.current.contains(e.target as Node)) {
        setStageFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [stageFilterOpen]);

  // Close salesperson dropdown on outside click
  useEffect(() => {
    if (!salespersonOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (salespersonRef.current && !salespersonRef.current.contains(e.target as Node)) {
        setSalespersonOpen(false);
        setSalespersonSearch('');
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [salespersonOpen]);

  // Fetch real opportunities from API
  const { data: apiOpportunities = [], isLoading } = useQuery({
    queryKey: ['opportunities'],
    queryFn: () => opportunitiesService.getAll()
  });


  // Fetch pipeline stages
  const { data: pipelineStages = [], isLoading: isStagesLoading } = useQuery({
    queryKey: ['pipeline-stages'],
    queryFn: () => opportunitiesService.getStages()
  });

  // Once stages load, remove any default-excluded stage names that aren't active
  // (e.g. if 'Passed' is inactive it has no checkbox, so it would be permanently hidden)
  useEffect(() => {
    if (pipelineStages.length === 0) return;
    const activeNames = new Set(pipelineStages.map((s: { name: string }) => s.name));
    setExcludedStages(prev => {
      const next = new Set([...prev].filter(name => activeNames.has(name)));
      return next.size !== prev.size ? next : prev;
    });
  }, [pipelineStages]);

  // Fetch employees for salesperson assignment
  const { data: employeesResponse } = useQuery({
    queryKey: ['employees', 'assignable'],
    queryFn: () => employeesApi.getAssignable()
  });
  const employees = (employeesResponse?.data as any)?.data || [];

  // Fetch current user's team member names for "My Team" filter
  const { data: myTeamResponse } = useQuery({
    queryKey: ['teams', 'my-team-members'],
    queryFn: () => teamsApi.getMyTeamMemberIds()
  });
  const teamMemberNames = useMemo(() => {
    const names = (myTeamResponse?.data as any)?.data?.names || [];
    return new Set<string>(names);
  }, [myTeamResponse]);

  // Teams list for the Team filter dropdown
  const { data: teamsList } = useQuery({
    queryKey: ['teams', 'active'],
    queryFn: () => teamsApi.getAll().then(r => r.data.data.filter(t => t.is_active)),
  });

  // Members of the selected team (used to filter opps by assigned_to employee id)
  const { data: selectedTeamMembersResponse } = useQuery({
    queryKey: ['teamMembers', selectedTeam],
    queryFn: () => teamsApi.getMembers(Number(selectedTeam)),
    enabled: !!selectedTeam,
  });
  const selectedTeamEmployeeIds = useMemo(() => {
    const members = (selectedTeamMembersResponse?.data as any)?.data || [];
    return new Set<number>(
      members
        .map((m: any) => m.employee_id)
        .filter((id: any) => id != null) as number[]
    );
  }, [selectedTeamMembersResponse]);

  // Mutation for quick updates from table
  const updateOpportunityMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<OpportunityType> }) =>
      opportunitiesService.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opportunities'] });
    }
  });


  // Helper function to get salesperson color based on name
  const getSalespersonColor = (name: string): string => {
    const colors = [
      '#8b5cf6', // purple
      '#3b82f6', // blue
      '#10b981', // green
      '#f59e0b', // orange
      '#ef4444', // red
      '#06b6d4', // cyan
      '#ec4899', // pink
      '#14b8a6', // teal
      '#f97316', // dark orange
      '#6366f1'  // indigo
    ];

    // Generate consistent color based on name hash
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % colors.length;
    return colors[index];
  };

  // Map API opportunities to display format
  const mapApiToDisplay = (opp: OpportunityType): SalesOpportunity => {
    const salespersonName = opp.assigned_to_name || 'Unassigned';

    // Use the actual stage_name from the database, or default to 'lead'
    const stageKey = (opp.stage_name || 'Lead').toLowerCase().replace(/\s+/g, '-') as 'lead' | 'qualified' | 'proposal' | 'negotiation' | 'won';

    return {
      id: opp.id,
      date: new Date(opp.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      lastActivityAt: opp.last_activity_at || opp.updated_at || opp.created_at,
      name: opp.title,
      description: opp.description || '',
      value: Number(opp.estimated_value) || 0,
      stage: stageKey,
      stageName: opp.stage_name || 'Lead',
      probability: opp.probability || opp.stage_probability || 0,
      salesperson: {
        name: salespersonName,
        initials: opp.assigned_to_name ? opp.assigned_to_name.split(' ').map(n => n[0]).join('') : 'U',
        color: getSalespersonColor(salespersonName)
      },
      facilityLocationName: opp.facility_location_name || opp.facility_name || '',
      company: opp.customer_id ? (opp.customer_name || '') : (opp.owner || ''),
      market: opp.market || '',
      locationGroup: opp.location_group || '',
      icon: renderMarketIcon(opp.market),
      iconGradient: getMarketGradient(opp.market)
    };
  };

  const opportunities: SalesOpportunity[] = apiOpportunities.map(mapApiToDisplay);

  // Capture deep-link ID once at mount — avoids searchParams reactivity issues
  const pendingDeepLinkId = useRef<number | null>(
    locationState?.selectedOpportunityId
      ?? (searchParams.get('opportunityId') ? Number(searchParams.get('opportunityId')) : null)
  );

  // Open the opportunity modal once data is available
  useEffect(() => {
    const targetId = pendingDeepLinkId.current;
    if (!targetId || apiOpportunities.length === 0) return;
    pendingDeepLinkId.current = null;
    const apiOpp = apiOpportunities.find(a => a.id === targetId);
    if (apiOpp) {
      setSelectedOpportunity(apiOpp);
      setIsModalOpen(true);
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [apiOpportunities, navigate, location.pathname]);

  // Get unique salespeople from opportunities
  const salespeople = useMemo(() => {
    const uniqueSalespeople = new Set<string>();
    apiOpportunities.forEach(opp => {
      if (opp.assigned_to_name) {
        uniqueSalespeople.add(opp.assigned_to_name);
      }
    });
    return Array.from(uniqueSalespeople).sort();
  }, [apiOpportunities]);

  // Current user's full name for "My Opportunities" filter
  const currentUserName = user ? `${user.firstName} ${user.lastName}` : '';

  // Filter opportunities based on selected filters
  const filteredApiOpportunities = useMemo(() => {
    return apiOpportunities.filter(opp => {
      // Filter by "My Opportunities"
      if (myOpportunitiesOnly && currentUserName) {
        if (opp.assigned_to_name?.toLowerCase() !== currentUserName.toLowerCase()) {
          return false;
        }
      }

      // Filter by "My Team" (same department)
      if (myTeamOnly && teamMemberNames.size > 0) {
        if (!opp.assigned_to_name || !teamMemberNames.has(opp.assigned_to_name)) {
          return false;
        }
      }

      // Filter by stage (exclude unchecked stages)
      if (excludedStages.size > 0 && opp.stage_name && excludedStages.has(opp.stage_name)) {
        return false;
      }

      // Filter by Awarded sub-status when stage is Awarded
      if (opp.stage_name === 'Awarded' && excludedAwardedStatuses.size > 0) {
        const status = opp.awarded_status || '';
        if (excludedAwardedStatuses.has(status)) return false;
      }

      // Filter by salesperson
      if (selectedSalesperson !== 'all' && opp.assigned_to_name !== selectedSalesperson) {
        return false;
      }

      // Filter by team (matches opportunities whose assigned_to is a member of the team)
      if (selectedTeam && selectedTeamEmployeeIds.size > 0) {
        if (!opp.assigned_to || !selectedTeamEmployeeIds.has(opp.assigned_to)) {
          return false;
        }
      }

      // Filter by location group
      if (selectedLocationGroup && opp.location_group !== selectedLocationGroup) {
        return false;
      }

      return true;
    });
  }, [apiOpportunities, selectedSalesperson, selectedLocationGroup, excludedStages, excludedAwardedStatuses, myOpportunitiesOnly, myTeamOnly, teamMemberNames, currentUserName, selectedTeam, selectedTeamEmployeeIds]);

  // Fallback sample data for demo purposes (only used if no real data exists)
  const sampleOpportunities: SalesOpportunity[] = [
    {
      id: 1,
      date: 'Jan 15, 2026',
      lastActivityAt: '2026-01-15T00:00:00Z',
      name: 'Phoenix Sky Harbor Terminal 4',
      description: 'HVAC & Plumbing - New Construction',
      value: 2100000,
      stage: 'qualified',
      stageName: 'Opportunity Received',
      probability: 'Medium',
      salesperson: { name: 'Kevin Walsh', initials: 'KW', color: '#8b5cf6' },
      facilityLocationName: 'Terminal 4',
      company: 'City of Phoenix',
      market: 'Commercial',
      icon: '🏢',
      iconGradient: 'linear-gradient(135deg, #3b82f6, #8b5cf6)'
    },
    {
      id: 2,
      date: 'Jan 12, 2026',
      lastActivityAt: '2026-01-12T00:00:00Z',
      name: 'Banner Health Data Center',
      description: 'Process Piping - Tenant Improvement',
      value: 1850000,
      stage: 'proposal',
      stageName: 'Quoted',
      probability: 'Medium',
      salesperson: { name: 'Tom Henderson', initials: 'TH', color: '#f59e0b' },
      facilityLocationName: 'Data Center',
      company: 'Banner Health',
      market: 'Healthcare',
      icon: '🏥',
      iconGradient: 'linear-gradient(135deg, #10b981, #06b6d4)'
    },
    {
      id: 3,
      date: 'Jan 10, 2026',
      lastActivityAt: '2026-01-10T00:00:00Z',
      name: 'Chandler Unified School District',
      description: 'HVAC Retrofit - K-12 Education',
      value: 1450000,
      stage: 'negotiation',
      stageName: 'Quoted',
      probability: 'High',
      salesperson: { name: 'Kevin Walsh', initials: 'KW', color: '#8b5cf6' },
      facilityLocationName: 'District Office',
      company: 'Chandler USD',
      market: 'Education',
      icon: '🏫',
      iconGradient: 'linear-gradient(135deg, #f59e0b, #f43f5e)'
    },
    {
      id: 4,
      date: 'Jan 8, 2026',
      lastActivityAt: '2026-01-08T00:00:00Z',
      name: 'ASU Research Building',
      description: 'Full MEP - Higher Education',
      value: 1200000,
      stage: 'proposal',
      stageName: 'Quoted',
      probability: 'Medium',
      salesperson: { name: 'Jake Davis', initials: 'JD', color: '#10b981' },
      facilityLocationName: 'Research Building',
      company: 'Arizona State University',
      market: 'Education',
      icon: '🏛',
      iconGradient: 'linear-gradient(135deg, #8b5cf6, #ec4899)'
    },
    {
      id: 5,
      date: 'Jan 5, 2026',
      lastActivityAt: '2026-01-05T00:00:00Z',
      name: 'Tempe Marketplace Phase 2',
      description: 'Plumbing - Retail Development',
      value: 890000,
      stage: 'qualified',
      stageName: 'Opportunity Received',
      probability: 'Low',
      salesperson: { name: 'Mike Reynolds', initials: 'MR', color: '#3b82f6' },
      facilityLocationName: 'Phase 2 Building',
      company: 'Vestar Development',
      market: 'Retail',
      icon: '🏬',
      iconGradient: 'linear-gradient(135deg, #06b6d4, #3b82f6)'
    },
    {
      id: 6,
      date: 'Jan 3, 2026',
      lastActivityAt: '2026-01-03T00:00:00Z',
      name: 'Scottsdale Quarter Expansion',
      description: 'HVAC - Mixed Use Development',
      value: 780000,
      stage: 'negotiation',
      stageName: 'Quoted',
      probability: 'High',
      salesperson: { name: 'Mike Reynolds', initials: 'MR', color: '#3b82f6' },
      facilityLocationName: 'Expansion Wing',
      company: 'Macerich Company',
      market: 'Commercial',
      icon: '🏢',
      iconGradient: 'linear-gradient(135deg, #10b981, #06b6d4)'
    },
    {
      id: 7,
      date: 'Dec 28, 2025',
      lastActivityAt: '2025-12-28T00:00:00Z',
      name: 'Dignity Health Clinic - Gilbert',
      description: 'Medical Gas & Plumbing - Healthcare',
      value: 520000,
      stage: 'won',
      stageName: 'Awarded',
      probability: 'High',
      salesperson: { name: 'Tom Henderson', initials: 'TH', color: '#f59e0b' },
      facilityLocationName: 'Gilbert Clinic',
      company: 'Dignity Health',
      market: 'Healthcare',
      icon: '🏥',
      iconGradient: 'linear-gradient(135deg, #f43f5e, #f59e0b)'
    },
    {
      id: 8,
      date: 'Dec 22, 2025',
      lastActivityAt: '2025-12-22T00:00:00Z',
      name: 'Mesa Community College - Science',
      description: 'Lab Piping - Higher Education',
      value: 420000,
      stage: 'lead',
      stageName: 'Lead',
      probability: 'Low',
      salesperson: { name: 'Mike Reynolds', initials: 'MR', color: '#3b82f6' },
      facilityLocationName: 'Science Building',
      company: 'Maricopa Community Colleges',
      market: 'Education',
      icon: '🏫',
      iconGradient: 'linear-gradient(135deg, #8b5cf6, #3b82f6)'
    },
    {
      id: 9,
      date: 'Dec 18, 2025',
      lastActivityAt: '2025-12-18T00:00:00Z',
      name: 'Intel Ocotillo Campus - Bldg 4',
      description: 'Process Piping - Industrial',
      value: 3200000,
      stage: 'lead',
      stageName: 'Lead',
      probability: 'Low',
      salesperson: { name: 'Kevin Walsh', initials: 'KW', color: '#8b5cf6' },
      facilityLocationName: 'Building 4',
      company: 'Intel Corporation',
      market: 'Industrial',
      icon: '🏭',
      iconGradient: 'linear-gradient(135deg, #06b6d4, #10b981)'
    },
    {
      id: 10,
      date: 'Dec 15, 2025',
      lastActivityAt: '2025-12-15T00:00:00Z',
      name: 'Mesa School District - HVAC',
      description: 'HVAC Replacement - K-12',
      value: 340000,
      stage: 'won',
      stageName: 'Awarded',
      probability: 'High',
      salesperson: { name: 'Jake Davis', initials: 'JD', color: '#10b981' },
      facilityLocationName: 'District Facilities',
      company: 'Mesa Public Schools',
      market: 'Education',
      icon: '🏫',
      iconGradient: 'linear-gradient(135deg, #10b981, #3b82f6)'
    }
  ];

  // Group by market sector using the market field from FILTERED API opportunities
  const marketData = filteredApiOpportunities.reduce((acc, opp) => {
    // Use the market field directly, or skip if not set
    const sector = opp.market;
    if (!sector) return acc;

    if (!acc[sector]) {
      acc[sector] = { count: 0, value: 0 };
    }
    acc[sector].count += 1;
    acc[sector].value += Number(opp.estimated_value) || 0;
    return acc;
  }, {} as { [key: string]: { count: number; value: number } });

  const marketSectors = Object.keys(marketData).sort((a, b) => marketData[b].value - marketData[a].value);

  // Helper to convert probability to percentage
  const getProbabilityPercent = (probability: number | string): number => {
    if (typeof probability === 'number') return probability;
    if (probability === 'Low') return 15;
    if (probability === 'Medium') return 40;
    if (probability === 'High') return 80;
    return 0;
  };

  // Calculate KPIs from FILTERED opportunities
  const filteredOpportunities = filteredApiOpportunities.map(mapApiToDisplay);
  const totalPipeline = filteredOpportunities.reduce((sum, opp) => sum + opp.value, 0);
  const weightedPipeline = filteredOpportunities.reduce((sum, opp) => sum + (opp.value * getProbabilityPercent(opp.probability) / 100), 0);
  const activeOpportunities = filteredOpportunities.filter(opp => opp.stage !== 'won').length;
  const wonOpportunities = filteredOpportunities.filter(opp => opp.stage === 'won').length;
  const totalClosedValue = filteredOpportunities.reduce((sum, opp) => sum + opp.value, 0);
  const winRate = totalClosedValue > 0 && filteredOpportunities.length > 0 ? (wonOpportunities / filteredOpportunities.length) * 100 : 0;

  // Group opportunities by stage for funnel (using stage_name from FILTERED API)
  // Only include active stages, exclude "Lost" and "Passed" from funnel display
  const activeStages = pipelineStages
    .filter(stage => stage.name !== 'Lost' && stage.name !== 'Passed')
    .sort((a, b) => a.display_order - b.display_order);

  const stageDataMap = activeStages.reduce((acc, stage) => {
    const oppsForStage = filteredApiOpportunities.filter(o => o.stage_name === stage.name);
    acc[stage.name] = {
      opportunities: oppsForStage,
      count: oppsForStage.length,
      value: oppsForStage.reduce((sum, o) => sum + (Number(o.estimated_value) || 0), 0),
      color: stage.color
    };
    return acc;
  }, {} as { [key: string]: { opportunities: OpportunityType[], count: number, value: number, color: string } });

  const maxStageValue = Math.max(...Object.values(stageDataMap).map(s => s.value), 1);

  // Compute pipeline trend from filtered opportunities so the current month
  // always matches the Pipeline Value KPI exactly.
  const trendChartData = useMemo(() => {
    const MONTHS = 7;
    const points: { label: string; cutoff: Date }[] = [];
    for (let i = MONTHS - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - i + 1); // first day of next month = end of target month
      d.setHours(0, 0, 0, 0);
      const label = new Date(d.getFullYear(), d.getMonth() - 1, 1)
        .toLocaleString('en-US', { month: 'short' });
      points.push({ label, cutoff: d });
    }

    const totalValues = points.map(({ cutoff }) =>
      filteredApiOpportunities
        .filter(opp => new Date(opp.created_at) < cutoff)
        .reduce((sum, opp) => sum + (Number(opp.estimated_value) || 0), 0) / 1_000_000
    );

    const weightedById = new Map(
      filteredOpportunities.map(opp => [opp.id, opp.value * getProbabilityPercent(opp.probability) / 100])
    );

    const weightedValues = points.map(({ cutoff }) =>
      filteredApiOpportunities
        .filter(opp => new Date(opp.created_at) < cutoff)
        .reduce((sum, opp) => sum + (weightedById.get(opp.id) || 0), 0) / 1_000_000
    );

    return {
      labels: points.map(p => p.label),
      datasets: [
        {
          label: 'Total Value',
          data: totalValues,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.08)',
          tension: 0.4,
          fill: true,
          pointRadius: 3,
        },
        {
          label: 'Weighted',
          data: weightedValues,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.0)',
          tension: 0.4,
          fill: false,
          borderDash: [4, 3],
          pointRadius: 3,
        },
      ]
    };
  }, [filteredApiOpportunities, filteredOpportunities]);

  const hexToRgba = (hex: string, alpha: number): string => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const handleMarketChartClick = (_event: any, elements: any[]) => {
    if (!elements.length) { setChartMarketFilter(null); return; }
    const sector = marketSectors[elements[0].index];
    setChartMarketFilter(prev => prev === sector ? null : sector);
    setChartStageFilter(null);
    setChartLocationFilter(null);
    setView('table');
    setTimeout(() => tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const handleStageChartClick = (stageName: string) => {
    setChartStageFilter(prev => prev === stageName ? null : stageName);
    setChartMarketFilter(null);
    setChartLocationFilter(null);
    setView('table');
    setTimeout(() => tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const handleLocationChartClick = (_event: any, elements: any[]) => {
    if (!elements.length) { setChartLocationFilter(null); return; }
    const group = locationGroups[elements[0].index];
    setChartLocationFilter(prev => prev === group ? null : group);
    setChartMarketFilter(null);
    setChartStageFilter(null);
    setView('table');
    setTimeout(() => tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const getSectorColor = (sector: string): string => {
    const colors: { [key: string]: string } = {
      'Amusement/Recreation':    '#ec4899',
      'Communication':           '#14b8a6',
      'Conservation/Development':'#22c55e',
      'Educational':             '#f59e0b',
      'Health Care':             '#10b981',
      'Highway/Street':          '#64748b',
      'Lodging':                 '#f43f5e',
      'Manufacturing':           '#6366f1',
      'MFG-Food':                '#f97316',
      'MFG-Other':               '#8b5cf6',
      'MFG-Paper':               '#94a3b8',
      'Mission Critical':        '#0ea5e9',
      'Office':                  '#3b82f6',
      'Power':                   '#eab308',
      'Public Safety':           '#ef4444',
      'Religious':               '#a855f7',
      'Residential':             '#e879f9',
      'Sewage/Waste Disposal':   '#84cc16',
      'Transportation':          '#06b6d4',
      'Water Supply':            '#0284c7',
      // Legacy
      'Healthcare':              '#10b981',
      'Education':               '#f59e0b',
      'Commercial':              '#3b82f6',
      'Industrial':              '#6366f1',
      'Retail':                  '#06b6d4',
      'Government':              '#8b5cf6',
      'Hospitality':             '#f43f5e',
      'Data Center':             '#7c3aed',
    };
    return colors[sector] || '#6b7280';
  };

  // Market bar chart data
  const marketBarChartData = {
    labels: marketSectors,
    datasets: [
      {
        label: 'Pipeline Value',
        data: marketSectors.map(sector => marketData[sector].value),
        backgroundColor: marketSectors.map(sector => {
          const color = getSectorColor(sector);
          if (!chartMarketFilter || sector === chartMarketFilter) return color;
          return hexToRgba(color, 0.25);
        }),
        borderRadius: 6,
        barThickness: 40
      }
    ]
  };

  const marketBarChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: handleMarketChartClick,
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: true,
        callbacks: {
          label: function(context: any) {
            const sector = context.label;
            const value = formatCurrency(context.parsed.y);
            const count = marketData[sector]?.count || 0;
            return `${sector}: ${value} (${count} opportunities)`;
          }
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: {
          color: 'rgba(0, 0, 0, 0.05)'
        },
        ticks: {
          callback: function(value: any) {
            return formatCurrency(value);
          }
        }
      },
      x: {
        grid: {
          display: false
        }
      }
    }
  };

  // Location bar chart
  const locationData = filteredApiOpportunities.reduce((acc, opp) => {
    const group = opp.location_group;
    if (!group) return acc;
    if (!acc[group]) acc[group] = { count: 0, value: 0 };
    acc[group].count += 1;
    acc[group].value += Number(opp.estimated_value) || 0;
    return acc;
  }, {} as { [key: string]: { count: number; value: number } });

  const locationGroups = Object.keys(locationData).sort((a, b) => locationData[b].value - locationData[a].value);

  const locationBarChartData = {
    labels: locationGroups.map(g => {
      const lg = LOCATION_GROUPS.find(l => l.value === g);
      return lg?.label || g;
    }),
    datasets: [{
      label: 'Pipeline Value',
      data: locationGroups.map(g => locationData[g].value),
      backgroundColor: locationGroups.map(g => {
        const lg = LOCATION_GROUPS.find(l => l.value === g);
        const color = lg?.color || '#6b7280';
        if (!chartLocationFilter || g === chartLocationFilter) return color;
        return hexToRgba(color, 0.25);
      }),
      borderRadius: 6,
      barThickness: 35,
    }],
  };

  const locationBarChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: handleLocationChartClick,
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: true,
        callbacks: {
          label: function(context: any) {
            const group = locationGroups[context.dataIndex];
            const lg = LOCATION_GROUPS.find(l => l.value === group);
            const value = formatCurrency(context.parsed.y);
            const count = locationData[group]?.count || 0;
            return `${lg?.longLabel || group}: ${value} (${count} opportunities)`;
          }
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(0, 0, 0, 0.05)' },
        ticks: { callback: function(value: any) { return formatCurrency(value); } }
      },
      x: { grid: { display: false } }
    }
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      datalabels: { display: false },
      tooltip: {
        callbacks: {
          label: function(context: any) {
            return `${context.dataset.label}: $${context.parsed.y.toFixed(1)}M`;
          }
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(0, 0, 0, 0.05)' },
        ticks: { callback: function(value: any) { return `$${value}M`; } }
      },
      x: { grid: { display: false } }
    }
  };


  const formatCurrency = (value: number) => {
    if (value >= 1000000) {
      return `$${(value / 1000000).toFixed(1)}M`;
    }
    return `$${(value / 1000).toFixed(0)}K`;
  };

  const fmtDate = (d: string | undefined): string | null => {
    if (!d) return null;
    const [year, month] = d.split('-');
    return new Date(Number(year), Number(month) - 1, 1)
      .toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };

  const getStageColor = (stage: string) => {
    const colors: { [key: string]: string } = {
      lead: '#8b5cf6',
      qualified: '#06b6d4',
      proposal: '#3b82f6',
      negotiation: '#f59e0b',
      won: '#10b981'
    };
    return colors[stage] || '#6b7280';
  };

  // Filter opportunities based on search term (on top of filter selections)
  const searchFilteredOpportunities = filteredOpportunities.filter(opp => {
    const apiOpp = apiOpportunities.find(a => a.id === opp.id);
    return (
      opp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      opp.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      opp.salesperson.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      opp.facilityLocationName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      opp.company.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (apiOpp?.general_contractor || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const chartFilteredOpportunities = searchFilteredOpportunities.filter(opp => {
    if (chartMarketFilter && opp.market !== chartMarketFilter) return false;
    if (chartStageFilter && opp.stageName !== chartStageFilter) return false;
    if (chartLocationFilter && (opp.locationGroup || '') !== chartLocationFilter) return false;
    return true;
  });

  // Sort opportunities
  const sortedOpportunities = [...chartFilteredOpportunities].sort((a, b) => {
    let aValue: any;
    let bValue: any;

    switch (sortColumn) {
      case 'activity':
        aValue = new Date(a.lastActivityAt).getTime();
        bValue = new Date(b.lastActivityAt).getTime();
        break;
      case 'date':
        aValue = new Date(a.date).getTime();
        bValue = new Date(b.date).getTime();
        break;
      case 'name':
        aValue = a.name.toLowerCase();
        bValue = b.name.toLowerCase();
        break;
      case 'facilityLocationName':
        aValue = a.facilityLocationName.toLowerCase();
        bValue = b.facilityLocationName.toLowerCase();
        break;
      case 'dates': {
        const aApiOpp = apiOpportunities.find(o => o.id === a.id);
        const bApiOpp = apiOpportunities.find(o => o.id === b.id);
        aValue = aApiOpp?.user_adjusted_start_date || aApiOpp?.estimated_start_date || '';
        bValue = bApiOpp?.user_adjusted_start_date || bApiOpp?.estimated_start_date || '';
        break;
      }
      case 'gc': {
        const aApiOpp = apiOpportunities.find(o => o.id === a.id);
        const bApiOpp = apiOpportunities.find(o => o.id === b.id);
        aValue = (aApiOpp?.general_contractor || '').toLowerCase();
        bValue = (bApiOpp?.general_contractor || '').toLowerCase();
        break;
      }
      case 'rfpDate': {
        const aApiOpp = apiOpportunities.find(o => o.id === a.id);
        const bApiOpp = apiOpportunities.find(o => o.id === b.id);
        aValue = aApiOpp?.expected_rfp_date || '';
        bValue = bApiOpp?.expected_rfp_date || '';
        break;
      }
      case 'locationGroup': {
        const aApiOpp = apiOpportunities.find(o => o.id === a.id);
        const bApiOpp = apiOpportunities.find(o => o.id === b.id);
        aValue = aApiOpp?.location_group || '';
        bValue = bApiOpp?.location_group || '';
        break;
      }
      case 'value':
        aValue = a.value;
        bValue = b.value;
        break;
      case 'weightedValue':
        aValue = a.value * getProbabilityPercent(a.probability) / 100;
        bValue = b.value * getProbabilityPercent(b.probability) / 100;
        break;
      case 'stage':
        aValue = a.stage;
        bValue = b.stage;
        break;
      case 'salesperson':
        aValue = a.salesperson.name.toLowerCase();
        bValue = b.salesperson.name.toLowerCase();
        break;
      default:
        return 0;
    }

    if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
    if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  // Handle sort column click
  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  // ===== Resizable columns =====
  const COLUMN_STORAGE_KEY = 'salesPipeline_columnWidths';
  const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {
    activity: 65,
    name: 320,
    dates: 165,
    gc: 200,
    rfpDate: 85,
    location: 155,
    locationGroup: 70,
    value: 80,
    weightedValue: 90,
    stage: 105,
    salesperson: 150,
  };
  const COLUMN_KEYS = Object.keys(DEFAULT_COLUMN_WIDTHS);
  const MIN_COL_WIDTH = 50;

  const loadSavedColumnWidths = (): Record<string, number> => {
    try {
      const saved = localStorage.getItem(COLUMN_STORAGE_KEY);
      if (saved) return { ...DEFAULT_COLUMN_WIDTHS, ...JSON.parse(saved) };
    } catch {}
    return { ...DEFAULT_COLUMN_WIDTHS };
  };

  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(loadSavedColumnWidths);
  const resizingCol = useRef<string | null>(null);
  const resizeStartX = useRef(0);
  const resizeStartWidth = useRef(0);
  const salesTableRef = useRef<HTMLTableElement>(null);

  const handleResizeStart = useCallback((colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizingCol.current = colKey;
    resizeStartX.current = e.clientX;
    if (columnWidths[colKey] === 0 && salesTableRef.current) {
      const colIndex = COLUMN_KEYS.indexOf(colKey);
      const th = salesTableRef.current.querySelector(`thead th:nth-child(${colIndex + 1})`) as HTMLElement;
      resizeStartWidth.current = th ? th.offsetWidth : 200;
    } else {
      resizeStartWidth.current = columnWidths[colKey];
    }
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [columnWidths]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!resizingCol.current) return;
      const diff = e.clientX - resizeStartX.current;
      const newWidth = Math.max(MIN_COL_WIDTH, resizeStartWidth.current + diff);
      setColumnWidths(prev => ({ ...prev, [resizingCol.current!]: newWidth }));
    };
    const handleMouseUp = () => {
      if (!resizingCol.current) return;
      setColumnWidths(prev => {
        localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(prev));
        return prev;
      });
      resizingCol.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const getColStyle = (key: string): React.CSSProperties => {
    const w = columnWidths[key];
    if (w === 0) return {};
    return { width: `${w}px` };
  };

  const columnsWereResized = JSON.stringify(columnWidths) !== JSON.stringify(DEFAULT_COLUMN_WIDTHS);
  const handleResetColumns = () => {
    setColumnWidths({ ...DEFAULT_COLUMN_WIDTHS });
    localStorage.removeItem(COLUMN_STORAGE_KEY);
  };

  const toggleStageFilter = (stageName: string) => {
    setExcludedStages(prev => {
      const next = new Set(prev);
      if (next.has(stageName)) {
        next.delete(stageName);
      } else {
        next.add(stageName);
      }
      return next;
    });
  };

  const AWARDED_SUB_STATUSES: { value: string; label: string; color: string }[] = [
    { value: '', label: 'Not in Vista', color: '#ef4444' },
    { value: 'In Progress', label: 'In Progress', color: '#f59e0b' },
    { value: 'Completed', label: 'Completed', color: '#16a34a' },
  ];

  const toggleAwardedStatusFilter = (status: string) => {
    setExcludedAwardedStatuses(prev => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };

  const handleExportPdf = () => {
    const fmtCurrency = (v: number) => {
      if (v >= 1000000) return `$${(v / 1000000).toFixed(1)}M`;
      if (v >= 1000) return `$${(v / 1000).toFixed(0)}K`;
      return `$${v.toLocaleString()}`;
    };

    const filters: string[] = [];
    if (selectedLocationGroup) {
      const loc = LOCATION_GROUPS.find(g => g.value === selectedLocationGroup);
      if (loc) filters.push(`Location: ${loc.longLabel}`);
    }
    if (selectedSalesperson !== 'all') filters.push(`Salesperson: ${selectedSalesperson}`);
    if (selectedTeam) {
      const teamName = (teamsList || []).find(t => String(t.id) === selectedTeam)?.name;
      if (teamName) filters.push(`Team: ${teamName}`);
    }
    if (excludedStages.size > 0) {
      const included = pipelineStages.filter(s => !excludedStages.has(s.name)).map(s => s.name);
      if (included.length < pipelineStages.length) filters.push(`Stages: ${included.join(', ')}`);
    }
    if (!excludedStages.has('Awarded') && excludedAwardedStatuses.size > 0) {
      const includedSubs = AWARDED_SUB_STATUSES
        .filter(s => !excludedAwardedStatuses.has(s.value))
        .map(s => s.label);
      if (includedSubs.length < AWARDED_SUB_STATUSES.length) filters.push(`Awarded: ${includedSubs.join(', ')}`);
    }
    if (searchTerm) filters.push(`Search: "${searchTerm}"`);

    exportListToPdf({
      title: 'Sales Pipeline — Opportunities',
      subtitle: filters.length > 0 ? filters.join('  |  ') : `${sortedOpportunities.length} opportunities`,
      orientation: 'landscape',
      fileName: `Opportunities_${new Date().toISOString().slice(0, 10)}.pdf`,
      columns: [
        { header: 'Activity', key: 'activity', width: 1 },
        { header: 'Opportunity', key: 'name', width: 2.5 },
        { header: 'Start / Finish', key: 'dates', width: 1.5 },
        { header: 'GC', key: 'gc', width: 1.5 },
        { header: 'Location', key: 'location', width: 0.8 },
        { header: 'Value', key: 'value', align: 'right', width: 1 },
        { header: 'Stage', key: 'stage', width: 1.2 },
        { header: 'Salesperson', key: 'salesperson', width: 1.5 },
      ],
      rows: sortedOpportunities.map(opp => {
        const apiOpp = apiOpportunities.find(a => a.id === opp.id);
        const locationGroup = LOCATION_GROUPS.find(g => g.value === apiOpp?.location_group);
        const startStr = fmtDate(apiOpp?.user_adjusted_start_date || apiOpp?.estimated_start_date);
        const endStr = fmtDate(apiOpp?.estimated_end_date);

        return {
          activity: new Date(opp.lastActivityAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          name: opp.company ? `${opp.name} (${opp.company})` : opp.name,
          dates: startStr ? (endStr ? `${startStr} → ${endStr}` : `${startStr} →`) : '-',
          gc: apiOpp?.general_contractor || '-',
          location: locationGroup?.label || '-',
          value: fmtCurrency(opp.value),
          stage: opp.stageName,
          salesperson: opp.salesperson.name,
        };
      }),
      summaryRows: [
        { label: 'Opportunities', value: String(sortedOpportunities.length) },
        { label: 'Pipeline Value', value: fmtCurrency(totalPipeline) },
        { label: 'Weighted Value', value: fmtCurrency(weightedPipeline) },
        { label: 'Win Rate', value: `${winRate.toFixed(0)}%` },
      ],
    });
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedOpportunity(null);
  };

  const handleSaveOpportunity = () => {
    setIsModalOpen(false);
    setSelectedOpportunity(null);
    // The modal already handles invalidating the query cache
    // Data will be automatically refreshed
  };

  // Quick update handlers for inline edits
  const handleQuickUpdate = (opportunityId: number, field: string, value: any) => {
    updateOpportunityMutation.mutate({
      id: opportunityId,
      data: { [field]: value }
    });
  };

  // Show loading state
  if (isLoading) {
    return (
      <div className="sales-container">
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <div>Loading opportunities...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="sales-container">
      {/* Compact Header */}
      <div className="sales-page-header">
        <div className="sales-page-title">
          <h1>Sales Opportunities</h1>
          <p className="sales-page-subtitle">
            Open any opportunity and go to the <strong>Estimate tab</strong> to create or link a formal estimate for that pursuit.
          </p>
        </div>
        <div className="sales-header-actions">
          <div className="sales-view-toggle">
            <button
              className={view === 'table' ? 'active' : ''}
              onClick={() => setView('table')}
            >
              Table
            </button>
            <button
              className={view === 'board' ? 'active' : ''}
              onClick={() => setView('board')}
            >
              Board
            </button>
          </div>
          <button
            className="sales-btn sales-btn-secondary"
            onClick={() => navigate('/sales/projected-revenue')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: 'middle', marginRight: '2px' }}>
              <polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/>
            </svg>
            Revenue Forecast
          </button>
          <button
            className="sales-btn sales-btn-secondary"
            onClick={() => navigate('/projects/labor-forecast')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: 'middle', marginRight: '2px' }}>
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            Labor Forecast
          </button>
          <button className="sales-btn sales-btn-secondary" onClick={() => navigate('/campaigns')}>
            Campaigns
          </button>
          <button className="sales-btn sales-btn-secondary" onClick={() => navigate('/sales/opportunity-search')}>
            Opp Search
          </button>
          <button className="sales-btn sales-btn-secondary" onClick={handleExportPdf}>
            Export
          </button>
          <a
            href="/TITAN_Pursuit_Pipeline_GoNoGo_Guideline.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="sales-btn sales-btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            Go/No-Go Guide
          </a>
          <button className="sales-btn sales-btn-primary" onClick={() => {
            setSelectedOpportunity(null);
            setIsModalOpen(true);
          }}>
            + New
          </button>
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="sales-kpi-grid">
        <div className="sales-kpi-card blue">
          <div className="sales-kpi-label">Pipeline Value</div>
          <div className="sales-kpi-value">{formatCurrency(totalPipeline)}</div>
        </div>
        <div className="sales-kpi-card green">
          <div className="sales-kpi-label">Weighted</div>
          <div className="sales-kpi-value">{formatCurrency(weightedPipeline)}</div>
        </div>
        <div className="sales-kpi-card amber">
          <div className="sales-kpi-label">Active</div>
          <div className="sales-kpi-value">{activeOpportunities}</div>
        </div>
        <div className="sales-kpi-card purple">
          <div className="sales-kpi-label">Win Rate (YTD)</div>
          <div className="sales-kpi-value">{winRate.toFixed(0)}%</div>
        </div>
      </div>

      {/* Charts */}
      <div className="sales-charts-grid">
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">Pipeline Trend</div>
              <div className="sales-chart-subtitle">Monthly pipeline value over time</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 11, fontWeight: 600, color: '#374151' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ display: 'inline-block', width: 20, height: 3, background: '#3b82f6', borderRadius: 2 }} />
                Total Value
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ display: 'inline-block', width: 20, borderTop: '3px dashed #10b981' }} />
                Weighted
              </span>
            </div>
          </div>
          <div className="sales-chart-container">
            <Line data={trendChartData} options={chartOptions} />
          </div>
        </div>
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">By Location</div>
              <div className="sales-chart-subtitle">Pipeline by region</div>
            </div>
          </div>
          <div className="sales-chart-container" style={{ cursor: 'pointer' }}>
            <Bar data={locationBarChartData} options={locationBarChartOptions} />
          </div>
        </div>
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">Stage Funnel</div>
              <div className="sales-chart-subtitle">Opportunities by stage</div>
            </div>
          </div>
          <div className="sales-chart-container">
            <div className="sales-funnel-container">
              {activeStages.map(stage => {
                const stageData = stageDataMap[stage.name] || { count: 0, value: 0, color: stage.color };
                const widthPercent = maxStageValue > 0 ? (stageData.value / maxStageValue) * 100 : 0;

                const isSelected = chartStageFilter === stage.name;
                const isDimmed = !!chartStageFilter && !isSelected;
                return (
                  <div
                    key={stage.id}
                    className="sales-funnel-stage"
                    style={{ cursor: 'pointer', opacity: isDimmed ? 0.3 : 1, transition: 'opacity 0.15s' }}
                    onClick={() => handleStageChartClick(stage.name)}
                  >
                    <div className="sales-funnel-label">{stage.name}</div>
                    <div className="sales-funnel-bar-container">
                      <div
                        className="sales-funnel-bar"
                        style={{
                          width: `${widthPercent}%`,
                          background: stageData.color,
                          outline: isSelected ? `2px solid ${stageData.color}` : 'none',
                          outlineOffset: '2px',
                        }}
                      >
                        {stageData.count}
                      </div>
                    </div>
                    <div className="sales-funnel-value" style={{ color: stageData.color }}>
                      {formatCurrency(stageData.value)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="sales-chart-card">
          <div className="sales-chart-header">
            <div>
              <div className="sales-chart-title">By Market</div>
              <div className="sales-chart-subtitle">Pipeline by sector</div>
            </div>
          </div>
          <div className="sales-chart-container" style={{ cursor: 'pointer' }}>
            <Bar data={marketBarChartData} options={marketBarChartOptions} />
          </div>
        </div>
      </div>

      {/* Board View */}
      {view === 'board' && (
        <div className="sales-pipeline-board">
          {activeStages.map((stage) => {
            const stageInfo = stageDataMap[stage.name] || { opportunities: [], count: 0, value: 0, color: stage.color };
            const displayOpps = stageInfo.opportunities.slice(0, 2).map(mapApiToDisplay);

            return (
              <div key={stage.id} className="sales-pipeline-column">
                <div className="sales-column-header">
                  <div>
                    <div className="sales-column-title" style={{ color: stageInfo.color }}>
                      {stage.name}
                    </div>
                    <div className="sales-column-total">{formatCurrency(stageInfo.value)}</div>
                  </div>
                  <div className="sales-column-count">{stageInfo.count}</div>
                </div>
                {displayOpps.map((opp) => (
                  <div key={opp.id} className="sales-opportunity-card">
                    <div className="sales-opp-name">{opp.name}</div>
                    <div className="sales-opp-value">{formatCurrency(opp.value)}</div>
                    <div className="sales-opp-meta">
                      <span className="sales-opp-date">{opp.date}</span>
                      <div
                        className="sales-opp-avatar"
                        style={{ background: opp.salesperson.color }}
                      >
                        {opp.salesperson.initials}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Table View */}
      {view === 'table' && (
        <div className="sales-table-section" ref={tableSectionRef}>
          <div className="sales-table-header">
            <div className="sales-table-title">
              {chartMarketFilter
                ? `Market: ${chartMarketFilter}`
                : chartStageFilter
                  ? `Stage: ${chartStageFilter}`
                  : chartLocationFilter
                    ? `Location: ${LOCATION_GROUPS.find(g => g.value === chartLocationFilter)?.longLabel || chartLocationFilter}`
                    : myOpportunitiesOnly ? 'My Opportunities' : myTeamOnly ? 'My Team' : 'All Opportunities'}
              {(chartMarketFilter || chartStageFilter || chartLocationFilter) && (
                <button
                  onClick={() => { setChartMarketFilter(null); setChartStageFilter(null); setChartLocationFilter(null); }}
                  style={{
                    marginLeft: '8px',
                    padding: '2px 8px',
                    fontSize: '11px',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    cursor: 'pointer',
                    color: '#64748b',
                    fontWeight: 500,
                    verticalAlign: 'middle',
                  }}
                >
                  × Clear
                </button>
              )}
              <div className="sales-search-box" style={{ marginLeft: '16px' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8"/>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px', lineHeight: 1, color: '#9ca3af', fontSize: '14px', display: 'flex', alignItems: 'center' }}
                    title="Clear search"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
            <div className="sales-table-controls">
              <button
                className={myOpportunitiesOnly ? 'sales-btn sales-btn-primary' : 'sales-btn sales-btn-secondary'}
                onClick={() => { setMyOpportunitiesOnly(!myOpportunitiesOnly); if (!myOpportunitiesOnly) setMyTeamOnly(false); }}
                style={{ padding: '5px 10px', fontSize: '12px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                My Opportunities
              </button>
              <button
                className={myTeamOnly ? 'sales-btn sales-btn-primary' : 'sales-btn sales-btn-secondary'}
                onClick={() => { setMyTeamOnly(!myTeamOnly); if (!myTeamOnly) setMyOpportunitiesOnly(false); }}
                style={{ padding: '5px 10px', fontSize: '12px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '4px' }}
                title="Filter to my team members"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
                My Team
              </button>
              <select
                value={selectedLocationGroup}
                onChange={(e) => setSelectedLocationGroup(e.target.value)}
                style={{
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1px solid #e5e7eb',
                  fontSize: '12px',
                  minWidth: '120px'
                }}
              >
                <option value="">All Groups</option>
                {LOCATION_GROUPS.map((group) => (
                  <option key={group.value} value={group.value}>{group.longLabel}</option>
                ))}
              </select>
              <select
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                style={{
                  padding: '5px 8px',
                  borderRadius: '6px',
                  border: '1px solid #e5e7eb',
                  fontSize: '12px',
                  minWidth: '120px'
                }}
                title="Filter to opportunities assigned to members of the selected team"
              >
                <option value="">All Teams</option>
                {(teamsList || []).map(t => (
                  <option key={t.id} value={String(t.id)}>{t.name}</option>
                ))}
              </select>
              <div className="sales-stage-filter-wrapper" ref={salespersonRef}>
                <button
                  className="sales-stage-filter-btn"
                  onClick={() => { setSalespersonOpen(!salespersonOpen); setSalespersonSearch(''); }}
                >
                  {selectedSalesperson === 'all' ? 'All Salespeople' : selectedSalesperson}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                </button>
                {salespersonOpen && (
                  <div className="sales-stage-filter-dropdown" style={{ minWidth: '180px', left: 0, right: 'auto' }}>
                    <input
                      autoFocus
                      type="text"
                      placeholder="Search..."
                      value={salespersonSearch}
                      onChange={(e) => setSalespersonSearch(e.target.value)}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '5px 8px',
                        fontSize: '12px',
                        border: '1px solid #e5e7eb',
                        borderRadius: '4px',
                        marginBottom: '4px',
                        outline: 'none',
                      }}
                    />
                    <div
                      className="sales-stage-filter-item"
                      onClick={() => { setSelectedSalesperson('all'); setSalespersonOpen(false); setSalespersonSearch(''); }}
                      style={{ fontStyle: 'italic', color: '#6b7280' }}
                    >
                      All Salespeople
                    </div>
                    {salespeople
                      .filter(p => p.toLowerCase().includes(salespersonSearch.toLowerCase()))
                      .map((person) => (
                        <div
                          key={person}
                          className="sales-stage-filter-item"
                          onClick={() => { setSelectedSalesperson(person); setSalespersonOpen(false); setSalespersonSearch(''); }}
                          style={{ fontWeight: selectedSalesperson === person ? 600 : undefined }}
                        >
                          {person}
                        </div>
                      ))
                    }
                  </div>
                )}
              </div>
              <div className="sales-stage-filter-wrapper" ref={stageFilterRef}>
                <button
                  className="sales-stage-filter-btn"
                  onClick={() => setStageFilterOpen(!stageFilterOpen)}
                >
                  Stages {excludedStages.size > 0 ? `(${pipelineStages.length - excludedStages.size}/${pipelineStages.length})` : '(All)'}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                </button>
                {stageFilterOpen && (
                  <div className="sales-stage-filter-dropdown">
                    <div className="sales-stage-filter-actions">
                      <button onClick={() => { setExcludedStages(new Set()); setExcludedAwardedStatuses(new Set()); }}>Select All</button>
                      <button onClick={() => { setExcludedStages(new Set(pipelineStages.map(s => s.name))); setExcludedAwardedStatuses(new Set(AWARDED_SUB_STATUSES.map(s => s.value))); }}>Clear All</button>
                    </div>
                    {pipelineStages.map(stage => (
                      <React.Fragment key={stage.id}>
                        <label className="sales-stage-filter-item">
                          <input
                            type="checkbox"
                            checked={!excludedStages.has(stage.name)}
                            onChange={() => toggleStageFilter(stage.name)}
                          />
                          <span
                            className="sales-stage-filter-dot"
                            style={{ background: stage.color }}
                          />
                          {stage.name}
                        </label>
                        {stage.name === 'Awarded' && !excludedStages.has('Awarded') && (
                          <div style={{ paddingLeft: '20px', borderLeft: '2px solid #e5e7eb', marginLeft: '8px' }}>
                            {AWARDED_SUB_STATUSES.map(sub => (
                              <label key={sub.value || 'not_in_vista'} className="sales-stage-filter-item">
                                <input
                                  type="checkbox"
                                  checked={!excludedAwardedStatuses.has(sub.value)}
                                  onChange={() => toggleAwardedStatusFilter(sub.value)}
                                />
                                <span
                                  className="sales-stage-filter-dot"
                                  style={{ background: sub.color }}
                                />
                                {sub.label}
                              </label>
                            ))}
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          {columnsWereResized && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 16px' }}>
              <button
                onClick={handleResetColumns}
                style={{
                  padding: '4px 10px',
                  fontSize: '0.75rem',
                  color: '#6b7280',
                  background: 'transparent',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Reset Columns
              </button>
            </div>
          )}
          <div className="sales-table-scroll-wrapper">
          <table className="sales-table" ref={salesTableRef}>
            <colgroup>
              {COLUMN_KEYS.map(key => (
                <col key={key} style={getColStyle(key)} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="sales-sortable" onClick={() => handleSort('activity')}>
                  Activity <span className="sales-sort-icon">{sortColumn === 'activity' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('activity', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('name')}>
                  Opportunity <span className="sales-sort-icon">{sortColumn === 'name' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('name', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('dates')}>
                  Start / Finish <span className="sales-sort-icon">{sortColumn === 'dates' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('dates', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('gc')}>
                  General Contractor <span className="sales-sort-icon">{sortColumn === 'gc' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('gc', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('rfpDate')}>
                  RFP Date <span className="sales-sort-icon">{sortColumn === 'rfpDate' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('rfpDate', e)} />
                </th>
                <th>
                  Location
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('location', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('locationGroup')}>
                  Location <span className="sales-sort-icon">{sortColumn === 'locationGroup' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('locationGroup', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('value')}>
                  Value <span className="sales-sort-icon">{sortColumn === 'value' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('value', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('weightedValue')}>
                  Weighted <span className="sales-sort-icon">{sortColumn === 'weightedValue' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('weightedValue', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('stage')}>
                  Stage <span className="sales-sort-icon">{sortColumn === 'stage' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('stage', e)} />
                </th>
                <th className="sales-sortable" onClick={() => handleSort('salesperson')}>
                  Salesperson <span className="sales-sort-icon">{sortColumn === 'salesperson' ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  <div className="col-resize-handle" onMouseDown={(e) => handleResizeStart('salesperson', e)} />
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedOpportunities.map((opp) => {
                const apiOpp = apiOpportunities.find(a => a.id === opp.id);
                const locationGroup = LOCATION_GROUPS.find(g => g.value === apiOpp?.location_group);

                return (
                  <tr
                    key={opp.id}
                    onClick={(e) => {
                      // Don't open modal if clicking on a select element
                      if ((e.target as HTMLElement).tagName === 'SELECT') return;
                      if (apiOpp) {
                        setSelectedOpportunity(apiOpp);
                        setIsModalOpen(true);
                      }
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <td className="sales-date-cell">{new Date(opp.lastActivityAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                    <td>
                      <div className="sales-project-cell">
                        <div className="sales-project-icon" style={{ background: opp.iconGradient }}>
                          {opp.icon}
                        </div>
                        <div className="sales-project-info">
                          <h4>{opp.name}</h4>
                          {opp.company && <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '1px' }}>{opp.company}</div>}
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize: '12px', color: '#374151', whiteSpace: 'nowrap' }}>
                      {(() => {
                        const start = fmtDate(apiOpp?.user_adjusted_start_date || apiOpp?.estimated_start_date);
                        const end = fmtDate(apiOpp?.estimated_end_date);
                        if (!start && !end) return <span style={{ color: '#9ca3af' }}>—</span>;
                        return <>{start || '?'}{end ? <> <span style={{ color: '#9ca3af' }}>→</span> {end}</> : <span style={{ color: '#9ca3af' }}> →</span>}</>;
                      })()}
                    </td>
                    <td style={{ fontSize: '12px', color: '#64748b' }}>{apiOpp?.general_contractor || '-'}</td>
                    <td style={{ fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="date"
                        value={apiOpp?.expected_rfp_date ? String(apiOpp.expected_rfp_date).substring(0, 10) : ''}
                        onChange={(e) => handleQuickUpdate(opp.id, 'expected_rfp_date', e.target.value || null)}
                        style={{
                          border: '1px solid transparent',
                          borderRadius: '4px',
                          background: 'transparent',
                          fontSize: '11px',
                          color: apiOpp?.expected_rfp_date ? '#64748b' : '#9ca3af',
                          cursor: 'pointer',
                          padding: '2px 4px',
                          width: '100%',
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = '#e5e7eb'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'transparent'}
                      />
                    </td>
                    <td style={{ fontSize: '12px', color: '#64748b' }}>{apiOpp?.location || '-'}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        value={apiOpp?.location_group || ''}
                        onChange={(e) => handleQuickUpdate(opp.id, 'location_group', e.target.value || null)}
                        style={{
                          padding: '2px 4px',
                          fontSize: '11px',
                          border: '1px solid transparent',
                          borderRadius: '4px',
                          background: 'transparent',
                          color: locationGroup ? locationGroup.color : '#9ca3af',
                          fontWeight: 600,
                          cursor: 'pointer',
                          outline: 'none'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = '#e5e7eb'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'transparent'}
                      >
                        <option value="">-</option>
                        {LOCATION_GROUPS.map((group) => (
                          <option key={group.value} value={group.value}>{group.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="sales-value-cell">{formatCurrency(opp.value)}</td>
                    <td className="sales-value-cell" style={{ color: '#64748b' }}>
                      {formatCurrency(opp.value * getProbabilityPercent(opp.probability) / 100)}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        value={apiOpp?.stage_id || ''}
                        onChange={(e) => handleQuickUpdate(opp.id, 'stage_id', parseInt(e.target.value))}
                        className={`sales-stage-badge ${opp.stage}`}
                        style={{
                          padding: '3px 8px',
                          fontSize: '11px',
                          border: '1px solid transparent',
                          borderRadius: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          outline: 'none',
                          appearance: 'none',
                          backgroundImage: 'none'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.borderColor = '#cbd5e1'}
                        onMouseLeave={(e) => e.currentTarget.style.borderColor = 'transparent'}
                      >
                        {pipelineStages.map((stage) => (
                          <option key={stage.id} value={stage.id}>{stage.name}</option>
                        ))}
                      </select>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', position: 'relative' }}>
                        <div
                          className="sales-salesperson-avatar"
                          style={{ background: opp.salesperson.color }}
                        >
                          {opp.salesperson.initials}
                        </div>
                        <input
                          list={`employees-${opp.id}`}
                          defaultValue={opp.salesperson.name !== 'Unassigned' ? opp.salesperson.name : ''}
                          onBlur={(e) => {
                            const selectedEmp = employees.find((emp: any) =>
                              `${emp.first_name} ${emp.last_name}` === e.target.value
                            );
                            if (selectedEmp) {
                              handleQuickUpdate(opp.id, 'assigned_to', selectedEmp.id);
                            } else if (e.target.value === '') {
                              handleQuickUpdate(opp.id, 'assigned_to', null);
                            } else if (apiOpp) {
                              // Reset to original value if invalid
                              const currentEmp = employees.find((e: any) => e.id === apiOpp.assigned_to);
                              e.target.value = currentEmp ? `${currentEmp.first_name} ${currentEmp.last_name}` : '';
                            }
                          }}
                          placeholder="Unassigned"
                          style={{
                            padding: '2px 4px',
                            fontSize: '12px',
                            border: '1px solid transparent',
                            borderRadius: '4px',
                            background: 'transparent',
                            cursor: 'pointer',
                            outline: 'none',
                            flex: 1,
                            minWidth: 0,
                            width: '100%'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.borderColor = '#e5e7eb'}
                          onMouseLeave={(e) => e.currentTarget.style.borderColor = 'transparent'}
                          onFocus={(e) => {
                            e.currentTarget.style.borderColor = '#3b82f6';
                            e.currentTarget.select();
                          }}
                        />
                        <datalist id={`employees-${opp.id}`}>
                          <option value="">Unassigned</option>
                          {employees.sort((a: any, b: any) => {
                            const aName = `${a.first_name} ${a.last_name}`;
                            const bName = `${b.first_name} ${b.last_name}`;
                            return aName.localeCompare(bName);
                          }).map((emp: any) => (
                            <option key={emp.id} value={`${emp.first_name} ${emp.last_name}`} />
                          ))}
                        </datalist>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {/* Mobile card list — shown only on small screens via CSS */}
          <div className="sales-mobile-cards">
            {sortedOpportunities.map((opp) => {
              const apiOpp = apiOpportunities.find(a => a.id === opp.id);
              return (
                <div
                  key={opp.id}
                  className="sales-mobile-card"
                  onClick={() => {
                    if (apiOpp) {
                      setSelectedOpportunity(apiOpp);
                      setIsModalOpen(true);
                    }
                  }}
                >
                  <div className="sales-mobile-card-main">
                    <div className="sales-project-icon" style={{ background: opp.iconGradient }}>
                      {opp.icon}
                    </div>
                    <div className="sales-mobile-card-info">
                      <div className="sales-mobile-card-name">{opp.name}</div>
                      {opp.company && <div className="sales-mobile-card-company">{opp.company}</div>}
                      {apiOpp?.general_contractor && (
                        <div className="sales-mobile-card-gc">GC: {apiOpp.general_contractor}</div>
                      )}
                    </div>
                    <div className="sales-mobile-card-right">
                      <div className="sales-mobile-card-value">{formatCurrency(opp.value)}</div>
                      <span className={`sales-stage-badge ${opp.stage}`}>{opp.stageName}</span>
                    </div>
                  </div>
                  <div className="sales-mobile-card-footer">
                    <span>{new Date(opp.lastActivityAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                    {opp.salesperson.name !== 'Unassigned' && <span>{opp.salesperson.name}</span>}
                  </div>
                </div>
              );
            })}
            {sortedOpportunities.length === 0 && (
              <div className="sales-mobile-empty">No opportunities match the current filters.</div>
            )}
          </div>
        </div>
      )}

      {/* Opportunity Modal */}
      {isModalOpen && (
        <OpportunityModal
          opportunity={selectedOpportunity}
          onClose={handleCloseModal}
          onSave={handleSaveOpportunity}
        />
      )}
    </div>
  );
};

export default SalesPipeline;
