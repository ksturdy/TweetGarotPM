const pool = require('../config/database');

const DashboardLayout = {
  async getByUserId(userId) {
    const result = await pool.query(
      'SELECT layout_json, default_view_scope, executive_layout_notified, updated_at FROM user_dashboard_layouts WHERE user_id = $1',
      [userId]
    );
    return result.rows[0] || null;
  },

  async upsert(userId, layoutJson, defaultViewScope, executiveLayoutNotified) {
    const result = await pool.query(
      `INSERT INTO user_dashboard_layouts (user_id, layout_json, default_view_scope, executive_layout_notified, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE
         SET layout_json = EXCLUDED.layout_json,
             default_view_scope = EXCLUDED.default_view_scope,
             executive_layout_notified = COALESCE(EXCLUDED.executive_layout_notified, user_dashboard_layouts.executive_layout_notified),
             updated_at = CURRENT_TIMESTAMP
       RETURNING layout_json, default_view_scope, executive_layout_notified, updated_at`,
      [userId, JSON.stringify(layoutJson), defaultViewScope || null, executiveLayoutNotified ?? null]
    );
    return result.rows[0];
  },

  async remove(userId) {
    await pool.query(
      'DELETE FROM user_dashboard_layouts WHERE user_id = $1',
      [userId]
    );
  },
};

module.exports = DashboardLayout;
