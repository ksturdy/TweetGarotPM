require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const { setupSocketIO } = require('./socket');
// Version: 2026-01-21 - Fix database crash handler and add startup validation

// Handle uncaught exceptions and unhandled rejections gracefully
process.on('uncaughtException', (err) => {
  console.error('❌ UNCAUGHT EXCEPTION:', err);
  console.error('Stack:', err.stack);
  // Log but don't exit - let the app continue
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ UNHANDLED REJECTION at:', promise, 'reason:', reason);
  // Log but don't exit - let the app continue
});

const cron = require('node-cron');
const config = require('./config');
const errorHandler = require('./middleware/errorHandler');
const { isR2Enabled } = require('./config/r2Client');
const { captureAllSnapshots } = require('./jobs/weeklySnapshots');
const { runScheduledReports } = require('./jobs/scheduledReportRunner');
const { runTradeShowReminders } = require('./jobs/tradeShowReminders');
const { runTradeShowAutoComplete } = require('./jobs/tradeShowAutoComplete');
const { runOpportunityReminders } = require('./jobs/opportunityReminders');
const { runStaleOpportunityStartDate } = require('./jobs/staleOpportunityStartDate');
const { runPhaseProductionSnapshot } = require('./jobs/phaseProductionSnapshot');
const { captureTeamMetricSnapshots } = require('./jobs/teamMetricSnapshots');

