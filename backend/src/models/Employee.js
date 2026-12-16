const db = require('../config/database');

class Employee {
  /**
   * Get all employees within a tenant
   */
  static async getAll(filters = {}, tenantId) {
    let query = `
      SELECT e.*,
             d.name as department_name,
             ol.name as office_location_name,
             u.email as user_email
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      LEFT JOIN office_locations ol ON e.office_location_id = ol.id
      LEFT JOIN users u ON e.user_id = u.id
      WHERE e.tenant_id = $1
    `;
    const params = [tenantId];

    if (filters.department_id) {
      params.push(filters.department_id);
      query += ` AND e.department_id = $${params.length}`;
    }

    if (filters.office_location_id) {
      params.push(filters.office_location_id);
      query += ` AND e.office_location_id = $${params.length}`;
    }

    if (filters.employment_status && filters.employment_status !== 'all') {
      params.push(filters.employment_status);
      query += ` AND e.employment_status = $${params.length}`;
    } else if (!filters.employment_status) {
      query += ` AND e.employment_status = 'active'`;
    }
    // 'all' skips the filter entirely

    if (filters.search) {
      params.push(`%${filters.search}%`);
      query += ` AND (e.first_name ILIKE $${params.length} OR e.last_name ILIKE $${params.length} OR e.email ILIKE $${params.length} OR CONCAT(e.first_name, ' ', e.last_name) ILIKE $${params.length})`;
    }

    query += ` ORDER BY e.last_name, e.first_name`;

    const result = await db.query(query, params);
    return result.rows;
  }

  /**
   * Count employees in a tenant
   */
  static async countByTenant(tenantId) {
    const result = await db.query(
      'SELECT COUNT(*) as count FROM employees WHERE tenant_id = $1',
      [tenantId]
    );
    return parseInt(result.rows[0].count, 10);
  }

  /**
   * Get employee by ID (global)
   */
  static async getById(id) {
    const result = await db.query(`
      SELECT e.*,
             d.name as department_name,
             ol.name as office_location_name,
             ol.address as office_address,
             ol.city as office_city,
             ol.state as office_state,
             ol.zip_code as office_zip,
             ol.phone as office_phone,
             u.email as user_email,
             u.role as user_role
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      LEFT JOIN office_locations ol ON e.office_location_id = ol.id
      LEFT JOIN users u ON e.user_id = u.id
      WHERE e.id = $1
    `, [id]);
    return result.rows[0];
  }

  /**
   * Get employee by ID with tenant check
   */
  static async getByIdAndTenant(id, tenantId) {
    const result = await db.query(`
      SELECT e.*,
             d.name as department_name,
             ol.name as office_location_name,
             ol.address as office_address,
             ol.city as office_city,
             ol.state as office_state,
             ol.zip_code as office_zip,
             ol.phone as office_phone,
             u.email as user_email,
             u.role as user_role
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      LEFT JOIN office_locations ol ON e.office_location_id = ol.id
      LEFT JOIN users u ON e.user_id = u.id
      WHERE e.id = $1 AND e.tenant_id = $2
    `, [id, tenantId]);
    return result.rows[0];
  }

  /**
   * Create employee with tenant
   */
  static async create(data, tenantId) {
    const {
      user_id,
      first_name,
      last_name,
      email,
      phone,
      mobile_phone,
      department_id,
      office_location_id,
      job_title,
      hire_date,
      employment_status,
      notes,
      role,
      trade,
      employee_group,
      title,
      profile_type,
    } = data;

    const result = await db.query(`
      INSERT INTO employees (
        user_id, first_name, last_name, email, phone, mobile_phone,
        department_id, office_location_id, job_title, hire_date,
        employment_status, notes, role, tenant_id,
        trade, employee_group, title, profile_type
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
              $15, $16, $17, $18)
      RETURNING *
    `, [
      user_id || null,
      first_name,
      last_name,
      email,
      phone,
      mobile_phone,
      department_id || null,
      office_location_id || null,
      job_title,
      hire_date,
      employment_status || 'active',
      notes,
      role || 'user',
      tenantId,
      trade || null,
      employee_group || null,
      title || null,
      profile_type || null,
    ]);
    return result.rows[0];
  }

  /**
   * Update employee with tenant check
   */
  static async update(id, data, tenantId) {
    const {
      user_id,
      first_name,
      last_name,
      email,
      phone,
      mobile_phone,
      department_id,
      office_location_id,
      job_title,
      hire_date,
      employment_status,
      notes,
      role,
      trade,
      employee_group,
      title,
      profile_type,
    } = data;

    const result = await db.query(`
      UPDATE employees
      SET user_id = $1, first_name = $2, last_name = $3, email = $4,
          phone = $5, mobile_phone = $6, department_id = $7,
          office_location_id = $8, job_title = $9, hire_date = $10,
          employment_status = $11, notes = $12, role = $13,
          trade = $14, employee_group = $15, title = $16, profile_type = $17
      WHERE id = $18 AND tenant_id = $19
      RETURNING *
    `, [
      user_id || null,
      first_name,
      last_name,
      email,
      phone,
      mobile_phone,
      department_id || null,
      office_location_id || null,
      job_title,
      hire_date,
      employment_status,
      notes,
      role || 'user',
      trade || null,
      employee_group || null,
      title || null,
      profile_type || null,
      id,
      tenantId,
    ]);
    return result.rows[0];
  }

  /**
   * Delete employee with tenant check
   */
  static async delete(id, tenantId) {
    const result = await db.query(
      'DELETE FROM employees WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [id, tenantId]
    );
    return result.rows.length > 0;
  }

  /**
   * Get employee by user ID with tenant check
   */
  static async getByUserId(userId, tenantId) {
    const result = await db.query(`
      SELECT e.*,
             d.name as department_name,
             ol.name as office_location_name
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      LEFT JOIN office_locations ol ON e.office_location_id = ol.id
      WHERE e.user_id = $1 AND e.tenant_id = $2
    `, [userId, tenantId]);
    return result.rows[0];
  }
}

module.exports = Employee;
