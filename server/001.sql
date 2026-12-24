CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password text NOT NULL, admin boolean NOT NULL DEFAULT false);
CREATE TABLE sessions(token text PRIMARY KEY, owner uuid REFERENCES users ON DELETE CASCADE NOT NULL, expires timestamptz NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, domain text NOT NULL CHECK(domain IN ('concerts','sports','theater','conferences')), city text NOT NULL, venue text NOT NULL, starts timestamptz NOT NULL, description text NOT NULL, image text);
CREATE INDEX calendar ON events(starts);
CREATE TABLE tiers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event uuid REFERENCES events ON DELETE CASCADE NOT NULL, name text NOT NULL, price integer NOT NULL CHECK(price>=0), capacity integer NOT NULL CHECK(capacity>0), UNIQUE(event,name));
CREATE TABLE bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid REFERENCES users NOT NULL, tier uuid REFERENCES tiers NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 8), UNIQUE(owner,tier));
CREATE INDEX inventory ON bookings(tier);
CREATE TABLE inquiries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid REFERENCES users NOT NULL, subject text NOT NULL, message text NOT NULL, resolved boolean DEFAULT false NOT NULL, created timestamptz DEFAULT now());
