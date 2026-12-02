const express = require('express');
const { body, validationResult } = require('express-validator');
const ChangeOrder = require('../models/ChangeOrder');
const Project = require('../models/Project');
const { authenticate, authorize } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');

const router = express.Router();

router.use(authenticate);
router.use(tenantContext);

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

const verifyProjectOwnership = async (req, res, next) => {
  try {
    const projectId = req.params.projectId || req.body.project_id || req.body.projectId;
    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }
    const project = await Project.findByIdAndTenant(projectId, req.tenantId);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    req.project = project;
    next();
  } catch (error) {
    next(error);
  }
};

const verifyCOOwnership = async (req, res, next) => {
  try {
    const co = await ChangeOrder.findById(req.params.id);
    if (!co) return res.status(404).json({ error: 'Change order not found' });
    const project = await Project.findByIdAndTenant(co.project_id, req.tenantId);
    if (!project) return res.status(404).json({ error: 'Change order not found' });
    req.changeOrder = co;
    next();
  } catch (error) {
    next(error);
  }
};

// Get change orders for a project
router.get('/project/:projectId', verifyProjectOwnership, async (req, res, next) => {
  try {
    const filters = { status: req.query.status };
    const changeOrders = await ChangeOrder.findByProject(req.params.projectId, filters);
    res.json(changeOrders);
  } catch (error) {
    next(error);
  }
});

// Get project change order totals
router.get('/project/:projectId/totals', verifyProjectOwnership, async (req, res, next) => {
  try {
    const totals = await ChangeOrder.getProjectTotals(req.params.projectId);
    res.json(totals);
  } catch (error) {
    next(error);
  }
});

// Get single change order
router.get('/:id', verifyCOOwnership, async (req, res, next) => {
  try {
    res.json(req.changeOrder);
  } catch (error) {
    next(error);
  }
});

// Create change order
router.post(
  '/',
  [
    body('project_id').isInt(),
    body('title').trim().notEmpty(),
    body('description').trim().notEmpty(),
  ],
  validate,
  verifyProjectOwnership,
  async (req, res, next) => {
    try {
      const number = await ChangeOrder.getNextNumber(req.body.project_id);
      const changeOrder = await ChangeOrder.create({
        ...req.body,
        number,
        createdBy: req.user.id,
      });
      res.status(201).json(changeOrder);
    } catch (error) {
      next(error);
    }
  }
);

// Update change order (full)
router.put('/:id', verifyCOOwnership, async (req, res, next) => {
  try {
    const changeOrder = await ChangeOrder.update(req.params.id, req.body);
    res.json(changeOrder);
  } catch (error) {
    next(error);
  }
});

// Save wizard step — recalculates totals
router.put('/:id/wizard-step', verifyCOOwnership, async (req, res, next) => {
  try {
    const changeOrder = await ChangeOrder.saveWizardStep(req.params.id, req.body);
    res.json(changeOrder);
  } catch (error) {
    next(error);
  }
});

// Update status (handles all transitions)
router.patch('/:id/status', verifyCOOwnership, async (req, res, next) => {
  try {
    const { status, rejectionReason } = req.body;
    const allowed = ['draft', 'submitted', 'approved', 'revise_resubmit', 'rejected'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    if (['approved', 'rejected', 'revise_resubmit'].includes(status)) {
      if (!['admin', 'manager'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Insufficient permissions' });
      }
    }
    let changeOrder;
    if (status === 'approved') {
      changeOrder = await ChangeOrder.approve(req.params.id, { approvedBy: req.user.id });
    } else if (status === 'rejected') {
      changeOrder = await ChangeOrder.reject(req.params.id, { rejectionReason: rejectionReason || '' });
    } else {
      changeOrder = await ChangeOrder.update(req.params.id, { status });
    }
    res.json(changeOrder);
  } catch (error) {
    next(error);
  }
});

// Delete change order
router.delete('/:id', verifyCOOwnership, async (req, res, next) => {
  try {
    await ChangeOrder.deleteById(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// Legacy routes kept for backward compat
router.post('/:id/submit', verifyCOOwnership, async (req, res, next) => {
  try {
    const changeOrder = await ChangeOrder.update(req.params.id, { status: 'submitted' });
    res.json(changeOrder);
  } catch (error) { next(error); }
});

router.post('/:id/approve', verifyCOOwnership, authorize('admin', 'manager'), async (req, res, next) => {
  try {
    const changeOrder = await ChangeOrder.approve(req.params.id, { approvedBy: req.user.id });
    res.json(changeOrder);
  } catch (error) { next(error); }
});

router.post('/:id/reject', verifyCOOwnership, authorize('admin', 'manager'), async (req, res, next) => {
  try {
    const changeOrder = await ChangeOrder.reject(req.params.id, { rejectionReason: req.body.rejectionReason });
    res.json(changeOrder);
  } catch (error) { next(error); }
});

module.exports = router;
