INSERT INTO roles (name, description) VALUES
    ('ADMIN',   'Full administrative access'),
    ('MANAGER', 'Can view and update users, read audit logs'),
    ('USER',    'Regular user: self-service only');

INSERT INTO permissions (name, description) VALUES
    ('USER_READ',   'View any user'),
    ('USER_CREATE', 'Create users'),
    ('USER_UPDATE', 'Update any user, unlock accounts'),
    ('USER_DELETE', 'Delete users'),
    ('USER_ROLE_ASSIGN', 'Assign roles to users'),
    ('AUDIT_READ',  'Read audit logs');

-- ADMIN gets every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.name = 'ADMIN';

-- MANAGER gets a subset
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('USER_READ', 'USER_UPDATE', 'AUDIT_READ')
WHERE r.name = 'MANAGER';

-- USER gets no admin permissions (self-service is handled by ownership rules)
