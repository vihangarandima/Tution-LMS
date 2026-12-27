export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY, phone text NOT NULL UNIQUE, name text NOT NULL, password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  wa_opt_in boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
-- user_id is unique: one signed-in device per account
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, user_id int NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS login_failures (phone text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_failures_i ON login_failures(phone, at);
CREATE TABLE IF NOT EXISTS classes (
  id serial PRIMARY KEY, name text NOT NULL, monthly_fee int NOT NULL CHECK (monthly_fee > 0), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS lessons (
  id serial PRIMARY KEY, class_id int NOT NULL REFERENCES classes(id), title text NOT NULL,
  starts_at timestamptz NOT NULL, duration_min int NOT NULL, zoom_meeting_id text, manual_url text);
-- tracked: false for classes that opened before attendance was added, so nobody is called absent from them
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS tracked boolean;
ALTER TABLE lessons ALTER COLUMN tracked SET DEFAULT true;
UPDATE lessons SET tracked = starts_at - interval '30 minutes' > now() WHERE tracked IS NULL;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS checkin_code text;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS checkin_until timestamptz;
CREATE TABLE IF NOT EXISTS joins (
  lesson_id int NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_at timestamptz NOT NULL DEFAULT now(), times int NOT NULL DEFAULT 1, PRIMARY KEY (lesson_id, user_id));
ALTER TABLE joins ADD COLUMN IF NOT EXISTS checked_in_at timestamptz;
CREATE TABLE IF NOT EXISTS zoom_registrants (
  lesson_id int NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  join_url text NOT NULL, PRIMARY KEY (lesson_id, user_id));
CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY, user_id int NOT NULL REFERENCES users(id), class_id int NOT NULL REFERENCES classes(id),
  month text NOT NULL, amount int NOT NULL, method text NOT NULL CHECK (method IN ('slip','payhere')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','refunded')),
  reference text, slip bytea, slip_type text, slip_hash text, note text,
  created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_slip ON payments(user_id, class_id, month) WHERE method='slip' AND status='pending';
-- A row here is the only thing that opens a class for a month
CREATE TABLE IF NOT EXISTS access (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE, class_id int NOT NULL REFERENCES classes(id),
  month text NOT NULL, payment_id text REFERENCES payments(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, class_id, month));
-- Videos, files, links and notices. Opened by the same class + month access as lessons
CREATE TABLE IF NOT EXISTS materials (
  id serial PRIMARY KEY, class_id int NOT NULL REFERENCES classes(id), month text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('video','file','link','notice')), title text NOT NULL,
  url text, body text, file bytea, file_type text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS materials_i ON materials(class_id, month);
CREATE TABLE IF NOT EXISTS quizzes (
  id serial PRIMARY KEY, class_id int NOT NULL REFERENCES classes(id), month text NOT NULL, title text NOT NULL,
  minutes int, closes_at timestamptz, published boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS questions (
  id serial PRIMARY KEY, quiz_id int NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, pos int NOT NULL, text text NOT NULL,
  options text NOT NULL, correct int NOT NULL, image bytea, image_type text);
CREATE INDEX IF NOT EXISTS questions_i ON questions(quiz_id);
CREATE TABLE IF NOT EXISTS attempts (
  id serial PRIMARY KEY, quiz_id int NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz, score int, total int, UNIQUE (quiz_id, user_id));
CREATE TABLE IF NOT EXISTS answers (
  attempt_id int NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, question_id int NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  choice int NOT NULL, PRIMARY KEY (attempt_id, question_id));
CREATE TABLE IF NOT EXISTS lists (id serial PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS contacts (phone text PRIMARY KEY, name text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS list_members (
  list_id int NOT NULL REFERENCES lists(id) ON DELETE CASCADE, phone text NOT NULL REFERENCES contacts(phone) ON DELETE CASCADE,
  PRIMARY KEY (list_id, phone));
CREATE TABLE IF NOT EXISTS opt_outs (phone text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS campaigns (
  id serial PRIMARY KEY, request_key text NOT NULL UNIQUE, audience text NOT NULL, template text NOT NULL, vars text NOT NULL,
  test_mode boolean NOT NULL, status text NOT NULL DEFAULT 'sending', error text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS campaign_messages (
  id serial PRIMARY KEY, campaign_id int NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE, phone text NOT NULL, name text NOT NULL,
  status text NOT NULL DEFAULT 'queued', wa_id text, error text, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, phone));
CREATE INDEX IF NOT EXISTS campaign_messages_wa ON campaign_messages(wa_id);
-- Essay papers: teacher uploads PDF, students upload images of their answers, teacher marks them
CREATE TABLE IF NOT EXISTS papers (
  id serial PRIMARY KEY, class_id int NOT NULL REFERENCES classes(id), month text NOT NULL,
  title text NOT NULL, instructions text, max_marks int NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  closes_at timestamptz, file bytea NOT NULL, file_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS papers_i ON papers(class_id, month);
CREATE TABLE IF NOT EXISTS paper_submissions (
  id serial PRIMARY KEY, paper_id int NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  marks int, feedback text, marked_at timestamptz,
  UNIQUE (paper_id, user_id));
CREATE TABLE IF NOT EXISTS paper_pages (
  id serial PRIMARY KEY, submission_id int NOT NULL REFERENCES paper_submissions(id) ON DELETE CASCADE,
  pos int NOT NULL, image bytea NOT NULL, image_type text NOT NULL);
CREATE INDEX IF NOT EXISTS paper_pages_i ON paper_pages(submission_id);
-- Scores of the old quiz game, no longer written. Kept so nothing is lost
CREATE TABLE IF NOT EXISTS game_scores (
  id serial PRIMARY KEY, quiz_id int NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points int NOT NULL, correct int NOT NULL, total int NOT NULL, best_streak int NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS game_scores_i ON game_scores(quiz_id, points DESC);
-- Results of the lesson game (lib/game-lessons.ts); lesson is the syllabus topic, 1 to 15
CREATE TABLE IF NOT EXISTS lesson_scores (
  id serial PRIMARY KEY, lesson int NOT NULL, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points int NOT NULL, correct int NOT NULL, total int NOT NULL, best_streak int NOT NULL, played_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS lesson_scores_i ON lesson_scores(lesson, user_id, points DESC);
-- Direct student <-> teacher chat room
CREATE TABLE IF NOT EXISTS chat_messages (
  id serial PRIMARY KEY,
  student_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_by_admin boolean NOT NULL DEFAULT false,
  read_by_student boolean NOT NULL DEFAULT false);
CREATE INDEX IF NOT EXISTS chat_messages_student_i ON chat_messages(student_id, id);
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS image bytea;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS image_type text;
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text NOT NULL);
`;
