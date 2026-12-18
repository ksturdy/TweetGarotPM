const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { tenantContext } = require('../middleware/tenant');

router.use(authenticate);
router.use(tenantContext);

function parseArrayParam(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  return val.split(',').map(s => s.trim()).filter(Boolean);
}

async function buildFadeGainData(tenantId, filters = {}) {
  const params = [tenantId];
  const wheres = [];

  if (filters.teamIds && filters.teamIds.length > 0) {
    params.push(filters.teamIds);
    wheres.push(`p.manager_id IN (SELECT employee_id FROM team_members WHERE team_id = ANY($${params.length}::int[]))`);
  }

  if (filters.pmIds && filters.pmIds.length > 0) {
    params.push(filters.pmIds);
    wheres.push(`p.manager_id = ANY($${params.length}::int[])`);
  }

  if (filters.departmentCodes && filters.departmentCodes.length > 0) {
    params.push(filters.departmentCodes);
    wheres.push(`(d.department_number = ANY($${params.length}::text[]) OR d_snap.department_number = ANY($${params.length}::text[]))`);
  }

  if (filters.markets && filters.markets.length > 0) {
    params.push(filters.markets);
    wheres.push(`p.market = ANY($${params.length}::text[])`);
  }

  if (filters.statuses && filters.statuses.length > 0) {
    params.push(filters.statuses);
    wheres.push(`p.status = ANY($${params.length}::text[])`);
  }

  if (filters.startDate) {
    params.push(filters.startDate);
    wheres.push(`pn.created_at >= $${params.length}`);
  }

  if (filters.endDate) {
    params.push(filters.endDate + ' 23:59:59');
    wheres.push(`pn.created_at <= $${params.length}`);
  }

  const extraWhere = wheres.length > 0 ? ' AND ' + wheres.join(' AND ') : '';

  const sql = `
    SELECT
      pn.id,
      pn.project_id,
      pn.snapshot_id,
      pn.amount,
      pn.body,
      pn.reasoning,
      pn.category,
      pn.groups_affected,
      pn.cost_type,
      pn.trade,
      pn.recognized_in_financials,
      pn.recognized_at,
      pn.created_at,
      COALESCE(u.first_name || ' ' || u.last_name, 'Unknown') AS created_by_name,
      p.number  AS project_number,
      p.name    AS project_name,
      p.status  AS project_status,
      p.market,
      COALESCE(e.first_name || ' ' || e.last_name, '') AS pm_name,
      COALESCE(d.name, '')              AS department_name,
      COALESCE(d.department_number, '') AS department_code,
      NULL::date AS snapshot_date
    FROM projection_notes pn
    JOIN projects p ON p.id = pn.project_id
    LEFT JOIN employees   e ON e.id = p.manager_id
    LEFT JOIN departments d ON d.id = p.department_id
    LEFT JOIN users       u ON u.id = pn.created_by
    WHERE pn.tenant_id = $1
      AND pn.type = 'gain_fade'
      ${extraWhere}
    ORDER BY pn.created_at DESC
  `;

  let rows;
  try {
    const res = await db.query(sql, params);
    rows = res.rows;
  } catch (err) {
    // keep a simplified fallback that avoids any optional joins
    const simpleSql = `
        SELECT
          pn.id,
          pn.project_id,
          pn.snapshot_id,
          pn.amount,
          pn.body,
          pn.reasoning,
          pn.category,
          pn.groups_affected,
          pn.cost_type,
          pn.trade,
          pn.recognized_in_financials,
          pn.recognized_at,
          pn.created_at,
          'Unknown' AS created_by_name,
          p.number  AS project_number,
          p.name    AS project_name,
          p.status  AS project_status,
          p.market,
          '' AS pm_name,
          '' AS department_name,
          '' AS department_number,
          NULL::date AS snapshot_date
        FROM projection_notes pn
        JOIN projects p ON p.id = pn.project_id
        LEFT JOIN employees   e ON e.id = p.manager_id
        LEFT JOIN departments d ON d.id = p.department_id
        LEFT JOIN users       u ON u.id = pn.created_by
        WHERE pn.tenant_id = $1
          AND pn.type = 'gain_fade'
          ${extraWhere}
        ORDER BY pn.created_at DESC
      `;
      const res2 = await db.query(simpleSql, params);
      rows = res2.rows;
  }

  const summary = {
    total_gain: 0,
    total_fade: 0,
    net: 0,
    gain_count: 0,
    fade_count: 0,
    entry_count: rows.length,
    project_count: new Set(rows.map(r => r.project_id)).size,
    recognized_amount: 0,
    unrecognized_amount: 0,
  };

  const byCategory      = {};
  const byCostType      = {};
  const byPm            = {};
  const byDepartment    = {};
  const byGroupsAffected = {};

  for (const row of rows) {
    const amount = Number(row.amount) || 0;

    if (amount >= 0) { summary.total_gain += amount; summary.gain_count++; }
    else             { summary.total_fade += amount; summary.fade_count++; }
    summary.net += amount;

    if (row.recognized_in_financials) summary.recognized_amount   += amount;
    else                              summary.unrecognized_amount += amount;

    const accumulate = (map, key, label) => {
      if (!map[key]) map[key] = { [label]: key, gain: 0, fade: 0, net: 0, count: 0 };
      if (amount >= 0) map[key].gain += amount;
      else             map[key].fade += amount;
      map[key].net += amount;
      map[key].count++;
    };

    accumulate(byCategory,   row.category   || 'Uncategorized', 'category');
    accumulate(byCostType,   row.cost_type  || 'Other',         'cost_type');
    accumulate(byPm,         row.pm_name    || 'Unknown PM',    'pm_name');
    accumulate(byDepartment, row.department_name || 'Unknown',  'department_name');

    for (const group of (row.groups_affected || [])) {
      accumulate(byGroupsAffected, group, 'group');
    }
  }

  return {
    summary,
    by_category:       Object.values(byCategory).sort((a, b) => a.net - b.net),
    by_cost_type:      Object.values(byCostType).sort((a, b) => a.net - b.net),
    by_pm:             Object.values(byPm).sort((a, b) => a.net - b.net),
    by_department:     Object.values(byDepartment).sort((a, b) => a.net - b.net),
    by_groups_affected: Object.values(byGroupsAffected).sort((a, b) => a.net - b.net),
    detail:            rows,
  };
}