// Import routes
const authRoutes = require('./routes/auth');
const securityRoutes = require('./routes/security');
const userRoutes = require('./routes/users');
const projectRoutes = require('./routes/projects');
const rfiRoutes = require('./routes/rfis');
const rfiActionRoutes = require('./routes/rfiActions');
const submittalRoutes = require('./routes/submittals');
const changeOrderRoutes = require('./routes/changeOrders');
const dailyReportRoutes = require('./routes/dailyReports');
const scheduleRoutes = require('./routes/schedule');
const scheduleSegmentRoutes = require('./routes/scheduleSegments');
const phaseScheduleRoutes = require('./routes/phaseSchedule');
const phaseScheduleLinkRoutes = require('./routes/phaseScheduleLinks');
const projectLaborRateRoutes = require('./routes/projectLaborRates');
const stratusRoutes = require('./routes/stratus');
const gcScheduleRoutes = require('./routes/gcSchedules');
const historicalProjectRoutes = require('./routes/historicalProjects');
const customerRoutes = require('./routes/customers');
const chatRoutes = require('./routes/chat');
const companyRoutes = require('./routes/companies');
const contactRoutes = require('./routes/contacts');
const estimateRoutes = require('./routes/estimates');
const departmentRoutes = require('./routes/departments');
const officeLocationRoutes = require('./routes/officeLocations');
const employeeRoutes = require('./routes/employees');
const specificationRoutes = require('./routes/specifications');
const drawingRoutes = require('./routes/drawings');
const drawingMarkupRoutes = require('./routes/drawingMarkups');
const feedbackRoutes = require('./routes/feedback');
const contractReviewRoutes = require('./routes/contractReviews');
const opportunityRoutes = require('./routes/opportunities');
const vendorRoutes = require('./routes/vendors');
const campaignRoutes = require('./routes/campaigns');
const customerAssessmentRoutes = require('./routes/customerAssessments');
const publicRoutes = require('./routes/public');
const tenantRoutes = require('./routes/tenant');
const platformRoutes = require('./routes/platform');
const placesRoutes = require('./routes/places');
const teamRoutes = require('./routes/teams');
const dashboardRoutes = require('./routes/dashboard');
const dashboardLayoutRoutes = require('./routes/dashboardLayout');
const budgetGeneratorRoutes = require('./routes/budgetGenerator');
const budgetRoutes = require('./routes/budgets');
const costControlRoutes = require('./routes/costControl');
const vistaAutoUploadRoutes = require('./routes/vistaAutoUpload');
const vistaDataRoutes = require('./routes/vistaData');
const caseStudyRoutes = require('./routes/caseStudies');
const caseStudyImportRoutes = require('./routes/caseStudyImport');
const caseStudyTemplateRoutes = require('./routes/caseStudyTemplates');
const serviceOfferingRoutes = require('./routes/serviceOfferings');
const employeeResumeRoutes = require('./routes/employeeResumes');
const employeeResumeImportRoutes = require('./routes/employeeResumeImport');
const resumeTemplateRoutes = require('./routes/resumeTemplates');
const proposalTemplateRoutes = require('./routes/proposalTemplates');
const proposalRoutes = require('./routes/proposals');
const weeklyGoalPlanRoutes = require('./routes/weeklyGoalPlans');
const questionnaireRoutes = require('./routes/questionnaire');
const favoritesRoutes = require('./routes/favorites');
const opportunitySearchRoutes = require('./routes/opportunitySearch');
const projectSnapshotRoutes = require('./routes/projectSnapshots');
const projectionNoteRoutes = require('./routes/projectionNotes');
const projectGoalRoutes = require('./routes/projectGoals');
const fieldPurchaseOrderRoutes = require('./routes/fieldPurchaseOrders');
const smFittingOrderRoutes = require('./routes/smFittingOrders');
const pipingFittingOrderRoutes = require('./routes/pipingFittingOrders');
const plumbingFittingOrderRoutes = require('./routes/plumbingFittingOrders');
const sheetMetalFittingOrderRoutes = require('./routes/sheetMetalFittingOrders');
const safetyJsaRoutes = require('./routes/safetyJsa');
const safetyObservationRoutes = require('./routes/safetyObservations');
const safetyVisitRoutes = require('./routes/safetyVisits');
const safetyTeamMemberRoutes = require('./routes/safetyTeamMembers');
const nearMissReportRoutes = require('./routes/nearMissReports');
const sellSheetRoutes = require('./routes/sellSheets');
const sellSheetTemplateRoutes = require('./routes/sellSheetTemplates');
const fieldFavoriteVendorRoutes = require('./routes/fieldFavoriteVendors');
const projectAssignmentRoutes = require('./routes/projectAssignments');
const laborRoutes = require('./routes/labor');
const fieldIssueRoutes = require('./routes/fieldIssues');
const notificationRoutes = require('./routes/notifications');
const takeoffRoutes = require('./routes/takeoffs');
const pipeSpecRoutes = require('./routes/pipeSpecs');
const rateTableRoutes = require('./routes/rateTables');
const pipingServiceRoutes = require('./routes/pipingServices');
const traceoverDocumentRoutes = require('./routes/traceoverDocuments');
const traceoverRunRoutes = require('./routes/traceoverRuns');
const { templateRouter: assemblyTemplateRoutes, instanceRouter: assemblyInstanceRoutes } = require('./routes/assemblyTemplates');
const attachmentRoutes = require('./routes/attachments');
const companyHealthRoutes = require('./routes/companyHealth');
const executiveReportRoutes = require('./routes/executiveReport');
const backlogReportRoutes = require('./routes/backlogReport');
const backlogAnalysisRoutes = require('./routes/backlogAnalysis');
const cashFlowReportRoutes = require('./routes/cashFlowReport');
const buyoutMetricReportRoutes = require('./routes/buyoutMetricReport');
const scheduledReportRoutes = require('./routes/scheduledReports');
const estProductRoutes = require('./routes/estProducts');
const estimateFileRoutes = require('./routes/estimateFiles');
const directMessageRoutes = require('./routes/directMessages');
const customMapLayerRoutes = require('./routes/customMapLayers');
const mapMarketGroupRoutes = require('./routes/mapMarketGroups');
const leadInboxRoutes = require('./routes/leadInbox');
const weeklySalesReportRoutes = require('./routes/weeklySalesReport');
const pmWorkloadReportRoutes = require('./routes/pmWorkloadReport');
const pmReportRoutes = require('./routes/pmReport');
const projectionsReportRoutes = require('./routes/projectionsReport');
const fadeGainReportRoutes = require('./routes/fadeGainReport');
const rolling12ReportRoutes = require('./routes/rolling12Report');
const budget2027ReportRoutes = require('./routes/budget2027Report');
const historicalRevenueReportRoutes = require('./routes/historicalRevenueReport');
const phaseReportRoutes = require('./routes/phaseReport');
const projectCostModelRoutes = require('./routes/projectCostModel');
const costDatabaseRoutes = require('./routes/costDatabase');
const orgChartRoutes = require('./routes/orgCharts');
const tradeShowRoutes = require('./routes/tradeShows');
const projectPhotoRoutes = require('./routes/projectPhotos');
const marketingMediaRoutes = require('./routes/marketingMedia');
const preJobChecklistRoutes = require('./routes/preJobChecklist');
const postJobMeetingRoutes = require('./routes/postJobMeeting');
const itemCommentRoutes = require('./routes/itemComments');
const plumbingDesignRoutes = require('./routes/plumbingDesigns');
const scopeJobMappingRoutes = require('./routes/scopeJobMappings');
const meetingRoutes = require('./routes/meetings');
const weeklyProductionRoutes = require('./routes/weeklyProduction');

