
CREATE TABLE users (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(20),

    account_verified BOOLEAN DEFAULT FALSE,

    verification_code INTEGER,
    verification_code_expire TIMESTAMPTZ,

    reset_password_token TEXT,
    reset_password_expire TIMESTAMPTZ,

    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
