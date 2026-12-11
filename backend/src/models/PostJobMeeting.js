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
  'case_study',
  'section_completion',
  'vendors',
  'shout_outs',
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

  async getRatingsByEmployee(employeeId, tenantId) {
    const result = await pool.query(
      `SELECT
         pjm.project_id,
         p.name  AS project_name,
         p.number AS project_number,
         pjm.meeting_date,
         pjm.status,
         member->>'role'   AS role,
         member->>'name'   AS member_name,
         member->>'rating' AS rating,
         member->>'notes'  AS notes
       FROM post_job_meeting pjm
       JOIN projects p ON p.id = pjm.project_id
       JOIN employees e ON e.id = $2
       JOIN LATERAL jsonb_array_elements(pjm.team_performance->'members') AS member ON true
       WHERE pjm.tenant_id = $1
         AND (
           (member->>'employee_id') IS NOT NULL
             AND (member->>'employee_id')::integer = $2
           OR
           member->>'name' = e.first_name || ' ' || e.last_name
         )
       ORDER BY pjm.meeting_date DESC NULLS LAST, p.name`,
      [tenantId, employeeId]
    );
    return result.rows;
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
