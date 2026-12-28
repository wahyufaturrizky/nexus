INSERT INTO roles (name, description) VALUES ('HELPDESK', 'Can view users and unlock accounts');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.name IN ('USER_READ', 'USER_UPDATE')
WHERE r.name = 'HELPDESK';
