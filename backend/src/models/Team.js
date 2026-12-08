const db = require('../config/database');

class Team {
  /**
   * Get all teams within a tenant
   */
  static async getAll(tenantId) {
    const result = await db.query(`
      SELECT t.*,
             e.first_name || ' ' || e.last_name as team_lead_name,
             (SELECT COUNT(*) FROM team_members WHERE team_id = t.id) as member_count
      FROM teams t
      LEFT JOIN employees e ON t.team_lead_id = e.id
      WHERE t.tenant_id = $1
      ORDER BY t.name ASC
    `, [tenantId]);
    return result.rows;
  }

  /**
   * Get team by ID with tenant check
   */
  static async getByIdAndTenant(id, tenantId) {
    const result = await db.query(`
      SELECT t.*,
             e.first_name || ' ' || e.last_name as team_lead_name
      FROM teams t
      LEFT JOIN employees e ON t.team_lead_id = e.id
      WHERE t.id = $1 AND t.tenant_id = $2
    `, [id, tenantId]);
    return result.rows[0];
  }

  /**
   * Create a new team
   */
  static async create(data, tenantId) {
    const result = await db.query(`
      INSERT INTO teams (name, description, team_lead_id, color, is_active, tenant_id, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `, [
      data.name,
      data.description || null,
      data.team_lead_id || null,
      data.color || '#3b82f6',
      data.is_active !== false,
      tenantId,
      data.created_by || null
    ]);
    return result.rows[0];
  }

  /**
   * Update a team
   * When team_lead_id changes, also syncs team_members roles.
   */
  static async update(id, data, tenantId) {
    const result = await db.query(`
      UPDATE teams SET
        name = COALESCE($1, name),
        description = $2,
        team_lead_id = $3,
        color = COALESCE($4, color),
        is_active = COALESCE($5, is_active),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $6 AND tenant_id = $7
      RETURNING *
    `, [
      data.name,
      data.description,
      data.team_lead_id,
      data.color,
      data.is_active,
      id,
      tenantId
    ]);

    if (result.rows.length > 0 && data.team_lead_id) {
      // Demote all current leads in team_members
      await db.query(`
        UPDATE team_members SET role = 'member'
        WHERE team_id = $1 AND role = 'lead'
      `, [id]);
      // Promote the new lead (if they're a member)
      await db.query(`
        UPDATE team_members SET role = 'lead'
        WHERE team_id = $1 AND employee_id = $2
      `, [id, data.team_lead_id]);
    } else if (result.rows.length > 0 && !data.team_lead_id) {
      // Lead was cleared — demote all leads in team_members
      await db.query(`
        UPDATE team_members SET role = 'member'
        WHERE team_id = $1 AND role = 'lead'
      `, [id]);
    }

    return result.rows[0];
  }

  /**
   * Delete a team
   */
  static async delete(id, tenantId) {
    const result = await db.query(
      'DELETE FROM teams WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [id, tenantId]
    );
    return result.rows.length > 0;
  }

  /**
   * Count teams in a tenant
   */
  static async countByTenant(tenantId) {
    const result = await db.query(
      'SELECT COUNT(*) as count FROM teams WHERE tenant_id = $1',
      [tenantId]
    );
    return parseInt(result.rows[0].count, 10);
  }

  /**
   * Get team members with employee details
   */
  static async getMembers(teamId, tenantId) {
    const result = await db.query(`
      SELECT tm.*,
             e.first_name, e.last_name, e.email, e.job_title,
             e.department_id, d.name as department_name,
             e.user_id
      FROM team_members tm
      JOIN employees e ON tm.employee_id = e.id
      LEFT JOIN departments d ON e.department_id = d.id
      JOIN teams t ON tm.team_id = t.id
      LEFT JOIN users u ON e.user_id = u.id
      WHERE tm.team_id = $1 AND t.tenant_id = $2
        AND (e.user_id IS NULL OR u.is_active = true)
      ORDER BY tm.role = 'lead' DESC, e.last_name ASC
    `, [teamId, tenantId]);
    return result.rows;
  }