const app = express();
const server = http.createServer(app);

// Middleware
app.use(helmet());

// CORS configuration - explicit origins for production
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);

    // Allow all origins in development, specific origins in production
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      'https://titan-frontend-ag1d.onrender.com',
      'https://tweetgarotpm.com',
      'https://www.tweetgarotpm.com',
      'https://titanpm3.com',
      'https://www.titanpm3.com'
    ];

    if (allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
      callback(null, true);
    } else {
      console.warn('CORS blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID', 'X-API-Key'],
  exposedHeaders: ['X-New-Token'],
  maxAge: 86400 // Cache preflight for 24 hours
};

app.use(cors(corsOptions));

// Socket.IO setup
const io = new Server(server, {
  cors: corsOptions,
  path: '/socket.io',
});
setupSocketIO(io);
app.set('io', io);

// Handle preflight requests explicitly for all routes
app.options('*', cors(corsOptions));

app.use(morgan('dev'));
app.use(express.json({ limit: '260mb' }));
app.use(express.urlencoded({ extended: true, limit: '260mb' }));

// Static files for uploads (only when using local storage)
// When R2 is enabled, files are served via presigned URLs from download endpoints
if (!isR2Enabled()) {
  // Allow cross-origin image loads in local dev (Helmet sets same-origin by default,
  // which blocks <img src="http://localhost:3001/..."> from a localhost:3000 page)
  app.use('/uploads', (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });
  app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
  console.log('Using local file storage - serving static files from /uploads');
} else {
  console.log('Using Cloudflare R2 - files served via presigned URLs');
}