router.get('/', async (req, res) => {
  try {
    const { team_ids, pm_ids, department_codes, markets, statuses, start_date, end_date } = req.query;

    const data = await buildFadeGainData(req.tenantId, {
      teamIds:         parseArrayParam(team_ids).map(Number).filter(Boolean),
      pmIds:           parseArrayParam(pm_ids).map(Number).filter(Boolean),
      departmentCodes: parseArrayParam(department_codes),
      markets:         parseArrayParam(markets),
      statuses:        parseArrayParam(statuses),
      startDate:       start_date || null,
      endDate:         end_date   || null,
    });

    res.json(data);
  } catch (err) {
    console.error('Gain/Fade report error:', err);
    res.status(500).json({ error: 'Failed to load gain/fade report', detail: err.message });
  }
});

router.get('/filter-options', async (req, res) => {
  try {
    const tenantId = req.tenantId;

    const [pmsRes, deptsRes, marketsRes, teamsRes, optionsRes, groupsRes, statusesRes] = await Promise.all([
      db.query(
        `SELECT DISTINCT e.id, e.first_name || ' ' || e.last_name AS name
         FROM employees e
         JOIN projects p ON p.manager_id = e.id
         WHERE p.tenant_id = $1
         ORDER BY name`,
        [tenantId]
      ),
      db.query(
        `SELECT DISTINCT d.department_number, d.name
         FROM departments d
         JOIN projects p ON p.department_id = d.id
         WHERE p.tenant_id = $1
         ORDER BY d.name`,
        [tenantId]
      ),
      db.query(
        `SELECT DISTINCT p.market FROM projects p
         WHERE p.tenant_id = $1 AND p.market IS NOT NULL
         ORDER BY p.market`,
        [tenantId]
      ),
      db.query(`SELECT id, name FROM teams WHERE tenant_id = $1 ORDER BY name`, [tenantId]),
      db.query(
        `SELECT
           ARRAY_AGG(DISTINCT category ORDER BY category) FILTER (WHERE category IS NOT NULL) AS categories,
           ARRAY_AGG(DISTINCT cost_type ORDER BY cost_type) FILTER (WHERE cost_type IS NOT NULL) AS cost_types
         FROM projection_notes
         WHERE tenant_id = $1 AND type = 'gain_fade'`,
        [tenantId]
      ),
      db.query(
        `SELECT DISTINCT UNNEST(groups_affected) AS group_name
         FROM projection_notes
         WHERE tenant_id = $1 AND type = 'gain_fade' AND groups_affected IS NOT NULL
         ORDER BY group_name`,
        [tenantId]
      ),
      db.query(
        `SELECT DISTINCT p.status
         FROM projects p
         WHERE p.tenant_id = $1 AND p.status IS NOT NULL
         ORDER BY p.status`,
        [tenantId]
      ),
    ]);

    res.json({
      pms:            pmsRes.rows,
      departments:    deptsRes.rows,
      markets:        marketsRes.rows.map(r => r.market),
      teams:          teamsRes.rows,
      categories:     optionsRes.rows[0]?.categories     || [],
      cost_types:     optionsRes.rows[0]?.cost_types     || [],
      groups_affected: groupsRes.rows.map(r => r.group_name),
      statuses:       statusesRes.rows.map(r => r.status),
    });
  } catch (err) {
    console.error('Gain/Fade filter options error:', err);
    res.status(500).json({ error: 'Failed to load filter options', detail: err.message });
  }
});

module.exports = router;