  /**
   * Add member to team
   * When adding with role 'lead', also updates teams.team_lead_id to keep them in sync.
   */
  static async addMember(teamId, employeeId, role = 'member') {
    const result = await db.query(`
      INSERT INTO team_members (team_id, employee_id, role)
      VALUES ($1, $2, $3)
      ON CONFLICT (team_id, employee_id) DO UPDATE SET role = $3
      RETURNING *
    `, [teamId, employeeId, role]);

    if (result.rows.length > 0 && role === 'lead') {
      // Sync teams.team_lead_id
      await db.query('UPDATE teams SET team_lead_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [employeeId, teamId]);
      // Demote any other leads in team_members to 'member'
      await db.query(`
        UPDATE team_members SET role = 'member'
        WHERE team_id = $1 AND employee_id != $2 AND role = 'lead'
      `, [teamId, employeeId]);
    }

    return result.rows[0];
  }

  /**
   * Remove member from team
   */
  static async removeMember(teamId, employeeId) {
    const result = await db.query(
      'DELETE FROM team_members WHERE team_id = $1 AND employee_id = $2 RETURNING id',
      [teamId, employeeId]
    );
    return result.rows.length > 0;
  }

  /**
   * Update member role
   * When setting role to 'lead', also updates teams.team_lead_id to keep them in sync.
   * When demoting a lead, clears team_lead_id if it matches this employee.
   */
  static async updateMemberRole(teamId, employeeId, role) {
    const result = await db.query(`
      UPDATE team_members SET role = $1
      WHERE team_id = $2 AND employee_id = $3
      RETURNING *
    `, [role, teamId, employeeId]);

    if (result.rows.length > 0) {
      if (role === 'lead') {
        // Sync teams.team_lead_id
        await db.query('UPDATE teams SET team_lead_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [employeeId, teamId]);
        // Demote any other leads in team_members to 'member'
        await db.query(`
          UPDATE team_members SET role = 'member'
          WHERE team_id = $1 AND employee_id != $2 AND role = 'lead'
        `, [teamId, employeeId]);
      } else {
        // Demoting from lead — clear team_lead_id if it was this employee
        await db.query(`
          UPDATE teams SET team_lead_id = NULL, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1 AND team_lead_id = $2
        `, [teamId, employeeId]);
      }
    }

    return result.rows[0];
  }

  /**
   * Get all employee IDs from the user's team.
   * Priority: if the user leads a team, "My Team" = only those teams they lead.
   * Fallback: if not a lead, use teams they're a member of.
   * Used for "My Team" filtering on the dashboard.
   */
  static async getMyTeamMemberEmployeeIds(userId, tenantId) {
    // First, get the user's employee_id
    const empResult = await db.query(
      'SELECT id FROM employees WHERE user_id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );

    if (empResult.rows.length === 0) {
      return []; // User has no employee record
    }

    const employeeId = empResult.rows[0].id;

    // Check if user leads any active teams
    const leadsTeams = await db.query(
      'SELECT id FROM teams WHERE team_lead_id = $1 AND tenant_id = $2 AND is_active = true',
      [employeeId, tenantId]
    );

    if (leadsTeams.rows.length > 0) {
      // User leads team(s) — "My Team" = only members of those teams + the lead
      const result = await db.query(`
        SELECT DISTINCT employee_id FROM (
          -- All members of teams where user is the team lead
          SELECT tm.employee_id
          FROM teams t
          JOIN team_members tm ON tm.team_id = t.id
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true

          UNION

          -- The team lead themselves
          SELECT t.team_lead_id as employee_id
          FROM teams t
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true
        ) combined
        WHERE employee_id IS NOT NULL
      `, [employeeId, tenantId]);

      return result.rows.map(r => r.employee_id);
    }

    // Fallback: user doesn't lead any team — use teams they're a member of
    const result = await db.query(`
      SELECT DISTINCT employee_id FROM (
        -- All members of teams where user is a member
        SELECT tm2.employee_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN team_members tm2 ON tm2.team_id = t.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true

        UNION

        -- Team lead of those teams
        SELECT t.team_lead_id as employee_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE employee_id IS NOT NULL
    `, [employeeId, tenantId]);

    return result.rows.map(r => r.employee_id);
  }

  /**
   * Get user IDs for team members of the user's team.
   * Priority: if the user leads a team, use only those teams.
   * Fallback: if not a lead, use teams they're a member of.
   * Uses user_id link, email matching, and name matching as fallbacks.
   */
  static async getMyTeamMemberUserIds(userId, tenantId) {
    // First, get the user's employee_id
    const empResult = await db.query(
      'SELECT id FROM employees WHERE user_id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );

    if (empResult.rows.length === 0) {
      return []; // User has no employee record
    }

    const employeeId = empResult.rows[0].id;

    // Check if user leads any active teams
    const leadsTeams = await db.query(
      'SELECT id FROM teams WHERE team_lead_id = $1 AND tenant_id = $2 AND is_active = true',
      [employeeId, tenantId]
    );

    if (leadsTeams.rows.length > 0) {
      // User leads team(s) — "My Team" = only members of those teams + the lead
      const result = await db.query(`
        SELECT DISTINCT user_id FROM (
          -- Members of teams user leads (via user_id link)
          SELECT e.user_id
          FROM teams t
          JOIN team_members tm ON tm.team_id = t.id
          JOIN employees e ON tm.employee_id = e.id
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND e.user_id IS NOT NULL

          UNION

          -- Members of teams user leads (via email match)
          SELECT u.id as user_id
          FROM teams t
          JOIN team_members tm ON tm.team_id = t.id
          JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
          JOIN users u ON LOWER(e.email) = LOWER(u.email) AND u.tenant_id = $2
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true

          UNION

          -- Members of teams user leads (via name match)
          SELECT u.id as user_id
          FROM teams t
          JOIN team_members tm ON tm.team_id = t.id
          JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
          JOIN users u ON LOWER(e.first_name) = LOWER(u.first_name) AND LOWER(e.last_name) = LOWER(u.last_name) AND u.tenant_id = $2
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true

          UNION

          -- The team lead themselves
          SELECT e.user_id
          FROM teams t
          JOIN employees e ON t.team_lead_id = e.id
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND e.user_id IS NOT NULL
        ) combined
        WHERE user_id IS NOT NULL
      `, [employeeId, tenantId]);

      return result.rows.map(r => r.user_id);
    }

    // Fallback: user doesn't lead any team — use teams they're a member of
    const result = await db.query(`
      SELECT DISTINCT user_id FROM (
        -- All members of teams where user is a member (via user_id link)
        SELECT e.user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN team_members tm2 ON tm2.team_id = t.id
        JOIN employees e ON tm2.employee_id = e.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND e.user_id IS NOT NULL

        UNION

        -- All members via email match
        SELECT u.id as user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN team_members tm2 ON tm2.team_id = t.id
        JOIN employees e ON tm2.employee_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.email) = LOWER(u.email) AND u.tenant_id = $2
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true

        UNION

        -- All members via name match
        SELECT u.id as user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN team_members tm2 ON tm2.team_id = t.id
        JOIN employees e ON tm2.employee_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.first_name) = LOWER(u.first_name) AND LOWER(e.last_name) = LOWER(u.last_name) AND u.tenant_id = $2
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true

        UNION

        -- Team lead of those teams (via user_id link)
        SELECT e.user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN employees e ON t.team_lead_id = e.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND t.team_lead_id IS NOT NULL AND e.user_id IS NOT NULL

        UNION

        -- Team lead via email match
        SELECT u.id as user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.email) = LOWER(u.email) AND u.tenant_id = $2
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND t.team_lead_id IS NOT NULL

        UNION

        -- Team lead via name match
        SELECT u.id as user_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.first_name) = LOWER(u.first_name) AND LOWER(e.last_name) = LOWER(u.last_name) AND u.tenant_id = $2
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE user_id IS NOT NULL
    `, [employeeId, tenantId]);

    return result.rows.map(r => r.user_id);
  }

  /**
   * Get full names for team members of the user's team.
   * Priority: if the user leads a team, use only those teams.
   * Fallback: if not a lead, use teams they're a member of.
   * Used for matching estimates by estimator_name text field.
   */
  static async getMyTeamMemberNames(userId, tenantId) {
    // First, get the user's employee_id
    const empResult = await db.query(
      'SELECT id FROM employees WHERE user_id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );

    if (empResult.rows.length === 0) {
      return []; // User has no employee record
    }

    const employeeId = empResult.rows[0].id;

    // Check if user leads any active teams
    const leadsTeams = await db.query(
      'SELECT id FROM teams WHERE team_lead_id = $1 AND tenant_id = $2 AND is_active = true',
      [employeeId, tenantId]
    );

    if (leadsTeams.rows.length > 0) {
      // User leads team(s) — "My Team" = only members of those teams + the lead
      const result = await db.query(`
        SELECT DISTINCT full_name FROM (
          -- All members of teams where user is the team lead
          SELECT e.first_name || ' ' || e.last_name as full_name
          FROM teams t
          JOIN team_members tm ON tm.team_id = t.id
          JOIN employees e ON tm.employee_id = e.id
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true

          UNION

          -- The team lead themselves
          SELECT e.first_name || ' ' || e.last_name as full_name
          FROM teams t
          JOIN employees e ON t.team_lead_id = e.id
          WHERE t.team_lead_id = $1 AND t.tenant_id = $2 AND t.is_active = true
        ) combined
        WHERE full_name IS NOT NULL
      `, [employeeId, tenantId]);

      return result.rows.map(r => r.full_name);
    }

    // Fallback: user doesn't lead any team — use teams they're a member of
    const result = await db.query(`
      SELECT DISTINCT full_name FROM (
        -- All members of teams where user is a member
        SELECT e.first_name || ' ' || e.last_name as full_name
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN team_members tm2 ON tm2.team_id = t.id
        JOIN employees e ON tm2.employee_id = e.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true

        UNION

        -- Team lead of those teams
        SELECT e.first_name || ' ' || e.last_name as full_name
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        JOIN employees e ON t.team_lead_id = e.id
        WHERE tm.employee_id = $1 AND t.tenant_id = $2 AND t.is_active = true AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE full_name IS NOT NULL
    `, [employeeId, tenantId]);

    return result.rows.map(r => r.full_name);
  }

  /**
   * Get team member user IDs (for filtering related entities)
   * Includes both team members AND the team lead
   * Uses user_id link, email matching, and name matching as fallbacks
   */
  static async getMemberUserIds(teamId, tenantId) {
    const result = await db.query(`
      SELECT DISTINCT user_id FROM (
        -- Team members via user_id link
        SELECT u.id as user_id
        FROM team_members tm
        JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
        JOIN users u ON e.user_id = u.id AND u.tenant_id = $2
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.team_id = $1 AND t.tenant_id = $2

        UNION

        -- Team members via email match
        SELECT u.id as user_id
        FROM team_members tm
        JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.email) = LOWER(u.email) AND u.tenant_id = $2
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.team_id = $1 AND t.tenant_id = $2

        UNION

        -- Team members via name match (handles multiple user accounts with same name)
        SELECT u.id as user_id
        FROM team_members tm
        JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.first_name) = LOWER(u.first_name)
                    AND LOWER(e.last_name) = LOWER(u.last_name)
                    AND u.tenant_id = $2
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.team_id = $1 AND t.tenant_id = $2

        UNION

        -- Team lead via user_id link
        SELECT u.id as user_id
        FROM teams t
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        JOIN users u ON e.user_id = u.id AND u.tenant_id = $2
        WHERE t.id = $1 AND t.tenant_id = $2 AND t.team_lead_id IS NOT NULL

        UNION

        -- Team lead via email match
        SELECT u.id as user_id
        FROM teams t
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.email) = LOWER(u.email) AND u.tenant_id = $2
        WHERE t.id = $1 AND t.tenant_id = $2 AND t.team_lead_id IS NOT NULL

        UNION

        -- Team lead via name match (handles multiple user accounts with same name)
        SELECT u.id as user_id
        FROM teams t
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        JOIN users u ON LOWER(e.first_name) = LOWER(u.first_name)
                    AND LOWER(e.last_name) = LOWER(u.last_name)
                    AND u.tenant_id = $2
        WHERE t.id = $1 AND t.tenant_id = $2 AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE user_id IS NOT NULL
    `, [teamId, tenantId]);
    return result.rows.map(r => r.user_id);
  }

  /**
   * Get team member names (for matching account_manager field)
   * Includes both team members AND the team lead
   */
  static async getMemberNames(teamId, tenantId) {
    const result = await db.query(`
      SELECT DISTINCT full_name FROM (
        -- Team members
        SELECT e.first_name || ' ' || e.last_name as full_name
        FROM team_members tm
        JOIN employees e ON tm.employee_id = e.id AND e.tenant_id = $2
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.team_id = $1 AND t.tenant_id = $2

        UNION

        -- Team lead
        SELECT e.first_name || ' ' || e.last_name as full_name
        FROM teams t
        JOIN employees e ON t.team_lead_id = e.id AND e.tenant_id = $2
        WHERE t.id = $1 AND t.tenant_id = $2 AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE full_name IS NOT NULL
    `, [teamId, tenantId]);
    return result.rows.map(r => r.full_name);
  }

  /**
   * Get team member employee IDs (for filtering opportunities/estimates which reference employees)
   * Includes both team members AND the team lead
   */
  static async getMemberEmployeeIds(teamId, tenantId) {
    const result = await db.query(`
      SELECT DISTINCT employee_id FROM (
        SELECT tm.employee_id
        FROM team_members tm
        JOIN teams t ON tm.team_id = t.id
        WHERE tm.team_id = $1 AND t.tenant_id = $2

        UNION

        SELECT t.team_lead_id as employee_id
        FROM teams t
        WHERE t.id = $1 AND t.tenant_id = $2 AND t.team_lead_id IS NOT NULL
      ) combined
      WHERE employee_id IS NOT NULL
    `, [teamId, tenantId]);
    return result.rows.map(r => r.employee_id);
  }

  /**
   * Get team dashboard metrics
   * @param {string} filter - 'active' (default) or 'all'
   */
  static async getDashboardMetrics(teamId, tenantId, statuses = ['Open']) {
    const employeeIds = await this.getMemberEmployeeIds(teamId, tenantId);
    const memberNames = await this.getMemberNames(teamId, tenantId);

    // Default metrics if no members
    if (employeeIds.length === 0 && memberNames.length === 0) {
      return {
        opportunities: { total: 0, total_value: 0, won: 0, won_value: 0 },
        customers: { total: 0, active: 0 },
        estimates: { total: 0, total_value: 0, pending: 0, won: 0 },
        projects: { total: 0, active: 0, total_value: 0 }
      };
    }

    // activeOnly drives the opp/customer/estimate pipeline filters (unchanged semantics)
    const activeOnly = statuses.length === 1 && statuses[0] === 'Open';

    // Get opportunities metrics (assigned_to references employees)
    // Active = not converted to project (still in pipeline)
    let opportunitiesResult = { rows: [{ total: 0, total_value: 0, won: 0, won_value: 0, weighted_value: 0 }] };
    if (employeeIds.length > 0) {
      const oppFilter = activeOnly
        ? ` AND ps.name NOT IN ('Lost', 'Passed')
            AND NOT (ps.name = 'Awarded' AND o.awarded_status IS NOT NULL AND o.awarded_status IN ('In Progress', 'Completed'))`
        : '';
      opportunitiesResult = await db.query(`
        SELECT
          COUNT(*) as total,
          COALESCE(SUM(o.estimated_value), 0) as total_value,
          COUNT(CASE WHEN o.converted_to_project_id IS NOT NULL THEN 1 END) as won,
          COALESCE(SUM(CASE WHEN o.converted_to_project_id IS NOT NULL THEN o.estimated_value ELSE 0 END), 0) as won_value,
          COALESCE(SUM(o.estimated_value * CASE COALESCE(o.probability, ps.probability)
            WHEN 'High' THEN 0.80
            WHEN 'Medium' THEN 0.40
            WHEN 'Low' THEN 0.15
            ELSE 0
          END), 0) as weighted_value
        FROM opportunities o
        LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
        WHERE o.tenant_id = $1 AND o.assigned_to = ANY($2)${oppFilter}
      `, [tenantId, employeeIds]);
    }

    // Get customers by account_manager
    let customersResult = { rows: [{ total: 0, active: 0 }] };
    if (memberNames.length > 0) {
      const custFilter = activeOnly ? ' AND active_customer = true' : '';
      customersResult = await db.query(`
        SELECT
          COUNT(*) as total,
          COUNT(CASE WHEN active_customer = true THEN 1 END) as active
        FROM customers
        WHERE tenant_id = $1 AND account_manager = ANY($2)${custFilter}
      `, [tenantId, memberNames]);
    }

    // Get estimates metrics (estimator_id references employees)
    let estimatesResult = { rows: [{ total: 0, total_value: 0, pending: 0, won: 0 }] };
    if (employeeIds.length > 0 || memberNames.length > 0) {
      const estFilter = activeOnly ? " AND status IN ('draft', 'pending', 'in_progress')" : '';
      estimatesResult = await db.query(`
        SELECT
          COUNT(*) as total,
          COALESCE(SUM(total_cost), 0) as total_value,
          COUNT(CASE WHEN status IN ('draft', 'pending') THEN 1 END) as pending,
          COUNT(CASE WHEN status = 'won' THEN 1 END) as won
        FROM estimates
        WHERE tenant_id = $1
          AND (
            estimator_id = ANY($2)
            OR estimator_name = ANY($3)
          )${estFilter}
      `, [tenantId, employeeIds.length > 0 ? employeeIds : [0], memberNames.length > 0 ? memberNames : ['']]);
    }

    // Get projects metrics (manager_id references employees)
    let projectsResult = { rows: [{ total: 0, active: 0, total_value: 0, total_backlog: 0, total_gross_margin: 0 }] };
    if (employeeIds.length > 0) {
      projectsResult = await db.query(`
        SELECT
          COUNT(*) as total,
          COUNT(CASE WHEN p.status = 'Open' THEN 1 END) as active,
          COALESCE(SUM(COALESCE(vc.contract_amount, p.contract_value)), 0) as total_value,
          COALESCE(SUM(CASE WHEN vc.id IS NOT NULL THEN COALESCE(vc.backlog, 0) + COALESCE(vc.ipd_amount, 0) ELSE p.backlog END), 0) as total_backlog,
          COALESCE(SUM(COALESCE(vc.gross_profit_dollars, 0)), 0) as total_gross_margin
        FROM projects p
        LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
        WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = ANY($3)
      `, [tenantId, employeeIds, statuses]);
    }

    // Get cash flow metrics for team projects
    let cashFlowResult = { rows: [{ net_cash_position: 0, positive_count: 0, total_count: 0, total_open_receivables: 0 }] };
    if (employeeIds.length > 0) {
      cashFlowResult = await db.query(`
        SELECT
          COALESCE(SUM(vc.cash_flow), 0) as net_cash_position,
          COUNT(CASE WHEN vc.cash_flow > 0 THEN 1 END) as positive_count,
          COUNT(CASE WHEN vc.cash_flow IS NOT NULL THEN 1 END) as total_count,
          COALESCE(SUM(vc.open_receivables), 0) as total_open_receivables
        FROM projects p
        LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
        WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = ANY($3)
          AND (vc.bill_method IS NULL OR vc.bill_method = ''
               OR UPPER(TRIM(vc.bill_method)) NOT IN ('T & M', 'T&M'))
      `, [tenantId, employeeIds, statuses]);
    }

    // Get buyout metrics for team projects (cost types 3=Subcontracts, 5=MEP Equipment, >= 10% complete)
    let buyoutResult = { rows: [{ total_buyout_remaining: 0, total_committed: 0, total_est_cost: 0, project_count: 0 }] };
    if (employeeIds.length > 0) {
      buyoutResult = await db.query(`
        SELECT
          COALESCE(SUM(agg.projected_cost - agg.committed_cost - agg.jtd_cost), 0) as total_buyout_remaining,
          COALESCE(SUM(agg.committed_cost), 0) as total_committed,
          COALESCE(SUM(agg.est_cost), 0) as total_est_cost,
          COUNT(*) as project_count
        FROM (
          SELECT
            p.id,
            COALESCE(SUM(pc.est_cost), 0) as est_cost,
            COALESCE(SUM(pc.jtd_cost), 0) as jtd_cost,
            COALESCE(SUM(pc.committed_cost), 0) as committed_cost,
            COALESCE(SUM(pc.projected_cost), 0) as projected_cost
          FROM projects p
          JOIN vp_phase_codes pc ON pc.linked_project_id = p.id AND pc.cost_type = ANY(ARRAY[3, 5])
          WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = ANY($3)
            AND EXISTS (
              SELECT 1 FROM vp_contracts vc
              WHERE vc.linked_project_id = p.id
                AND vc.projected_cost > 0
                AND (vc.actual_cost / vc.projected_cost) >= 0.10
            )
          GROUP BY p.id
          HAVING COALESCE(SUM(pc.est_cost), 0) != 0
              OR COALESCE(SUM(pc.jtd_cost), 0) != 0
              OR COALESCE(SUM(pc.committed_cost), 0) != 0
              OR COALESCE(SUM(pc.projected_cost), 0) != 0
        ) agg
      `, [tenantId, employeeIds, statuses]);
    }

    return {
      opportunities: opportunitiesResult.rows[0],
      customers: customersResult.rows[0],
      estimates: estimatesResult.rows[0],
      projects: projectsResult.rows[0],
      cashFlow: cashFlowResult.rows[0],
      buyout: buyoutResult.rows[0]
    };
  }

  /**
   * Get team's opportunities
   * @param {string} filter - 'active' (default) or 'all'
   */
  static async getOpportunities(teamId, tenantId, filter = 'active', limit = 200) {
    const employeeIds = await this.getMemberEmployeeIds(teamId, tenantId);
    if (employeeIds.length === 0) return [];

    const activeFilter = filter === 'active'
      ? ` AND ps.name NOT IN ('Lost', 'Passed')
          AND NOT (ps.name = 'Awarded' AND o.awarded_status IS NOT NULL AND o.awarded_status IN ('In Progress', 'Completed'))`
      : '';
    const result = await db.query(`
      SELECT o.*,
             ps.name as stage_name, ps.color as stage_color,
             e.first_name || ' ' || e.last_name as assigned_to_name,
             COALESCE(c.name, c.customer_owner) as customer_name,
             cl.name as facility_location_name
      FROM opportunities o
      LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
      LEFT JOIN employees e ON o.assigned_to = e.id
      LEFT JOIN customers c ON o.customer_id = c.id
      LEFT JOIN customer_locations cl ON o.facility_location_id = cl.id
      WHERE o.tenant_id = $1 AND o.assigned_to = ANY($2)${activeFilter}
      ORDER BY o.last_activity_at DESC NULLS LAST, o.created_at DESC
      LIMIT $3
    `, [tenantId, employeeIds, limit]);
    return result.rows;
  }

  /**
   * Get team's customers
   * @param {string} filter - 'active' (default) or 'all'
   */
  static async getCustomers(teamId, tenantId, filter = 'active', limit = 200) {
    const memberNames = await this.getMemberNames(teamId, tenantId);
    if (memberNames.length === 0) return [];

    const activeFilter = filter === 'active' ? ' AND active_customer = true' : '';
    const result = await db.query(`
      SELECT * FROM customers
      WHERE tenant_id = $1 AND account_manager = ANY($2)${activeFilter}
      ORDER BY customer_facility ASC
      LIMIT $3
    `, [tenantId, memberNames, limit]);
    return result.rows;
  }

  /**
   * Get team's estimates
   * Matches by both estimator_id (employee ID) AND estimator_name (text field)
   * @param {string} filter - 'active' (default) or 'all'
   */
  static async getEstimates(teamId, tenantId, filter = 'active', limit = 200) {
    const employeeIds = await this.getMemberEmployeeIds(teamId, tenantId);
    const memberNames = await this.getMemberNames(teamId, tenantId);

    if (employeeIds.length === 0 && memberNames.length === 0) return [];

    const activeFilter = filter === 'active' ? " AND e.status IN ('draft', 'pending', 'in_progress')" : '';
    const result = await db.query(`
      SELECT DISTINCT e.*,
             COALESCE(e.estimator_name, emp.first_name || ' ' || emp.last_name) as estimator_full_name
      FROM estimates e
      LEFT JOIN employees emp ON e.estimator_id = emp.id
      WHERE e.tenant_id = $1
        AND (
          e.estimator_id = ANY($2)
          OR e.estimator_name = ANY($3)
        )${activeFilter}
      ORDER BY e.created_at DESC
      LIMIT $4
    `, [tenantId, employeeIds.length > 0 ? employeeIds : [0], memberNames.length > 0 ? memberNames : [''], limit]);
    return result.rows;
  }

  /**
   * Get team's projects (manager_id references employees)
   * @param {string} filter - 'active' (default) or 'all'
   */
  static async getProjects(teamId, tenantId, filter = 'active', limit = 500) {
    const employeeIds = await this.getMemberEmployeeIds(teamId, tenantId);
    if (employeeIds.length === 0) return [];

    const activeFilter = filter === 'active' ? " AND p.status = 'Open'" : '';
    const result = await db.query(`
      SELECT p.*,
             e.first_name || ' ' || e.last_name as manager_name,
             d.name as department_name,
             d.department_number,
             COALESCE(c.name, c.customer_owner, p.client) as customer_name,
             COALESCE(oc.name, oc.customer_owner) as owner_name,
             COALESCE(vc.contract_amount, p.contract_value) as contract_value,
             COALESCE(vc.gross_profit_percent, p.gross_margin_percent) as gross_margin_percent,
             CASE WHEN vc.id IS NOT NULL THEN COALESCE(vc.backlog, 0) + COALESCE(vc.ipd_amount, 0) ELSE p.backlog END as backlog,
             vc.actual_cost,
             CASE WHEN vc.projected_cost > 0 THEN (vc.actual_cost / vc.projected_cost) ELSE NULL END as percent_complete
      FROM projects p
      LEFT JOIN employees e ON p.manager_id = e.id
      LEFT JOIN departments d ON p.department_id = d.id
      LEFT JOIN customers c ON p.customer_id = c.id
      LEFT JOIN customers oc ON p.owner_customer_id = oc.id
      LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
      WHERE p.tenant_id = $1 AND p.manager_id = ANY($2)${activeFilter}
      ORDER BY p.created_at DESC
      LIMIT $3
    `, [tenantId, employeeIds, limit]);
    return result.rows;
  }

  // ── Metric Configs ──────────────────────────────────────────────────────────

  static async getMetricConfigs(teamId, tenantId) {
    const result = await db.query(`
      SELECT tmc.*,
             u.first_name || ' ' || u.last_name as member_name,
             t.name as member_team_name,
             ou.first_name || ' ' || ou.last_name as owner_name
      FROM team_metric_configs tmc
      LEFT JOIN users u ON tmc.member_user_id = u.id
      LEFT JOIN teams t ON tmc.member_team_id = t.id
      LEFT JOIN users ou ON tmc.owner_user_id = ou.id
      WHERE tmc.team_id = $1 AND tmc.tenant_id = $2
      ORDER BY tmc.display_order ASC, tmc.id ASC
    `, [teamId, tenantId]);
    return result.rows;
  }

  static async addMetricConfig(teamId, tenantId, data) {
    const { member_user_id, member_team_id, metric_key, label, display_order, lower_is_better } = data;
    const uid = member_user_id || null;
    const tid = member_team_id || null;
    const lib = lower_is_better === true;

    // Manual upsert using IS NOT DISTINCT FROM to handle NULLs correctly
    const existing = await db.query(`
      SELECT id FROM team_metric_configs
      WHERE team_id = $1 AND tenant_id = $2 AND metric_key = $3
        AND (member_user_id IS NOT DISTINCT FROM $4)
        AND (member_team_id IS NOT DISTINCT FROM $5)
    `, [teamId, tenantId, metric_key, uid, tid]);

    if (existing.rows.length > 0) {
      const r = await db.query(`
        UPDATE team_metric_configs
        SET label = $1, display_order = $2, lower_is_better = $3
        WHERE id = $4
        RETURNING *
      `, [label, display_order || 0, lib, existing.rows[0].id]);
      return r.rows[0];
    }

    const r = await db.query(`
      INSERT INTO team_metric_configs
        (team_id, tenant_id, member_user_id, member_team_id, metric_key, label, display_order, lower_is_better)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [teamId, tenantId, uid, tid, metric_key, label, display_order || 0, lib]);
    return r.rows[0];
  }

  static async deleteMetricConfig(teamId, tenantId, configId) {
    await db.query(`
      DELETE FROM team_metric_configs
      WHERE id = $1 AND team_id = $2 AND tenant_id = $3
    `, [configId, teamId, tenantId]);
  }

  static async reorderMetricConfigs(teamId, tenantId, orderedIds) {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.query(`
        UPDATE team_metric_configs SET display_order = $1
        WHERE id = $2 AND team_id = $3 AND tenant_id = $4
      `, [i, orderedIds[i], teamId, tenantId]);
    }
  }

  static async updateMetricConfig(teamId, tenantId, configId, data) {
    const fields = [];
    const values = [];
    if ('goal' in data) { fields.push(`goal = $${fields.length + 1}`); values.push(data.goal ?? null); }
    if ('lower_is_better' in data) { fields.push(`lower_is_better = $${fields.length + 1}`); values.push(!!data.lower_is_better); }
    if ('label' in data) { fields.push(`label = $${fields.length + 1}`); values.push(data.label); }
    if ('member_user_id' in data) { fields.push(`member_user_id = $${fields.length + 1}`); values.push(data.member_user_id ?? null); }
    if ('member_team_id' in data) { fields.push(`member_team_id = $${fields.length + 1}`); values.push(data.member_team_id ?? null); }
    if ('owner_user_id' in data) { fields.push(`owner_user_id = $${fields.length + 1}`); values.push(data.owner_user_id ?? null); }
    if (fields.length === 0) return null;
    values.push(configId, teamId, tenantId);
    const result = await db.query(`
      UPDATE team_metric_configs SET ${fields.join(', ')}
      WHERE id = $${values.length - 2} AND team_id = $${values.length - 1} AND tenant_id = $${values.length}
      RETURNING *
    `, values);
    return result.rows[0];
  }

  // ── Snapshot Settings ────────────────────────────────────────────────────────

  static async getSnapshotSettings(teamId, tenantId) {
    const r = await db.query(`
      SELECT * FROM team_metric_settings WHERE team_id = $1 AND tenant_id = $2
    `, [teamId, tenantId]);
    return r.rows[0] || { team_id: teamId, snapshot_day_of_week: 0, snapshot_hour: 22 };
  }

  static async upsertSnapshotSettings(teamId, tenantId, { snapshot_day_of_week, snapshot_hour }) {
    const r = await db.query(`
      INSERT INTO team_metric_settings (team_id, tenant_id, snapshot_day_of_week, snapshot_hour, updated_at)
      VALUES ($1, $2, $3, $4, NOW())
      ON CONFLICT (team_id) DO UPDATE
        SET snapshot_day_of_week = EXCLUDED.snapshot_day_of_week,
            snapshot_hour = EXCLUDED.snapshot_hour,
            updated_at = NOW()
      RETURNING *
    `, [teamId, tenantId, snapshot_day_of_week, snapshot_hour]);
    return r.rows[0];
  }

  // ── Metric Snapshots ─────────────────────────────────────────────────────────

  static async getMetricSnapshots(teamId, tenantId, weeks = 12) {
    const result = await db.query(`
      SELECT member_user_id, member_team_id, metric_key, week_start::text as week_start, value
      FROM team_metric_snapshots
      WHERE team_id = $1 AND tenant_id = $2
        AND week_start >= (
          DATE_TRUNC('week', NOW()) - ((${weeks} - 1) * INTERVAL '1 week')
        )::DATE
      ORDER BY week_start ASC
    `, [teamId, tenantId]);
    return result.rows;
  }

  static async captureMetricSnapshot(teamId, tenantId) {
    const configs = await this.getMetricConfigs(teamId, tenantId);
    if (configs.length === 0) return [];

    const weekStart = await db.query(`SELECT DATE_TRUNC('week', NOW())::DATE as ws`);
    const ws = weekStart.rows[0].ws;

    // Gather unique scopes to avoid redundant DB queries
    const scopeMap = new Map();
    for (const c of configs) {
      const key = `${c.member_user_id ?? 'null'}_${c.member_team_id ?? 'null'}`;
      if (!scopeMap.has(key)) {
        scopeMap.set(key, { member_user_id: c.member_user_id, member_team_id: c.member_team_id });
      }
    }

    const metricsByScope = {};
    for (const [key, scope] of scopeMap) {
      metricsByScope[key] = await this._computeCurrentMetrics(teamId, tenantId, scope.member_user_id, scope.member_team_id);
    }

    const saved = [];
    for (const config of configs) {
      const scopeKey = `${config.member_user_id ?? 'null'}_${config.member_team_id ?? 'null'}`;
      const metrics = metricsByScope[scopeKey];
      const value = this._extractMetricValue(metrics, config.metric_key);
      if (value === null) continue;

      // Manual upsert using IS NOT DISTINCT FROM
      const existing = await db.query(`
        SELECT id FROM team_metric_snapshots
        WHERE team_id = $1 AND metric_key = $2 AND week_start = $3
          AND (member_user_id IS NOT DISTINCT FROM $4)
          AND (member_team_id IS NOT DISTINCT FROM $5)
      `, [teamId, config.metric_key, ws, config.member_user_id, config.member_team_id]);

      let r;
      if (existing.rows.length > 0) {
        r = await db.query(`
          UPDATE team_metric_snapshots SET value = $1, updated_at = NOW()
          WHERE id = $2 RETURNING *
        `, [value, existing.rows[0].id]);
      } else {
        r = await db.query(`
          INSERT INTO team_metric_snapshots
            (team_id, tenant_id, member_user_id, member_team_id, metric_key, week_start, value)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING *
        `, [teamId, tenantId, config.member_user_id, config.member_team_id, config.metric_key, ws, value]);
      }
      saved.push(r.rows[0]);
    }
    return saved;
  }

  static async _computeSwagAmount(teamId, tenantId, employeeIds) {
    if (!employeeIds || employeeIds.length === 0) return { amount: null, pct: null, rolling12Backlog: null };

    const VistaData = require('./VistaData');
    const { buildRevenueProjections, getDurationForValue } = require('../utils/forecastProjections');
    const { getContourMultipliers } = require('../utils/phaseScheduleContours');

    const today      = new Date();
    const nowMonth   = new Date(today.getFullYear(), today.getMonth(), 1);
    const currentYear = today.getFullYear();
    const rolling12End = new Date(today);
    rolling12End.setFullYear(rolling12End.getFullYear() + 1);
    const r12EndMonth = new Date(rolling12End.getFullYear(), rolling12End.getMonth(), 1);

    // ── Rolling 12 Backlog via Vista projection engine ────────────────────────
    const teamContractRes = await db.query(`
      SELECT DISTINCT vc.contract_number
      FROM vp_contracts vc
      JOIN vp_employees ve
        ON ve.employee_number = NULLIF(vc.employee_number, '')::integer
        AND ve.linked_employee_id IS NOT NULL
      JOIN team_members tm ON tm.employee_id = ve.linked_employee_id
      WHERE vc.tenant_id = $1 AND tm.team_id = $2
    `, [tenantId, teamId]);
    const teamContractNumbers = new Set(teamContractRes.rows.map(r => r.contract_number));

    const allContracts = await VistaData.getAllContracts({}, tenantId);
    const teamContracts = allContracts.filter(c => teamContractNumbers.has(c.contract_number));
    const { projections: revenueProjections } = buildRevenueProjections(teamContracts, { status: 'all' }, {});

    let rolling12Backlog = 0;
    for (const proj of revenueProjections) {
      for (const [key, revenue] of proj.monthlyRevenue) {
        if (key.length !== 7) continue;
        const y = parseInt(key.slice(0, 4));
        const m = parseInt(key.slice(5, 7));
        const monthDate = new Date(y, m - 1, 1);
        if (monthDate >= nowMonth && monthDate < r12EndMonth) rolling12Backlog += revenue;
      }
    }

    // ── Rolling 12 Awarded via opportunity distribution ───────────────────────
    function oppMonthOffset(dateStr) {
      if (!dateStr) return null;
      const s = typeof dateStr === 'string' ? dateStr : new Date(dateStr).toISOString().slice(0, 10);
      const d = new Date(s.slice(0, 10) + 'T12:00:00');
      if (isNaN(d.getTime())) return null;
      return (d.getFullYear() - today.getFullYear()) * 12 + (d.getMonth() - today.getMonth());
    }

    const oppsRes = await db.query(`
      SELECT o.estimated_value, o.estimated_start_date, o.estimated_end_date,
             o.estimated_duration_days, o.user_adjusted_start_date,
             o.user_adjusted_duration_months, o.contour_type
      FROM opportunities o
      JOIN pipeline_stages ps ON o.stage_id = ps.id
      WHERE o.tenant_id = $1 AND ps.name = 'Awarded' AND o.awarded_status IS NULL
        AND o.assigned_to = ANY($2)
    `, [tenantId, employeeIds]);

    let rolling12Awarded = 0;
    for (const opp of oppsRes.rows) {
      const value = Number(opp.estimated_value || 0);
      if (value <= 0) continue;
      const startOff = Math.max(0,
        oppMonthOffset(opp.user_adjusted_start_date) ?? oppMonthOffset(opp.estimated_start_date) ?? 0
      );
      let duration;
      if (opp.user_adjusted_duration_months) {
        duration = Math.max(1, Number(opp.user_adjusted_duration_months));
      } else if (opp.estimated_end_date) {
        const endOff = oppMonthOffset(opp.estimated_end_date);
        duration = endOff != null ? Math.max(1, endOff - startOff) : getDurationForValue(value);
      } else if (opp.estimated_duration_days) {
        duration = Math.max(1, Math.round(Number(opp.estimated_duration_days) / 30));
      } else {
        duration = getDurationForValue(value);
      }
      const multipliers = getContourMultipliers(duration, opp.contour_type || 'flat');
      const baseMonthly = value / duration;
      for (let i = 0; i < duration; i++) {
        const monthDate = new Date(nowMonth.getFullYear(), nowMonth.getMonth() + startOff + i, 1);
        if (monthDate >= nowMonth && monthDate < r12EndMonth) rolling12Awarded += baseMonthly * multipliers[i];
      }
    }

    // ── Annual goals & rolling 12 goal ────────────────────────────────────────
    const goalsRes = await db.query(`
      SELECT year, revenue_goal FROM team_annual_goals
      WHERE team_id = $1 AND tenant_id = $2 AND year IN ($3, $4)
    `, [teamId, tenantId, currentYear, currentYear + 1]);

    const goalsByYear = {};
    for (const r of goalsRes.rows) goalsByYear[r.year] = r.revenue_goal !== null ? Number(r.revenue_goal) : null;

    const yearEnd   = new Date(currentYear, 11, 31);
    const daysRemCY = Math.max(0, Math.round((yearEnd - today) / 86400000));
    const daysInNY  = Math.max(0, Math.round((rolling12End - new Date(currentYear + 1, 0, 1)) / 86400000));

    const cyGoal = goalsByYear[currentYear]     ?? null;
    const nyGoal = goalsByYear[currentYear + 1] ?? null;
    let rolling12Goal = null;
    if (cyGoal !== null && nyGoal !== null) {
      rolling12Goal = Math.round((daysRemCY / 365) * cyGoal + (daysInNY / 365) * nyGoal);
    } else if (cyGoal !== null) {
      rolling12Goal = Math.round((daysRemCY / 365) * cyGoal);
    }

    const amount = rolling12Goal !== null ? rolling12Goal - rolling12Backlog - rolling12Awarded : null;
    const pct    = rolling12Goal !== null && rolling12Goal > 0 ? (amount / rolling12Goal) * 100 : null;
    return { amount, pct, rolling12Backlog };
  }

  static async _computeBacklog6mo(tenantId, managerIds) {
    if (managerIds && managerIds.length === 0) return 0;
    const { calcBacklogSnapshot } = require('../utils/backlogFitCalculator');
    const VistaData = require('./VistaData');

    const managerFilter = managerIds ? ` AND p.manager_id = ANY($2::int[])` : '';
    const qParams = managerIds ? [tenantId, managerIds] : [tenantId];

    const [contracts, overrideRows, backlogResult, projectIdsResult] = await Promise.all([
      VistaData.getAllContracts({ status: '' }, tenantId),
      db.query(
        `SELECT vc.id AS contract_id, p.override_gm_percent
         FROM projects p
         JOIN vp_contracts vc ON vc.linked_project_id = p.id
         WHERE p.tenant_id = $1 AND p.override_gm_percent IS NOT NULL${managerFilter}`,
        qParams
      ),
      db.query(`
        SELECT COALESCE(SUM(
          CASE WHEN vc.id IS NOT NULL
            THEN COALESCE(vc.backlog, 0) + COALESCE(vc.ipd_amount, 0)
            ELSE p.backlog
          END
        ), 0)::numeric AS total_backlog
        FROM projects p
        LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
        WHERE p.tenant_id = $1
          AND (CASE WHEN vc.id IS NOT NULL
               THEN COALESCE(vc.backlog, 0) + COALESCE(vc.ipd_amount, 0)
               ELSE p.backlog END) > 0
          AND p.status NOT IN ('completed', 'cancelled', 'Hard-Closed')${managerFilter}
      `, qParams),
      managerIds
        ? db.query(
            `SELECT id FROM projects WHERE tenant_id = $1 AND manager_id = ANY($2::int[]) AND status NOT IN ('completed', 'cancelled', 'Hard-Closed')`,
            [tenantId, managerIds]
          )
        : Promise.resolve(null),
    ]);

    const overrideMap = {};
    for (const r of overrideRows.rows) overrideMap[r.contract_id] = parseFloat(r.override_gm_percent);

    let scopedContracts = contracts;
    if (projectIdsResult) {
      const scopedIds = new Set(projectIdsResult.rows.map(r => r.id));
      scopedContracts = contracts.filter(c => c.linked_project_id != null && scopedIds.has(c.linked_project_id));
    }

    const snapshot = calcBacklogSnapshot(scopedContracts, overrideMap);
    const totalBacklog = parseFloat(backlogResult.rows[0]?.total_backlog) || 0;
    const nonVpBacklog = Math.max(0, totalBacklog - scopedContracts.reduce((s, c) => {
      const st = (c.status || '').toLowerCase();
      return (!st.includes('open') && !st.includes('soft')) ? s : s + (parseFloat(c.backlog) || 0);
    }, 0));

    return {
      backlog6mo:  snapshot.backlog_6mo  + nonVpBacklog,
      backlog12mo: snapshot.backlog_12mo + nonVpBacklog,
    };
  }

  static _extractMetricValue(metrics, key) {
    if (!metrics) return null;
    const map = {
      opportunities:      () => Number(metrics.opportunities?.total ?? 0),
      opp_value:          () => Number(metrics.opportunities?.total_value ?? 0),
      opp_weighted_value: () => Number(metrics.opportunities?.weighted_value ?? 0),
      projects:           () => Number(metrics.projects?.active ?? 0),
      contract_value:     () => Number(metrics.projects?.total_value ?? 0),
      backlog:            () => Number(metrics.projects?.total_backlog ?? 0),
      cash_flow:          () => Number(metrics.cashFlow?.net_cash_position ?? 0),
      cash_flow_pct:      () => {
        const total = Number(metrics.cashFlow?.total_count ?? 0);
        if (total === 0) return 0;
        return (Number(metrics.cashFlow?.positive_count ?? 0) / total) * 100;
      },
      buyout_remaining:   () => Number(metrics.buyout?.total_buyout_remaining ?? 0),
      backlog_6mo:        () => metrics.backlog6mo       !== undefined ? metrics.backlog6mo       : null,
      backlog_r12:        () => metrics.backlog12mo      !== undefined ? metrics.backlog12mo      : null,
      rolling_12_backlog: () => metrics.rolling12Backlog !== undefined ? metrics.rolling12Backlog : null,
      swag_amount:        () => metrics.swagAmount       !== undefined ? metrics.swagAmount       : null,
      swag_pct:           () => metrics.swagPct          !== undefined ? metrics.swagPct          : null,
    };
    return map[key] ? map[key]() : null;
  }

  // ── Annual Goals ─────────────────────────────────────────────────────────────

  static async getAnnualGoals(teamId, tenantId) {
    const r = await db.query(`
      SELECT year, revenue_goal, margin_goal
      FROM team_annual_goals
      WHERE team_id = $1 AND tenant_id = $2
      ORDER BY year ASC
    `, [teamId, tenantId]);
    return r.rows;
  }

  static async upsertAnnualGoal(teamId, tenantId, year, { revenue_goal, margin_goal }) {
    const r = await db.query(`
      INSERT INTO team_annual_goals (team_id, tenant_id, year, revenue_goal, margin_goal, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (team_id, year) DO UPDATE
        SET revenue_goal = EXCLUDED.revenue_goal,
            margin_goal  = EXCLUDED.margin_goal,
            updated_at   = NOW()
      RETURNING year, revenue_goal, margin_goal
    `, [teamId, tenantId, year, revenue_goal ?? null, margin_goal ?? null]);
    return r.rows[0];
  }

  // Compute live metrics for a scope: sub-team, individual, or whole parent team
  static async _computeCurrentMetrics(teamId, tenantId, memberId, memberTeamId) {
    const statuses = ['Open'];

    if (memberTeamId) {
      const employeeIds = await this.getMemberEmployeeIds(memberTeamId, tenantId);
      const [metrics, backlogs, swag] = await Promise.all([
        this.getDashboardMetrics(memberTeamId, tenantId, statuses),
        this._computeBacklog6mo(tenantId, employeeIds),
        this._computeSwagAmount(memberTeamId, tenantId, employeeIds),
      ]);
      return { ...metrics, backlog6mo: backlogs.backlog6mo, backlog12mo: backlogs.backlog12mo, swagAmount: swag.amount, swagPct: swag.pct, rolling12Backlog: swag.rolling12Backlog };
    }

    if (!memberId) {
      const employeeIds = await this.getMemberEmployeeIds(teamId, tenantId);
      const [metrics, backlogs, swag] = await Promise.all([
        this.getDashboardMetrics(teamId, tenantId, statuses),
        this._computeBacklog6mo(tenantId, employeeIds),
        this._computeSwagAmount(teamId, tenantId, employeeIds),
      ]);
      return { ...metrics, backlog6mo: backlogs.backlog6mo, backlog12mo: backlogs.backlog12mo, swagAmount: swag.amount, swagPct: swag.pct, rolling12Backlog: swag.rolling12Backlog };
    }

    // Individual member: look up their employee_id via user_id
    const memberInfo = await db.query(`
      SELECT tm.employee_id,
             e.first_name || ' ' || e.last_name as full_name
      FROM team_members tm
      JOIN employees e ON tm.employee_id = e.id
      WHERE tm.team_id = $1 AND e.user_id = $2
      LIMIT 1
    `, [teamId, memberId]);

    if (memberInfo.rows.length === 0) return null;
    const { employee_id } = memberInfo.rows[0];
    const employeeIds = [employee_id];

    const [opps, projects, cashFlow, buyout, backlog6mo] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*) as total,
          COALESCE(SUM(o.estimated_value), 0) as total_value,
          COALESCE(SUM(o.estimated_value * CASE COALESCE(o.probability, ps.probability)
            WHEN 'High' THEN 0.80 WHEN 'Medium' THEN 0.40 WHEN 'Low' THEN 0.15 ELSE 0 END), 0) as weighted_value
        FROM opportunities o
        LEFT JOIN pipeline_stages ps ON o.stage_id = ps.id
        WHERE o.tenant_id = $1 AND o.assigned_to = ANY($2)
          AND ps.name NOT IN ('Lost', 'Passed')
          AND NOT (ps.name = 'Awarded' AND o.awarded_status IN ('In Progress', 'Completed'))
      `, [tenantId, employeeIds]),

      db.query(`
        SELECT
          COUNT(CASE WHEN p.status = 'Open' THEN 1 END) as active,
          COALESCE(SUM(COALESCE(vc.contract_amount, p.contract_value)), 0) as total_value,
          COALESCE(SUM(CASE WHEN vc.id IS NOT NULL THEN COALESCE(vc.backlog, 0) + COALESCE(vc.ipd_amount, 0) ELSE p.backlog END), 0) as total_backlog
        FROM projects p
        LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
        WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = 'Open'
      `, [tenantId, employeeIds]),

      db.query(`
        SELECT
          COALESCE(SUM(vc.cash_flow), 0) as net_cash_position,
          COUNT(CASE WHEN vc.cash_flow > 0 THEN 1 END) as positive_count,
          COUNT(CASE WHEN vc.cash_flow IS NOT NULL THEN 1 END) as total_count
        FROM projects p
        LEFT JOIN vp_contracts vc ON vc.linked_project_id = p.id
        WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = 'Open'
          AND (vc.bill_method IS NULL OR vc.bill_method = ''
               OR UPPER(TRIM(vc.bill_method)) NOT IN ('T & M', 'T&M'))
      `, [tenantId, employeeIds]),

      db.query(`
        SELECT COALESCE(SUM(agg.projected_cost - agg.committed_cost - agg.jtd_cost), 0) as total_buyout_remaining
        FROM (
          SELECT p.id,
            COALESCE(SUM(pc.jtd_cost), 0) as jtd_cost,
            COALESCE(SUM(pc.committed_cost), 0) as committed_cost,
            COALESCE(SUM(pc.projected_cost), 0) as projected_cost
          FROM projects p
          JOIN vp_phase_codes pc ON pc.linked_project_id = p.id AND pc.cost_type = ANY(ARRAY[3, 5])
          WHERE p.tenant_id = $1 AND p.manager_id = ANY($2) AND p.status = 'Open'
            AND EXISTS (
              SELECT 1 FROM vp_contracts vc
              WHERE vc.linked_project_id = p.id AND vc.projected_cost > 0
                AND (vc.actual_cost / vc.projected_cost) >= 0.10
            )
          GROUP BY p.id
        ) agg
      `, [tenantId, employeeIds]),

      this._computeBacklog6mo(tenantId, employeeIds),
    ]);

    return {
      opportunities: opps.rows[0],
      projects:      projects.rows[0],
      cashFlow:      cashFlow.rows[0],
      buyout:        buyout.rows[0],
      backlog6mo:  null,
      backlog12mo: null,
      swagAmount:  null,
      swagPct:     null,
    };
  }
}

module.exports = Team;