// Public routes (no authentication required)
app.use('/api/public', publicRoutes);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/tenant', tenantRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/users', userRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects', projectSnapshotRoutes);
app.use('/api/projects', projectionNoteRoutes);
app.use('/api/projects', itemCommentRoutes);
app.use('/api/projects', projectGoalRoutes);
app.use('/api/rfis', rfiRoutes);
app.use('/api/rfi-actions', rfiActionRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/submittals', submittalRoutes);
app.use('/api/change-orders', changeOrderRoutes);
app.use('/api/daily-reports', dailyReportRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api', scheduleSegmentRoutes);
app.use('/api/phase-schedule', phaseScheduleRoutes);
app.use('/api/weekly-production', weeklyProductionRoutes);
app.use('/api/phase-schedule-links', phaseScheduleLinkRoutes);
app.use('/api/project-labor-rates', projectLaborRateRoutes);
app.use('/api/stratus', stratusRoutes);
app.use('/api/gc-schedules', gcScheduleRoutes);
app.use('/api/historical-projects', historicalProjectRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/contacts', contactRoutes);
app.use('/api/estimates', estimateRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/office-locations', officeLocationRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/specifications', specificationRoutes);
app.use('/api/drawings', drawingRoutes);
app.use('/api/drawings', drawingMarkupRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/contract-reviews', contractReviewRoutes);
app.use('/api/opportunities', opportunityRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/customer-assessments', customerAssessmentRoutes);
app.use('/api/platform', platformRoutes);
app.use('/api/places', placesRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/dashboard-layout', dashboardLayoutRoutes);
app.use('/api/budget-generator', budgetGeneratorRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/cost-control', costControlRoutes);
app.use('/api/vista-auto', vistaAutoUploadRoutes);
app.use('/api/vista', vistaDataRoutes);
app.use('/api/case-studies', caseStudyRoutes);
app.use('/api/case-studies', caseStudyImportRoutes);
app.use('/api/case-study-templates', caseStudyTemplateRoutes);
app.use('/api/service-offerings', serviceOfferingRoutes);
app.use('/api/employee-resumes', employeeResumeImportRoutes);
app.use('/api/employee-resumes', employeeResumeRoutes);
app.use('/api/resume-templates', resumeTemplateRoutes);
app.use('/api/proposal-templates', proposalTemplateRoutes);
app.use('/api/proposals', proposalRoutes);
app.use('/api/weekly-goal-plans', weeklyGoalPlanRoutes);
app.use('/api/questionnaire', questionnaireRoutes);
app.use('/api/favorites', favoritesRoutes);
app.use('/api/opportunity-search', opportunitySearchRoutes);
app.use('/api/field-purchase-orders', fieldPurchaseOrderRoutes);
app.use('/api/sm-fitting-orders', smFittingOrderRoutes);
app.use('/api/piping-fitting-orders', pipingFittingOrderRoutes);
app.use('/api/plumbing-fitting-orders', plumbingFittingOrderRoutes);
app.use('/api/plumbing-designs', plumbingDesignRoutes);
app.use('/api/sheet-metal-fitting-orders', sheetMetalFittingOrderRoutes);
app.use('/api/safety-jsa', safetyJsaRoutes);
app.use('/api/safety-observations', safetyObservationRoutes);
app.use('/api/safety-visits', safetyVisitRoutes);
app.use('/api/safety-team-members', safetyTeamMemberRoutes);
app.use('/api/near-miss-reports', nearMissReportRoutes);
app.use('/api/sell-sheets', sellSheetRoutes);
app.use('/api/sell-sheet-templates', sellSheetTemplateRoutes);
app.use('/api/field-favorite-vendors', fieldFavoriteVendorRoutes);
app.use('/api/project-assignments', projectAssignmentRoutes);
app.use('/api/labor', laborRoutes);
app.use('/api/field-issues', fieldIssueRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/takeoffs', takeoffRoutes);
app.use('/api/takeoffs/:takeoffId/documents', traceoverDocumentRoutes);
app.use('/api/takeoffs/:takeoffId/runs', traceoverRunRoutes);
app.use('/api/takeoffs/:takeoffId/assemblies', assemblyInstanceRoutes);
app.use('/api/assembly-templates', assemblyTemplateRoutes);
app.use('/api/pipe-specs', pipeSpecRoutes);
app.use('/api/rate-tables', rateTableRoutes);
app.use('/api/piping-services', pipingServiceRoutes);
app.use('/api/attachments', attachmentRoutes);
app.use('/api/reports/company-health', companyHealthRoutes);
app.use('/api/executive-report', executiveReportRoutes);
app.use('/api/backlog-report', backlogReportRoutes);
app.use('/api/backlog-analysis', backlogAnalysisRoutes);
app.use('/api/reports/cash-flow', cashFlowReportRoutes);
app.use('/api/reports/buyout-metric', buyoutMetricReportRoutes);
app.use('/api/scheduled-reports', scheduledReportRoutes);
app.use('/api/est-products', estProductRoutes);
app.use('/api/estimate-files', estimateFileRoutes);
app.use('/api/dm', directMessageRoutes);
app.use('/api/custom-map-layers', customMapLayerRoutes);
app.use('/api/map-market-groups', mapMarketGroupRoutes);
app.use('/api/lead-inbox', leadInboxRoutes);
app.use('/api/reports/weekly-sales', weeklySalesReportRoutes);
app.use('/api/reports/pm-workload', pmWorkloadReportRoutes);
app.use('/api/reports/pm-report', pmReportRoutes);
app.use('/api/reports/projections-report', projectionsReportRoutes);
app.use('/api/reports/fade-gain', fadeGainReportRoutes);
app.use('/api/reports/rolling-12', rolling12ReportRoutes);
app.use('/api/reports/budget-2027', budget2027ReportRoutes);
app.use('/api/reports/historical-revenue', historicalRevenueReportRoutes);
app.use('/api/reports/phase-report', phaseReportRoutes);
const projectHealthAnalysisRoutes = require('./routes/projectHealthAnalysis');
app.use('/api/reports/project-health', projectHealthAnalysisRoutes);
app.use('/api/projects', projectCostModelRoutes);
app.use('/api/cost-database', costDatabaseRoutes);
app.use('/api/scope-job-mappings', scopeJobMappingRoutes);
app.use('/api/org-charts', orgChartRoutes);
app.use('/api/trade-shows', tradeShowRoutes);
app.use('/api/project-photos', projectPhotoRoutes);
app.use('/api/marketing-media', marketingMediaRoutes);
app.use('/api/pre-job-checklist', preJobChecklistRoutes);
app.use('/api/post-job-meeting', postJobMeetingRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve static frontend files in production (if they exist)
if (process.env.NODE_ENV === 'production') {
  const frontendBuildPath = path.join(__dirname, '../../frontend/build');
  const frontendIndexPath = path.join(frontendBuildPath, 'index.html');

  if (fs.existsSync(frontendBuildPath) && fs.existsSync(frontendIndexPath)) {
    // Hashed static assets (JS/CSS/media) — cache aggressively (1 year)
    app.use('/static', express.static(path.join(frontendBuildPath, 'static'), {
      maxAge: '1y',
      immutable: true,
    }));

    // All other build files (manifest, icons, etc.) — short cache
    app.use(express.static(frontendBuildPath, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        // Never cache index.html — must always fetch fresh to get latest bundle references
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    }));

    // Handle React routing - serve index.html for all non-API routes
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(frontendIndexPath);
    });
    console.log('Serving frontend build from:', frontendBuildPath);
  } else {
    console.log('Frontend build not found - running as API-only server');
    // Add a root route for API-only mode
    app.get('/', (req, res) => {
      res.json({
        name: 'Tweet Garot PM API',
        version: '1.0.0',
        status: 'running',
        mode: 'API-only',
        docs: '/api/health for health check',
      });
    });
  }
}

// Error handling
app.use(errorHandler);

// 404 handler for API routes only
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Validate critical environment variables on startup
function validateEnvironment() {
  const warnings = [];
  const errors = [];

  // Check database configuration
  if (!process.env.DATABASE_URL && !process.env.DB_PASSWORD) {
    errors.push('Missing database configuration: Set DATABASE_URL or DB_* variables');
  }

  // Check JWT secret in production
  if (config.nodeEnv === 'production' && config.jwt.secret === 'dev-secret-change-in-production') {
    errors.push('JWT_SECRET not set in production - using insecure default!');
  }

  // Warnings for optional features
  if (!process.env.ANTHROPIC_API_KEY) {
    warnings.push('ANTHROPIC_API_KEY not set - AI features will be disabled');
  }

  if (!config.r2.accountId) {
    warnings.push('Cloudflare R2 not configured - using local file storage');
  }

  // Log warnings
  warnings.forEach(warning => console.warn('⚠️', warning));

  // Log errors
  if (errors.length > 0) {
    errors.forEach(error => console.error('❌', error));
    console.error('⚠️ Server starting with configuration errors - some features may not work');
  }

  return { warnings, errors };
}

// Start server
server.listen(config.port, () => {
  console.log(`\n🚀 Server running on port ${config.port} in ${config.nodeEnv} mode\n`);

  const { warnings, errors } = validateEnvironment();

  console.log('📊 Startup validation:');
  console.log(`  ✅ Server started`);
  console.log(`  ${errors.length === 0 ? '✅' : '❌'} Configuration: ${errors.length} errors, ${warnings.length} warnings`);
  console.log(`  ${process.env.DATABASE_URL || process.env.DB_PASSWORD ? '✅' : '❌'} Database configured`);
  console.log(`  ${process.env.ANTHROPIC_API_KEY ? '✅' : '⚠️'} Anthropic API (AI features)`);
  console.log(`  ${config.r2.accountId ? '✅' : '⚠️'} Cloudflare R2 (cloud storage)`);
  console.log(`  ✅ Socket.IO ready (WebSocket + polling)`);

  // Team metric snapshots - check every hour, fire for teams configured for this day+hour ET
  cron.schedule('0 * * * *', () => {
    captureTeamMetricSnapshots().catch(err => {
      console.error('[Cron] Team metric snapshot job failed:', err);
    });
  }, { timezone: 'America/New_York' });
  console.log(`  ✅ Team metric snapshot cron scheduled (hourly)`);

  // Weekly financial snapshots - every Thursday at 6:00 PM ET
  cron.schedule('0 18 * * 4', () => {
    console.log('[Cron] Running weekly financial snapshots...');
    captureAllSnapshots().catch(err => {
      console.error('[Cron] Weekly snapshot job failed:', err);
    });
  }, { timezone: 'America/New_York' });
  console.log(`  ✅ Weekly snapshot cron scheduled (Thursdays 6:00 PM ET)`);

  // Scheduled report delivery - check every 15 minutes
  cron.schedule('*/15 * * * *', () => {
    runScheduledReports().catch(err => {
      console.error('[Cron] Scheduled report runner failed:', err);
    });
  });
  console.log(`  ✅ Scheduled report delivery cron active (every 15 min)`);

  // Trade show to-do reminders - check every 5 minutes
  cron.schedule('*/5 * * * *', () => {
    runTradeShowReminders().catch(err => {
      console.error('[Cron] Trade show reminder job failed:', err);
    });
  });
  console.log(`  ✅ Trade show reminder cron active (every 5 min)`);

  // Stale opportunity start dates - check daily at 8:00 AM ET
  cron.schedule('0 8 * * *', () => {
    runStaleOpportunityStartDate().catch(err => {
      console.error('[Cron] Stale start date job failed:', err);
    });
  }, { timezone: 'America/New_York' });
  console.log(`  ✅ Stale opportunity start date cron scheduled (daily 8:00 AM ET)`);

  // Opportunity follow-up reminders - check every 5 minutes
  cron.schedule('*/5 * * * *', () => {
    runOpportunityReminders().catch(err => {
      console.error('[Cron] Opportunity reminder job failed:', err);
    });
  });
  console.log(`  ✅ Opportunity reminder cron active (every 5 min)`);

  // Auto-complete past trade shows - nightly at 1:00 AM ET
  cron.schedule('0 1 * * *', () => {
    runTradeShowAutoComplete().catch(err => {
      console.error('[Cron] Trade show auto-complete job failed:', err);
    });
  }, { timezone: 'America/New_York' });
  console.log(`  ✅ Trade show auto-complete cron scheduled (nightly 1:00 AM ET)`);

  // Phase production hour snapshot - every Sunday at 11:00 PM ET
  cron.schedule('0 23 * * 0', () => {
    runPhaseProductionSnapshot().catch(err => {
      console.error('[Cron] Phase production snapshot failed:', err);
    });
  }, { timezone: 'America/New_York' });
  console.log(`  ✅ Phase production snapshot cron scheduled (Sundays 11:00 PM ET)`);

  // Stale presence cleanup - every 2 minutes
  const Presence = require('./models/Presence');
  cron.schedule('*/2 * * * *', async () => {
    try {
      const stale = await Presence.markStaleOffline(2);
      if (stale.length > 0) {
        for (const { user_id, tenant_id } of stale) {
          io.to(`tenant:${tenant_id}`).emit('presence:update', {
            userId: user_id, status: 'offline'
          });
        }
      }
    } catch (err) {
      console.error('[Cron] Presence cleanup failed:', err.message);
    }
  });
  console.log(`  ✅ Presence cleanup cron active (every 2 min)\n`);
});


