const pool = require('../config/database');

const opportunities = {
  /**
   * Get all opportunities with stage and assigned user info
   * @param {Object} filters - Optional filters
   * @param {number} tenantId - Tenant ID for isolation
   */
  async findAll(filters = {}, tenantId) {
    const conditions = ['o.tenant_id = $1'];
    const params = [tenantId];
    let paramCount = 2;

    if (filters.stage_id) {
      conditions.push(`o.stage_id = $${paramCount++}`);
      params.push(filters.stage_id);
    }

    if (filters.assigned_to) {
      conditions.push(`o.assigned_to = $${paramCount++}`);
      params.push(filters.assigned_to);
    }

    if (filters.priority) {
      conditions.push(`o.priority = $${paramCount++}`);
      params.push(filters.priority);
    }

    if (filters.search) {
      conditions.push(`(o.title ILIKE $${paramCount} OR o.client_name ILIKE $${paramCount} OR o.client_company ILIKE $${paramCount})`);
      params.push(`%${filters.search}%`);
      paramCount++;
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const query = `
      SELECT
        o.*,
        ps.name as stage_name,
        ps.color as stage_color,
        ps.probability as stage_probability,
        e.first_name || ' ' || e.last_name as assigned_to_name,
        creator.first_name || ' ' || creator.last_name as created_by_name,
        COALESCE(c.name, c.customer_owner) as customer_name,
        COALESCE(gc.name, gc.customer_facility) as gc_customer_name,
        cl.name as facility_location_name,
        (SELECT COUNT(*) FROM opportunity_activities WHERE opportunity_id = o.id) as activity_count,
        (SELECT COUNT(*) FROM opportunity_activities WHERE opportunity_id = o.id AND is_completed = false AND activity_type = 'task') as open_tasks_count
      FROM opportunities o
      LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
      LEFT JOIN employees e ON o.assigned_to = e.id
      LEFT JOIN users creator ON o.created_by = creator.id
      LEFT JOIN customers c ON o.customer_id = c.id
      LEFT JOIN customers gc ON o.gc_customer_id = gc.id
      LEFT JOIN customer_locations cl ON o.facility_location_id = cl.id
      ${whereClause}
      ORDER BY o.last_activity_at DESC
    `;

    const result = await pool.query(query, params);
    return result.rows;
  },

  /**
   * Get opportunities grouped by stage (for Kanban view)
   * @param {number} tenantId - Tenant ID for isolation
   */
  async findByStages(tenantId) {
    const query = `
      WITH opportunity_data AS (
        SELECT
          o.*,
          ps.name as stage_name,
          ps.color as stage_color,
          ps.display_order,
          e.first_name || ' ' || e.last_name as assigned_to_name,
          (SELECT COUNT(*) FROM opportunity_activities WHERE opportunity_id = o.id AND is_completed = false AND activity_type = 'task') as open_tasks_count
        FROM opportunities o
        LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
        LEFT JOIN employees e ON o.assigned_to = e.id
        WHERE o.tenant_id = $1
      )
      SELECT
        ps.id as stage_id,
        ps.name as stage_name,
        ps.color as stage_color,
        ps.display_order,
        ps.probability,
        COALESCE(json_agg(
          json_build_object(
            'id', od.id,
            'title', od.title,
            'client_name', od.client_name,
            'client_company', od.client_company,
            'estimated_value', od.estimated_value,
            'priority', od.priority,
            'assigned_to', od.assigned_to,
            'assigned_to_name', od.assigned_to_name,
            'open_tasks_count', od.open_tasks_count,
            'created_at', od.created_at,
            'last_activity_at', od.last_activity_at
          ) ORDER BY od.last_activity_at DESC
        ) FILTER (WHERE od.id IS NOT NULL), '[]') as opportunities
      FROM pipeline_stages ps
      LEFT JOIN opportunity_data od ON ps.id = od.stage_id
      WHERE ps.is_active = true AND ps.tenant_id = $1
      GROUP BY ps.id, ps.name, ps.color, ps.display_order, ps.probability
      ORDER BY ps.display_order
    `;

    const result = await pool.query(query, [tenantId]);
    return result.rows;
  },

  /**
   * Get single opportunity with full details
   */
  async findById(id) {
    const query = `
      SELECT
        o.*,
        ps.name as stage_name,
        ps.color as stage_color,
        ps.probability as stage_probability,
        e.first_name || ' ' || e.last_name as assigned_to_name,
        e.email as assigned_to_email,
        creator.first_name || ' ' || creator.last_name as created_by_name,
        p.name as converted_project_name,
        COALESCE(c.name, c.customer_facility) as customer_name,
        COALESCE(gc.name, gc.customer_facility) as gc_customer_name,
        cl.name as facility_location_name
      FROM opportunities o
      LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
      LEFT JOIN employees e ON o.assigned_to = e.id
      LEFT JOIN users creator ON o.created_by = creator.id
      LEFT JOIN projects p ON o.converted_to_project_id = p.id
      LEFT JOIN customers c ON o.customer_id = c.id
      LEFT JOIN customers gc ON o.gc_customer_id = gc.id
      LEFT JOIN customer_locations cl ON o.facility_location_id = cl.id
      WHERE o.id = $1
    `;

    const result = await pool.query(query, [id]);
    return result.rows[0];
  },

  /**
   * Get single opportunity with tenant check
   */
  async findByIdAndTenant(id, tenantId) {
    const query = `
      SELECT
        o.*,
        ps.name as stage_name,
        ps.color as stage_color,
        ps.probability as stage_probability,
        e.first_name || ' ' || e.last_name as assigned_to_name,
        e.email as assigned_to_email,
        creator.first_name || ' ' || creator.last_name as created_by_name,
        p.name as converted_project_name,
        COALESCE(c.name, c.customer_facility) as customer_name,
        COALESCE(gc.name, gc.customer_facility) as gc_customer_name,
        cl.name as facility_location_name
      FROM opportunities o
      LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
      LEFT JOIN employees e ON o.assigned_to = e.id
      LEFT JOIN users creator ON o.created_by = creator.id
      LEFT JOIN projects p ON o.converted_to_project_id = p.id
      LEFT JOIN customers c ON o.customer_id = c.id
      LEFT JOIN customers gc ON o.gc_customer_id = gc.id
      LEFT JOIN customer_locations cl ON o.facility_location_id = cl.id
      WHERE o.id = $1 AND o.tenant_id = $2
    `;

    const result = await pool.query(query, [id, tenantId]);
    return result.rows[0];
  },

  /**
   * Count opportunities in a tenant
   */
  async countByTenant(tenantId) {
    const result = await pool.query(
      'SELECT COUNT(*) as count FROM opportunities WHERE tenant_id = $1',
      [tenantId]
    );
    return parseInt(result.rows[0].count, 10);
  },

  /**
   * Create new opportunity
   */
  async create(opportunityData, userId, tenantId) {
    const {
      title, description, estimated_value, estimated_start_date, estimated_duration_days,
      estimated_end_date, expected_rfp_date,
      construction_type, project_type, location, location_group, stage_id, priority, assigned_to, source,
      market, owner, general_contractor, architect, engineer, campaign_id, customer_id, gc_customer_id,
      facility_name, facility_location_id
    } = opportunityData;

    // Use construction_type if provided, otherwise fall back to project_type for backward compatibility
    const typeValue = construction_type || project_type;

    const query = `
      INSERT INTO opportunities (
        title, description, estimated_value, estimated_start_date, estimated_duration_days,
        estimated_end_date, expected_rfp_date,
        construction_type, project_type, location, location_group, stage_id, priority, assigned_to, source,
        market, owner, general_contractor, architect, engineer, campaign_id, customer_id, gc_customer_id,
        facility_name, facility_location_id, created_by, tenant_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
      RETURNING *
    `;

    const result = await pool.query(query, [
      title, description, estimated_value, estimated_start_date, estimated_duration_days,
      estimated_end_date || null, expected_rfp_date || null,
      typeValue, typeValue, location, location_group || null, stage_id, priority, assigned_to, source,
      market, owner, general_contractor, architect, engineer, campaign_id, customer_id || null, gc_customer_id || null,
      facility_name, facility_location_id || null, userId, tenantId
    ]);

    return result.rows[0];
  },

  /**
   * Update opportunity with tenant check
   */
  async update(id, opportunityData, tenantId, userId = null) {
    const {
      title, description, estimated_value, estimated_start_date, estimated_duration_days,
      estimated_end_date, expected_rfp_date,
      construction_type, project_type, location, location_group, stage_id, priority, assigned_to, probability, lost_reason,
      market, owner, general_contractor, architect, engineer, campaign_id, customer_id, gc_customer_id,
      facility_name, facility_location_id, awarded_status, source
    } = opportunityData;

    // Use construction_type if provided, otherwise fall back to project_type for backward compatibility
    const typeValue = construction_type || project_type;

    const query = `
      UPDATE opportunities SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        estimated_value = COALESCE($3, estimated_value),
        estimated_start_date = COALESCE($4, estimated_start_date),
        estimated_duration_days = COALESCE($5, estimated_duration_days),
        estimated_end_date = COALESCE($6, estimated_end_date),
        expected_rfp_date = $7,
        construction_type = COALESCE($8, construction_type),
        project_type = COALESCE($9, project_type),
        location = COALESCE($10, location),
        location_group = COALESCE($11, location_group),
        stage_id = COALESCE($12, stage_id),
        priority = COALESCE($13, priority),
        assigned_to = COALESCE($14, assigned_to),
        probability = COALESCE($15, probability),
        lost_reason = COALESCE($16, lost_reason),
        market = COALESCE($17, market),
        owner = COALESCE($18, owner),
        general_contractor = $19,
        architect = $20,
        engineer = $21,
        campaign_id = $22,
        customer_id = $23,
        gc_customer_id = $24,
        facility_name = $25,
        facility_location_id = $26,
        awarded_status = COALESCE($27, awarded_status),
        updated_by = COALESCE($28, updated_by),
        updated_at = CURRENT_TIMESTAMP,
        last_activity_at = CURRENT_TIMESTAMP,
        source = COALESCE($29, source)
      WHERE id = $30 AND tenant_id = $31
      RETURNING *
    `;

    const result = await pool.query(query, [
      title, description, estimated_value, estimated_start_date, estimated_duration_days,
      estimated_end_date || null, expected_rfp_date || null,
      typeValue, typeValue, location, location_group || null, stage_id, priority, assigned_to, probability, lost_reason,
      market, owner, general_contractor || null, architect || null, engineer || null, campaign_id, customer_id, gc_customer_id,
      facility_name || null, facility_location_id, awarded_status || null, userId, source || null, id, tenantId
    ]);

    return result.rows[0];
  },

  /**
   * Move opportunity to different stage with tenant check
   */
  async updateStage(id, stageId, tenantId, userId = null) {
    const query = `
      UPDATE opportunities
      SET stage_id = $1, updated_by = COALESCE($4, updated_by), updated_at = CURRENT_TIMESTAMP
      WHERE id = $2 AND tenant_id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [stageId, id, tenantId, userId]);
    return result.rows[0];
  },

  /**
   * Convert opportunity to project with tenant check
   */
  async convertToProject(id, projectId, tenantId) {
    const query = `
      UPDATE opportunities
      SET
        converted_to_project_id = $1,
        converted_at = CURRENT_TIMESTAMP,
        stage_id = (SELECT id FROM pipeline_stages WHERE name = 'Won' AND tenant_id = $3 LIMIT 1),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2 AND tenant_id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [projectId, id, tenantId]);
    return result.rows[0];
  },

  /**
   * Mark as lost with tenant check
   */
  async markAsLost(id, reason, tenantId, userId = null) {
    const query = `
      UPDATE opportunities
      SET
        lost_reason = $1,
        stage_id = (SELECT id FROM pipeline_stages WHERE name = 'Lost' AND tenant_id = $3 LIMIT 1),
        updated_by = COALESCE($4, updated_by),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $2 AND tenant_id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [reason, id, tenantId, userId]);
    return result.rows[0];
  },

  /**
   * Delete opportunity with tenant check
   */
  async delete(id, tenantId) {
    const query = 'DELETE FROM opportunities WHERE id = $1 AND tenant_id = $2 RETURNING *';
    const result = await pool.query(query, [id, tenantId]);
    return result.rows[0];
  },

  /**
   * Get pipeline analytics for a tenant
   */
  async getAnalytics(filters = {}, tenantId) {
    const conditions = ['tenant_id = $1'];
    const params = [tenantId];
    let paramCount = 2;

    if (filters.assigned_to) {
      conditions.push(`assigned_to = $${paramCount++}`);
      params.push(filters.assigned_to);
    }

    if (filters.date_from) {
      conditions.push(`created_at >= $${paramCount++}`);
      params.push(filters.date_from);
    }

    if (filters.date_to) {
      conditions.push(`created_at <= $${paramCount++}`);
      params.push(filters.date_to);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const query = `
      SELECT
        COUNT(*) as total_opportunities,
        SUM(estimated_value) as total_pipeline_value,
        SUM(CASE WHEN converted_to_project_id IS NOT NULL THEN estimated_value ELSE 0 END) as won_value,
        SUM(CASE WHEN stage_id = (SELECT id FROM pipeline_stages WHERE name = 'Lost' AND tenant_id = $1 LIMIT 1) THEN estimated_value ELSE 0 END) as lost_value,
        COUNT(CASE WHEN converted_to_project_id IS NOT NULL THEN 1 END) as won_count,
        COUNT(CASE WHEN stage_id = (SELECT id FROM pipeline_stages WHERE name = 'Lost' AND tenant_id = $1 LIMIT 1) THEN 1 END) as lost_count,
        AVG(EXTRACT(DAY FROM (COALESCE(converted_at, CURRENT_TIMESTAMP) - created_at))) as avg_days_to_close
      FROM opportunities
      ${whereClause}
    `;

    const result = await pool.query(query, params);
    return result.rows[0];
  },

  /**
   * Get opportunities by customer ID
   */
  async findByCustomerId(customerId, tenantId) {
    const query = `
      SELECT
        o.*,
        ps.name as stage_name,
        ps.color as stage_color,
        ps.probability as stage_probability,
        e.first_name || ' ' || e.last_name as assigned_to_name,
        creator.first_name || ' ' || creator.last_name as created_by_name
      FROM opportunities o
      LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
      LEFT JOIN employees e ON o.assigned_to = e.id
      LEFT JOIN users creator ON o.created_by = creator.id
      WHERE (o.customer_id = $1 OR o.gc_customer_id = $1) AND o.tenant_id = $2
      ORDER BY o.created_at DESC
    `;

    const result = await pool.query(query, [customerId, tenantId]);
    return result.rows;
  },

  /**
   * Update projection overrides for opportunity revenue grid
   */
  async updateProjectionOverrides(id, overrides, tenantId, userId = null) {
    const sets = [];
    const params = [];
    let paramCount = 1;

    if (overrides.contour_type !== undefined) {
      sets.push(`contour_type = $${paramCount++}`);
      params.push(overrides.contour_type);
    }
    if (overrides.user_adjusted_start_date !== undefined) {
      sets.push(`user_adjusted_start_date = $${paramCount++}`);
      params.push(overrides.user_adjusted_start_date);
    }
    if (overrides.user_adjusted_duration_months !== undefined) {
      sets.push(`user_adjusted_duration_months = $${paramCount++}`);
      params.push(overrides.user_adjusted_duration_months);
    }

    if (sets.length === 0) return null;

    if (userId) {
      sets.push(`updated_by = $${paramCount++}`);
      params.push(userId);
    }
    sets.push('updated_at = CURRENT_TIMESTAMP');

    const query = `
      UPDATE opportunities
      SET ${sets.join(', ')}
      WHERE id = $${paramCount++} AND tenant_id = $${paramCount}
      RETURNING *
    `;
    params.push(id, tenantId);

    const result = await pool.query(query, params);
    return result.rows[0];
  },

  /**
   * Get pipeline trend over time for a tenant.
   * Shows the cumulative active pipeline value at the end of each month
   * (all opportunities created on or before that month, excluding Lost/Passed).
   */
  async getPipelineTrend(months = 7, tenantId) {
    const query = `
      WITH month_series AS (
        SELECT DATE_TRUNC('month', CURRENT_DATE - (gs.n || ' months')::interval) AS month_start
        FROM generate_series(0, $1 - 1) AS gs(n)
      ),
      excluded_stage_ids AS (
        SELECT id FROM pipeline_stages
        WHERE tenant_id = $2 AND name IN ('Lost', 'Passed')
      ),
      active_opps AS (
        SELECT
          DATE_TRUNC('month', created_at) AS created_month,
          COALESCE(estimated_value, 0) AS estimated_value
        FROM opportunities
        WHERE tenant_id = $2
          AND stage_id NOT IN (SELECT id FROM excluded_stage_ids)
      )
      SELECT
        TO_CHAR(ms.month_start, 'Mon') AS month_label,
        EXTRACT(YEAR FROM ms.month_start) AS year,
        EXTRACT(MONTH FROM ms.month_start) AS month_num,
        COALESCE(SUM(ao.estimated_value), 0) AS pipeline_value,
        COUNT(ao.estimated_value) AS opportunity_count
      FROM month_series ms
      LEFT JOIN active_opps ao ON ao.created_month <= ms.month_start
      GROUP BY ms.month_start
      ORDER BY ms.month_start ASC
    `;

    const result = await pool.query(query, [months, tenantId]);
    return result.rows;
  }
};

module.exports = opportunities;
