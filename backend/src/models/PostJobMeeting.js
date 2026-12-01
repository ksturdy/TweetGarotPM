const { pool } = require('../config/database');

const SECTIONS = [
  'project_summary',
  'team_performance',
  'contact_summary',
  'financials',
  'cost_review',
  'gain_fade',
  'risks_outcomes',
  'lessons_learned',
];

const PostJobMeeting = {
  async getByProjectId(projectId, tenantId) {
    const result = await pool.query(
      'SELECT * FROM post_job_meeting WHERE project_id = $1 AND tenant_id = $2',
      [projectId, tenantId]
    );
    return result.rows[0] || null;
  },

  async updateSection(projectId, tenantId, section, data) {
    if (!SECTIONS.includes(section)) {
      throw new Error(`Invalid section: ${section}`);
    }
    const result = await pool.query(
      `INSERT INTO post_job_meeting (tenant_id, project_id, ${section})
       VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, project_id) DO UPDATE
         SET ${section} = $3, updated_at = NOW()
       RETURNING *`,
      [tenantId, projectId, JSON.stringify(data)]
    );
    return result.rows[0];
  },

  async setMeetingDate(projectId, tenantId, meetingDate, status) {
    const result = await pool.query(
      `INSERT INTO post_job_meeting (tenant_id, project_id, meeting_date, status)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, project_id) DO UPDATE
         SET meeting_date = $3, status = $4, updated_at = NOW()
       RETURNING *`,
      [tenantId, projectId, meetingDate || null, status || 'draft']
    );
    return result.rows[0];
  },
};

module.exports = PostJobMeeting;
