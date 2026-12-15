const DEMO = {
  'admin': { password: 'admin-demo-2026', name: 'Alex Morgan', role: 'admin' },
  'student': { password: 'student-demo-2026', name: 'Jamie Chen', role: 'student' }
};
const EVENTS = new Set(['tab_hidden', 'fullscreen_exit', 'camera_interrupted']);
const TERMINAL = new Set(['submitted', 'blocked']);
const REMOTE_SUBMITTED = new Set(['submitted', 'completed']);
const SESSION_AGE = 12 * 60 * 60;
const MAX_EXAM_MS = 180 * 60_000;
const EXAMLINK_HOST = 'https://examlink.bandhuai.tech';
const LEGACY_EXAMLINK_HOST = 'https://examlink-theta.vercel.app';
const PILOT_EXAMLINK_HOST = 'https://examlink-pilot.bandhu-ai-4349.chatgpt.site';
const encoder = new TextEncoder();
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const uid = () => crypto.randomUUID();
const hex = value => Array.from(new Uint8Array(value), n => n.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256));
}

function compare(left, right) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let i = 0; i < left.length; i++) result |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return result === 0;
}

const sampleQuestions = [
  { text: 'Which data structure follows a last-in, first-out order?', options: ['Queue', 'Stack', 'Heap', 'Graph'], correct: 1 },
  { text: 'What is the time complexity of binary search on a sorted array?', options: ['O(n)', 'O(1)', 'O(n²)', 'O(log n)'], correct: 3 },
  { text: 'Which protocol provides encrypted communication for web browsing?', options: ['HTTPS', 'FTP', 'DNS', 'SMTP'], correct: 0 },
  { text: 'What is the primary purpose of a database index?', options: ['Compress every record', 'Validate passwords', 'Speed up data retrieval', 'Encrypt the database'], correct: 2 },
  { text: 'Which of these is a lossless compression format?', options: ['JPEG', 'MP3', 'PNG', 'AAC'], correct: 2 }
];

function newWorkspace() {
  return {
    students: [],
    sessions: [],
    joins: [],
    attempts: [],
    exams: [
      { id: 'fundamentals', title: 'Computer Science Fundamentals', subject: 'Computer Science',
        description: 'Check your understanding of algorithms, data structures, networking, and databases.',
        duration: 20, cameraRequired: false, status: 'published', code: 'CS2026', questions: sampleQuestions, featured: true },
      { id: 'web-essentials', title: 'Web Development Essentials', subject: 'Web Development',
        description: 'A short assessment on core web standards.', duration: 30, cameraRequired: true, status: 'draft',
        code: 'WEB2026', questions: [{ text: 'Which HTML element represents the main content of a document?',
          options: ['<footer>', '<aside>', '<main>', '<nav>'], correct: 2 }] }
    ]
  };
}

const cookie = (request, name) => (request.headers.get('cookie') || '').split(';').map(part => part.trim())
  .find(part => part.startsWith(name + '='))?.slice(name.length + 1) || '';

function expireAttempts(workspace, now) {
  for (const attempt of workspace.attempts) {
    if (attempt.status === 'in_progress' && now >= attempt.deadline) finish(attempt, attempt.deadline);
  }
}

function finish(attempt, when) {
  attempt.score = attempt.snapshot.questions.reduce((sum, question, index) =>
    sum + Number(question.correct === attempt.answers[index]), 0);
  attempt.status = 'submitted';
  attempt.submittedAt = when;
  attempt.submissionId ||= attempt.id;
}

function blockAttempt(attempt, now, reason) {
  attempt.status = 'blocked';
  attempt.submittedAt = now;
  attempt.reviewReason = typeof reason === 'string' && reason ? reason.slice(0, 250) : 'ExamLink blocked the attempt. Contact your exam administrator for review.';
}

function publicAttempt(attempt) {
  if (!attempt) return null;
  const { snapshot, studentId, examLink, ...visible } = attempt;
  return { ...visible, ...(examLink ? { paired: true } : {}) };
}

function publicExam(exam, { admin = false, withQuestions = false, attempt = null } = {}) {
  const { questions, code, featured, aiBrowserDomains, ...visible } = exam;
  return {
    ...visible, questionCount: questions.length,
    ...(admin ? { code, questions, aiBrowserDomains: aiBrowserDomains || [] } : { attempt: publicAttempt(attempt) }),
    ...(!admin && withQuestions ? { questions: questions.map(({ text, options }) => ({ text, options })) } : {})
  };
}

function browserHostname(value) {
  const hostname = typeof value === 'string' ? value.trim().toLowerCase().replace(/\.$/, '') : '';
  if (hostname.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(hostname)) {
    fail(400, 'Use an exact public hostname without a URL, path, or wildcard.');
  }
  return hostname;
}

function parseExam(body, existingDomains = []) {
  const title = String(body.title || '').trim();
  const subject = String(body.subject || '').trim();
  const description = String(body.description || '').trim();
  const duration = Number(body.duration);
  if (!title || title.length > 100 || !subject || subject.length > 60 || description.length > 1000
      || !Number.isInteger(duration) || duration < 1 || duration * 60_000 > MAX_EXAM_MS) {
    fail(400, 'Enter a title, subject, and duration from 1 to 180 minutes.');
  }
  if (!Array.isArray(body.questions) || body.questions.length < 1 || body.questions.length > 100) {
    fail(400, 'Add between 1 and 100 questions.');
  }
  const questions = body.questions.map(question => {
    const text = typeof question?.text === 'string' ? question.text.trim() : '';
    const options = Array.isArray(question?.options) ? question.options.map(option =>
      typeof option === 'string' ? option.trim() : '') : [];
    if (!text || text.length > 1000 || options.length !== 4 || options.some(option => !option || option.length > 300)
      || !Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3) {
      fail(400, 'Give each question four options and select a correct answer.');
    }
    return { text, options, correct: question.correct };
  });
  const domains = body.aiBrowserDomains === undefined ? existingDomains : body.aiBrowserDomains;
  if (!Array.isArray(domains) || domains.length > 50) fail(400, 'Add up to 50 extra AI hostnames.');
  const aiBrowserDomains = [...new Set(domains.map(browserHostname))].sort();
  return { title, subject, description, duration, cameraRequired: body.cameraRequired === true, aiBrowserDomains, questions };
}

function isAvailable(workspace, exam, studentId) {
  return exam.featured || workspace.joins.some(join => join.examId === exam.id && join.studentId === studentId);
}

async function readBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) fail(415, 'Send a JSON request.');
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 300_000) fail(413, 'The request is too large.');
  const reader = request.body?.getReader();
  if (!reader) fail(400, 'Send a JSON object.');
  const decoder = new TextDecoder();
  let raw = '';
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > 300_000) { await reader.cancel(); fail(413, 'The request is too large.'); }
    raw += decoder.decode(value, { stream: true });
  }
  raw += decoder.decode();
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
    return body;
  } catch {
    fail(400, 'Send a valid JSON object.');
  }
}

export function createApp({ store, assets, config = {} }) {
  const production = Boolean(config.ADMIN_PASSWORD);
  const provider = config.EXAMLINK_PROVIDER === 'pilot' ? PILOT_EXAMLINK_HOST : EXAMLINK_HOST;
  const keyAvailable = typeof config.EXAMLINK_API_KEY === 'string' && config.EXAMLINK_API_KEY.trim();
  const examLinkEnabled = Boolean(keyAvailable && config.EXAMLINK_ORIGIN);
  if (production && config.ADMIN_PASSWORD.length < 12) throw Error('ADMIN_PASSWORD must be at least 12 characters.');
  const adminName = (config.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const validWorkspace = /^[0-9a-f-]{36}$/;
  const examDetails = (exam, options) => ({ ...publicExam(exam, options), examLinkRequired: examLinkEnabled,
    examLinkCamera: examLinkEnabled && provider === EXAMLINK_HOST && exam.cameraRequired });

  async function examLink(path, method = 'GET', body, { host = provider, feed = false } = {}) {
    let response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      response = await fetch(host + (feed ? '/api/v1/submission-requests' : '/api/v1/sessions' + path), {
        method, redirect: 'manual', signal: controller.signal,
        headers: { Authorization: 'Bearer ' + config.EXAMLINK_API_KEY, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
    } catch (error) {
      console.error('ExamLink connection failed', method, error.name, String(error.message).replaceAll(config.EXAMLINK_API_KEY, '[redacted]').slice(0, 180));
      fail(502, 'ExamLink is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) {
      console.error('ExamLink request rejected', method, response.status, response.headers.get('server'));
      if (response.status === 403) fail(502, 'ExamLink rejected this site origin or API key. Ask your exam administrator to check the integration.');
      fail(502, 'ExamLink could not confirm this session. Please try again.');
    }
    if (response.status === 204) return {};
    return response.json().catch(() => ({}));
  }

  function pairData(pair) {
    return { embedUrl: pair.embedUrl, sessionId: pair.sessionId };
  }

  function sessionHost(pair) {
    const host = new URL(pair.embedUrl).origin;
    if (![EXAMLINK_HOST, LEGACY_EXAMLINK_HOST, PILOT_EXAMLINK_HOST].includes(host)) fail(502, 'ExamLink returned an invalid pairing origin.');
    return host;
  }

  async function externalSession(pair) {
    const result = await examLink('/' + encodeURIComponent(pair.sessionId), 'GET', undefined, { host: sessionHost(pair) });
    if (typeof result.state !== 'string') fail(502, 'ExamLink returned an invalid session state.');
    return result;
  }

  const remoteReason = remote => remote.termination?.reason || remote.submissionReason || remote.reason || remote.submissionRequest?.reason || remote.attention;
  const remotePhase = remote => remote.state === 'in_progress' && remote.attention === 'camera_unavailable' ? 'camera_unavailable' : remote.state;

  function confirmedReceipt(remote, submissionId) {
    return REMOTE_SUBMITTED.has(remote?.state) && (!remote.termination?.submissionId || remote.termination.submissionId === submissionId);
  }

  async function completePair(pair, submissionId) {
    try {
      await examLink('/' + encodeURIComponent(pair.sessionId) + '/complete', 'POST',
        sessionHost(pair) !== PILOT_EXAMLINK_HOST ? { submissionId } : {}, { host: sessionHost(pair) });
    } catch (error) {
      if (!confirmedReceipt(await externalSession(pair).catch(() => null), submissionId)) throw error;
    }
  }

  async function acknowledge(ownerId, attemptId) {
    const attempt = (await store.read(ownerId, newWorkspace)).attempts.find(item => item.id === attemptId);
    if (attempt?.status !== 'submitted' || !attempt.examLink || attempt.examLink.completed) return false;
    const submissionId = attempt.submissionId || attempt.id;
    await completePair(attempt.examLink, submissionId);
    await store.change(ownerId, newWorkspace, workspace => {
      const saved = workspace.attempts.find(item => item.id === attemptId);
      if (saved?.examLink && saved.status === 'submitted') {
        saved.submissionId ||= submissionId;
        saved.examLink.completed = true;
      }
    });
    return true;
  }

  function requireIntegrationSecret(request, secret) {
    if (!secret || !compare(request.headers.get('authorization') || '', 'Bearer ' + secret)) fail(401, 'Unauthorized.');
  }

  async function syncSubmissionRequests(request) {
    requireIntegrationSecret(request, config.CRON_SECRET);
    if (!examLinkEnabled) return { checked: 0, completed: 0, failures: 0 };
    if (!store.findLinkedAttempt) fail(503, 'ExamLink is unavailable.');
    const payload = await examLink('', 'GET', undefined, { feed: true });
    const requests = Array.isArray(payload) ? payload : (payload.requests ?? payload.submissionRequests ?? payload.items);
    if (!Array.isArray(requests)) fail(502, 'ExamLink returned an invalid submission queue.');
    let completed = 0;
    let failures = 0;
    for (const entry of requests) {
      const sessionId = entry?.sessionId || entry?.id || entry?.session?.id || (typeof entry === 'string' ? entry : null);
      if (typeof sessionId !== 'string') continue;
      try {
        const linked = await store.findLinkedAttempt(sessionId);
        if (!linked) continue;
        const {ownerId, attemptId} = linked;
        const attempt = (await store.read(ownerId, newWorkspace)).attempts.find(item => item.id === attemptId);
        if (!attempt || attempt.examLink?.sessionId !== sessionId || attempt.status === 'blocked') continue;
        const remote = await externalSession(attempt.examLink);
        if (remote.state !== 'submission_required' && !REMOTE_SUBMITTED.has(remote.state)) continue;
        await store.change(ownerId, newWorkspace, workspace => {
          const saved = workspace.attempts.find(item => item.id === attemptId);
          if (!saved || saved.examLink?.sessionId !== sessionId || saved.status === 'blocked') return;
          if (saved.status === 'in_progress' && remote.state === 'submission_required') {
            const reason = remoteReason(remote);
            if (typeof reason === 'string') saved.submissionReason = reason.slice(0, 250);
            finish(saved, Math.min(Date.now(), saved.deadline));
          }
          if (saved.status === 'submitted' && confirmedReceipt(remote, saved.submissionId || saved.id)) saved.examLink.completed = true;
        });
        if (await acknowledge(ownerId, attemptId)) completed++;
      } catch {
        failures++;
      }
    }
    return { checked: requests.length, completed, failures };
  }

  async function reportBrowserDetection(request) {
    requireIntegrationSecret(request, config.EXAMLINK_BROWSER_EVENT_SECRET);
    if (!examLinkEnabled || !store.findLinkedAttempt) fail(503, 'ExamLink is unavailable.');
    const { attemptId, sessionId, eventId, hostname } = await readBody(request);
    if (![attemptId,sessionId,eventId].every(value => typeof value === 'string' && /^[\w-]{1,120}$/.test(value))) fail(400, 'Send a verified browser detection.');
    const domain = browserHostname(hostname);
    const linked = await store.findLinkedAttempt(sessionId);
    if (!linked || linked.attemptId !== attemptId) fail(404, 'Exam attempt not found.');
    const attempt = (await store.read(linked.ownerId, newWorkspace)).attempts.find(item => item.id === attemptId);
    if (attempt?.status !== 'in_progress' || Date.now() >= attempt.deadline || sessionHost(attempt.examLink) === PILOT_EXAMLINK_HOST) {
      fail(409, 'Exam attempt is not active.');
    }
    await examLink('/' + encodeURIComponent(sessionId) + '/browser-detections', 'POST', {eventId,hostname:domain}, {host:sessionHost(attempt.examLink)});
    return { ok: true };
  }

  async function updatePairing(change, operation, requestOrigin, workspaceId) {
    const lease = uid();
    const { pair, user, exam } = await change((workspace, user, exam) => {
      workspace.pairings ||= [];
      let pair = workspace.pairings.find(item => item.examId === exam.id && item.studentId === user.id);
      if (pair?.leaseUntil > Date.now()) fail(409, 'Pairing is being updated. Try again in a moment.');
      if (pair?.sessionId && operation === 'pair') return { pair, user, exam };
      if (!pair) {
        pair = { examId: exam.id, studentId: user.id };
        workspace.pairings.push(pair);
      }
      Object.assign(pair, { lease, leaseUntil: Date.now() + 20_000 });
      return { pair, user, exam };
    });
    if (pair.lease !== lease) return pairData(pair);
    let cancelled = false;
    try {
      if (pair.sessionId) {
        await examLink('/' + encodeURIComponent(pair.sessionId) + '/cancel', 'POST', {}, { host: sessionHost(pair) });
        cancelled = true;
      }
      const attemptId = uid();
      const candidateId = 'pl-' + (await digest(workspaceId + ':' + user.id)).slice(0,32);
      const seat = 'P-' + (parseInt((await digest(candidateId)).slice(0, 8), 16) % 1_000_000).toString().padStart(6, '0');
      const data = await examLink('', 'POST', {
        attemptId, examId: exam.id, examLabel: exam.title, origin: requestOrigin,
        candidate: { id: candidateId, name: user.name, seat }, policy: 'android_required',
        cameraWarningLimit: exam.cameraRequired ? 3 : null,
        ...(provider !== PILOT_EXAMLINK_HOST && exam.aiBrowserDomains?.length ? { aiBrowserDomains: exam.aiBrowserDomains } : {})
      });
      let embed;
      try { embed = new URL(data.embedUrl); } catch { fail(502, 'ExamLink returned an invalid pairing URL.'); }
      if (typeof data.id !== 'string' || !data.id || embed.origin !== provider) fail(502, 'ExamLink returned an invalid pairing session.');
      const ready = { attemptId, sessionId: data.id, embedUrl: embed.href };
      await change(workspace => {
        const saved = workspace.pairings.find(item => item.lease === lease);
        if (!saved) fail(409, 'Pairing changed. Try again.');
        Object.assign(saved, ready, { lease: null, leaseUntil: 0 });
      }, false);
      return pairData(ready);
    } catch (error) {
      await change(workspace => {
        const saved = workspace.pairings.find(item => item.lease === lease);
        if (saved) Object.assign(saved, { lease: null, leaseUntil: 0, ...(cancelled ? { sessionId: null, embedUrl: null } : {}) });
      }, false).catch(() => {});
      throw error;
    }
  }

  async function route(request, path, setCookies) {
    const method = request.method;
    if (!['GET', 'POST', 'PUT'].includes(method)) fail(405, 'This method is unavailable.');
    if (path === '/api/internal/examlink-poll' && method === 'GET') return syncSubmissionRequests(request);
    if (path === '/api/internal/examlink-browser-detections' && method === 'POST') return reportBrowserDetection(request);
    // Reject cross-origin browser writes before processing cookies or payloads.
    const origin = request.headers.get('origin');
    const secure = new URL(request.url).protocol === 'https:' || config.COOKIE_SECURE === '1';
    if (method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' ||
        (origin && origin !== new URL(request.url).origin && request.headers.get('sec-fetch-site') !== 'same-origin'))) {
      fail(403, 'Open the exam site directly and try again.');
    }
    const body = method === 'GET' ? {} : await readBody(request);
    const now = Date.now();
    let workspaceId = production ? 'main' : cookie(request, 'pl_workspace');
    if (!production && !validWorkspace.test(workspaceId)) workspaceId = '';
    const token = cookie(request, 'pl_session');
    const tokenHash = /^[0-9a-f-]{73}$/.test(token) ? await digest(token) : '';
    const login = method === 'POST' && path === '/api/login';
    const register = method === 'POST' && path === '/api/register';
    const sessionCookie = (name, value, age) => name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age='
      + age + (secure ? '; Secure' : '');

    if (!workspaceId && !login && !register) {
      if (method === 'GET' && path === '/api/session') return { user: null, demo: !production };
      fail(401, 'Sign in to continue.');
    }

    const newWorkspaceId = !workspaceId;
    workspaceId ||= uid();
    const credentials = login || register ? {
      username: typeof body.username === 'string' ? body.username.trim().toLowerCase() : '',
      password: typeof body.password === 'string' ? body.password : '',
      name: typeof body.name === 'string' ? body.name.trim() : ''
    } : null;
    if (credentials && (!/^[a-z0-9_.@+-]{2,80}$/.test(credentials.username) || credentials.password.length > 128)) {
      fail(400, 'Enter a valid username and password.');
    }
    let registration;
    if (register) {
      if (!credentials.name || credentials.name.length > 80 || credentials.password.length < 8) {
        fail(400, 'Enter your name and a password of at least 8 characters.');
      }
      const salt = uid();
      registration = { id: uid(), name: credentials.name, role: 'student', username: credentials.username,
        salt, hash: await passwordHash(credentials.password, salt) };
    }
    const nextToken = login || register ? uid() + '-' + uid() : '';
    const nextHash = nextToken ? await digest(nextToken) : '';
    const localUser = workspace => workspace.sessions.find(item => item.hash === tokenHash && item.expiresAt > now)?.user;
    const examRoute = /^\/api\/exams\/([\w-]+)(?:\/(status|start|attempts|pair|repair))?$/.exec(path);
    const attemptRoute = /^\/api\/attempts\/([\w-]+)(?:\/(answers|events|submit|proctor|block))?$/.exec(path);
    let examWorkspace = workspaceId;
    let guestUser;
    let externalExams = [];
    if (!production && store.findPublished && (examRoute || attemptRoute || path === '/api/join' || (method === 'GET' && path === '/api/exams'))) {
      const local = await store.read(workspaceId, newWorkspace);
      const user = localUser(local);
      if (user?.role === 'student') {
        const guest = { ...user, id: workspaceId + '-' + user.id };
        const memberships = (local.memberships || []).filter(item => item.studentId === user.id);
        if (path === '/api/join' && method === 'POST') {
          const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
          if (!local.exams.some(item => item.code === code && item.status === 'published')) {
            const matches = await store.findPublished(code, workspaceId);
            if (matches.length > 1) fail(409, 'This code matches more than one exam. Ask your administrator for a new code.');
            if (matches.length) {
              const { ownerId, examId } = matches[0];
              const result = await store.change(ownerId, newWorkspace, workspace => {
                expireAttempts(workspace, now);
                const exam = workspace.exams.find(item => item.id === examId && item.code === code && item.status === 'published');
                if (!exam) fail(404, 'No open exam matches that code.');
                if (!workspace.joins.some(item => item.examId === examId && item.studentId === guest.id)) workspace.joins.push({ examId, studentId: guest.id });
                const attempt = workspace.attempts.find(item => item.examId === examId && item.studentId === guest.id);
                return { exam: examDetails(exam, { attempt }) };
              });
              await store.change(workspaceId, newWorkspace, workspace => {
                if (localUser(workspace)?.id !== user.id) fail(401, 'Sign in to continue.');
                workspace.memberships ||= [];
                if (!workspace.memberships.some(item => item.ownerId === ownerId && item.examId === examId && item.studentId === user.id)) {
                  workspace.memberships.push({ ownerId, examId, studentId: user.id });
                }
              });
              return result;
            }
          }
        } else if (examRoute && !local.exams.some(item => item.id === examRoute[1])) {
          const membership = memberships.find(item => item.examId === examRoute[1]);
          if (membership) examWorkspace = membership.ownerId;
        } else if (attemptRoute && !local.attempts.some(item => item.id === attemptRoute[1])) {
          for (const ownerId of new Set(memberships.map(item => item.ownerId))) {
            const owner = await store.read(ownerId, newWorkspace);
            if (owner.attempts.some(item => item.id === attemptRoute[1] && item.studentId === guest.id)) {
              examWorkspace = ownerId;
              break;
            }
          }
        } else if (method === 'GET' && path === '/api/exams') {
          const ownerIds = [...new Set(memberships.map(item => item.ownerId))];
          const rows = await Promise.all(ownerIds.map(async ownerId => {
            const owner = await store.read(ownerId, newWorkspace);
            expireAttempts(owner, now);
            return owner.exams.flatMap(exam => {
              if (!memberships.some(item => item.ownerId === ownerId && item.examId === exam.id)) return [];
              const attempt = owner.attempts.find(item => item.examId === exam.id && item.studentId === guest.id);
              return attempt || exam.status === 'published' ? [examDetails(exam, { attempt })] : [];
            });
          }));
          externalExams = rows.flat();
        }
        if (examWorkspace !== workspaceId) guestUser = guest;
      }
    }
    const signedIn = workspace => guestUser || localUser(workspace);
    const withPairing = examRoute && (examRoute[2] === 'pair' || examRoute[2] === 'repair');
    let verifiedPair = null;
    if (withPairing || (examLinkEnabled && method === 'POST' && examRoute?.[2] === 'start')) {
      if (!examLinkEnabled) fail(404, 'ExamLink is unavailable.');
      const change = (action, requireOpen = true) => store.change(examWorkspace, newWorkspace, workspace => {
        const user = signedIn(workspace);
        if (user?.role !== 'student') fail(403, 'Sign in as a student to pair your phone.');
        const exam = workspace.exams.find(item => item.id === examRoute[1]);
        if (!exam) fail(404, 'Exam not found.');
        const attempt = workspace.attempts.find(item => item.examId === exam.id && item.studentId === user.id);
        if (requireOpen && !attempt && (exam.status !== 'published' || !isAvailable(workspace, exam, user.id))) {
          fail(403, 'Join an open exam with its access code.');
        }
        return action(workspace, user, exam, attempt);
      });
      const operation = examRoute[2];
      if (withPairing && method === 'POST') {
        if (origin && origin !== config.EXAMLINK_ORIGIN) fail(403, 'Open the allowlisted exam site to pair your phone.');
        return updatePairing((action, requireOpen) => change((workspace, user, exam, attempt) => {
          if (requireOpen !== false && attempt) fail(409, 'This exam attempt has already started.');
          return action(workspace, user, exam, attempt);
        }, requireOpen), operation, config.EXAMLINK_ORIGIN, workspaceId);
      }
      const pairing = await change((workspace, user, exam, attempt) => ({ attempt,
        pair: workspace.pairings?.find(item => item.examId === exam.id && item.studentId === user.id && item.leaseUntil <= Date.now()) }));
      if (withPairing && operation === 'pair' && method === 'GET') {
        return { state: pairing.pair?.sessionId ? remotePhase(await externalSession(pairing.pair)) : 'not_paired' };
      }
      if (!withPairing && !pairing.attempt) {
        if (!pairing.pair?.sessionId || remotePhase(await externalSession(pairing.pair)) !== 'in_progress') {
          fail(409, 'Complete the ExamLink phone check-in before starting.');
        }
        verifiedPair = pairing.pair;
      }
    }

    let verifiedSubmission;
    const answerWrite = attemptRoute?.[2] === 'answers' && method === 'PUT';
    if ((examLinkEnabled && answerWrite) || (attemptRoute?.[2] === 'proctor' && method === 'GET') ||
        (['block','submit'].includes(attemptRoute?.[2]) && method === 'POST')) {
      const attempt = await store.change(examWorkspace, newWorkspace, workspace => {
        const user = signedIn(workspace);
        if (user?.role !== 'student') fail(403, 'Sign in as a student to continue.');
        const item = workspace.attempts.find(entry => entry.id === attemptRoute[1] && entry.studentId === user.id);
        if (!item) fail(404, 'Attempt not found.');
        return item;
      });
      const operation = attemptRoute[2];
      let remote;
      if (attempt.examLink && !TERMINAL.has(attempt.status)) {
        remote = await externalSession(attempt.examLink).catch(error => {
          if (operation !== 'submit' || body.required === true) throw error;
          return null;
        });
      }
      if (remote?.state === 'blocked') {
        const saved = await store.change(examWorkspace, newWorkspace, workspace => {
          const item = workspace.attempts.find(entry => entry.id === attempt.id && entry.studentId === signedIn(workspace)?.id);
          if (!item) fail(404, 'Attempt not found.');
          if (!TERMINAL.has(item.status)) blockAttempt(item, now, remote.blockReason || 'ExamLink blocked this attempt after the camera warning limit. Contact your exam administrator for review.');
          return item;
        });
        return { state: saved.status, attempt: publicAttempt(saved) };
      }
      if (operation === 'proctor' || (answerWrite && remote)) {
        const state = remote ? remotePhase(remote) : attempt.status;
        const paused = state === 'camera_unavailable';
        if (remote && paused !== Boolean(attempt.cameraPaused)) {
          await store.change(examWorkspace, newWorkspace, workspace => {
            const saved = workspace.attempts.find(item => item.id === attempt.id && item.studentId === signedIn(workspace)?.id);
            if (saved?.status === 'in_progress') saved.cameraPaused = paused;
          });
        }
        if (operation === 'proctor') return { state, ...(TERMINAL.has(attempt.status) ? { attempt: publicAttempt(attempt) } : {}) };
        if (paused) fail(423, 'ExamLink has paused answers until camera access is restored.');
        if (state !== 'in_progress') fail(409, 'ExamLink is no longer accepting answers for this attempt.');
      }
      if (operation === 'block') {
        if (attempt.status === 'blocked') return { state: 'blocked', attempt: publicAttempt(attempt) };
        fail(409, 'ExamLink has not blocked this attempt.');
      }
      if (body.required === true && !TERMINAL.has(attempt.status) && remote?.state !== 'submission_required') {
        fail(409, 'ExamLink has not requested submission.');
      }
      if (remote?.state === 'submission_required') verifiedSubmission = remoteReason(remote);
    }

    const result = await store.change(examWorkspace, newWorkspace, async workspace => {
      expireAttempts(workspace, now);
      const user = signedIn(workspace);
      if (method === 'GET' && path === '/api/session') return { user: user || null, demo: !production };

      if (login || register) {
        const { username, password } = credentials;
        let account = registration;
        const student = workspace.students.find(entry => entry.username === username);
        const demo = !production && Object.hasOwn(DEMO, username) ? DEMO[username] : null;
        if (register) {
          if (student || (production && username === adminName) || demo) fail(409, 'That username is already in use.');
          workspace.students.push(account);
        } else if (production && username === adminName) {
          if (compare(password, config.ADMIN_PASSWORD)) account = { id: 'admin', name: 'Exam Administrator', role: 'admin' };
        } else if (demo) {
          if (compare(password, demo.password)) account = { id: username, name: demo.name, role: demo.role };
        } else if (student && compare(await passwordHash(password, student.salt), student.hash)) {
          account = student;
        }
        if (!account) fail(401, 'The username or password is incorrect.');
        const { id, name, role } = account;
        const verifiedUser = { id, name, role };
        workspace.sessions = workspace.sessions.filter(item => item.hash !== tokenHash && item.expiresAt > now);
        workspace.sessions.push({ hash: nextHash, user: verifiedUser, expiresAt: now + SESSION_AGE * 1000 });
        return { user: verifiedUser, demo: !production };
      }

      if (method === 'POST' && path === '/api/logout') {
        workspace.sessions = workspace.sessions.filter(item => item.hash !== tokenHash);
        return { ok: true };
      }
      if (!user) fail(401, 'Sign in to continue.');
      const admin = user.role === 'admin';
      const ownAttempt = exam => workspace.attempts.find(item => item.examId === exam.id && item.studentId === user.id);

      if (path === '/api/exams' && method === 'GET') {
        const exams = workspace.exams.filter(exam => admin || ownAttempt(exam) ||
          (exam.status === 'published' && isAvailable(workspace, exam, user.id)))
          .map(exam => examDetails(exam, { admin, attempt: !admin && ownAttempt(exam) }));
        return { exams: exams.concat(externalExams) };
      }
      if (path === '/api/exams' && method === 'POST') {
        if (!admin) fail(403, 'Administrator access required.');
        let code;
        do { code = uid().replaceAll('-', '').slice(0, 10).toUpperCase(); } while (workspace.exams.some(exam => exam.code === code));
        const exam = { ...parseExam(body), id: uid(), code, status: 'draft' };
        workspace.exams.push(exam);
        return { exam: publicExam(exam, { admin: true }) };
      }
      if (path === '/api/join' && method === 'POST') {
        if (admin) fail(403, 'Sign in as a student to join.');
        const code = String(body.code || '').trim().toUpperCase();
        const exam = workspace.exams.find(item => item.code === code && item.status === 'published');
        if (!exam) fail(404, 'No open exam matches that code.');
        if (!isAvailable(workspace, exam, user.id)) workspace.joins.push({ examId: exam.id, studentId: user.id });
        return { exam: examDetails(exam, { attempt: ownAttempt(exam) }) };
      }

      if (examRoute) {
        const [, id, operation] = examRoute;
        const exam = workspace.exams.find(item => item.id === id);
        if (!exam) fail(404, 'Exam not found.');
        if (!operation && method === 'PUT') {
          if (!admin) fail(403, 'Administrator access required.');
          if (exam.status !== 'draft') fail(409, 'Only draft exams can be edited.');
          Object.assign(exam, parseExam(body, exam.aiBrowserDomains));
          return { exam: publicExam(exam, { admin: true }) };
        }
        if (operation === 'status' && method === 'POST') {
          if (!admin) fail(403, 'Administrator access required.');
          const status = body.status;
          if (status !== exam.status && !(exam.status === 'draft' && status === 'published') &&
              !(exam.status === 'published' && status === 'closed')) fail(409, 'That status change is unavailable.');
          exam.status = status;
          return { exam: publicExam(exam, { admin: true }) };
        }
        if (operation === 'attempts' && method === 'GET') {
          if (!admin) fail(403, 'Administrator access required.');
          return { attempts: workspace.attempts.filter(item => item.examId === exam.id).map(publicAttempt) };
        }
        if (operation === 'start' && method === 'POST') {
          if (admin) fail(403, 'Sign in as a student to begin.');
          let attempt = ownAttempt(exam);
          if (!attempt) {
            if (exam.status !== 'published' || !isAvailable(workspace, exam, user.id)) fail(403, 'Join an open exam with its access code.');
            if (examLinkEnabled && (!verifiedPair || !workspace.pairings?.some(pair => pair.examId === exam.id &&
                pair.studentId === user.id && pair.sessionId === verifiedPair.sessionId && pair.leaseUntil <= Date.now()))) {
              fail(409, 'Complete the ExamLink phone check-in before starting.');
            }
            const snapshot = structuredClone(exam);
            attempt = { id: verifiedPair?.attemptId || uid(), examId: exam.id, studentId: user.id, studentName: user.name, snapshot, startedAt: now,
              deadline: now + exam.duration * 60_000, status: 'in_progress', answers: {}, events: [],
              submittedAt: null, score: null, total: exam.questions.length };
            if (verifiedPair) attempt.examLink = pairData(verifiedPair);
            workspace.attempts.push(attempt);
            if (verifiedPair) workspace.pairings = workspace.pairings.filter(pair => pair.sessionId !== verifiedPair.sessionId);
          }
          return { attempt: publicAttempt(attempt), exam: examDetails(attempt.snapshot, { withQuestions: attempt.status !== 'blocked', attempt }),
            ...(attempt.status === 'in_progress' && attempt.examLink ? { pairing: pairData(attempt.examLink) } : {}) };
        }
      }

      if (attemptRoute) {
        const [, id, operation] = attemptRoute;
        const attempt = workspace.attempts.find(item => item.id === id && item.studentId === user.id);
        if (!attempt || admin) fail(404, 'Attempt not found.');
        if (!operation && method === 'GET') {
          return { attempt: publicAttempt(attempt), exam: examDetails(attempt.snapshot, { withQuestions: attempt.status !== 'blocked', attempt }),
            ...(attempt.status === 'in_progress' && attempt.examLink ? { pairing: pairData(attempt.examLink) } : {}) };
        }
        if (operation === 'answers' && method === 'PUT') {
          if (attempt.status === 'in_progress') {
            if (attempt.cameraPaused) fail(423, 'ExamLink has paused answers until camera access is restored.');
            const { index, choice } = body;
            if (!Number.isInteger(index) || index < 0 || index >= attempt.total ||
                (choice !== null && (!Number.isInteger(choice) || choice < 0 || choice > 3))) fail(400, 'Choose a valid answer.');
            if (choice === null) delete attempt.answers[index];
            else attempt.answers[index] = choice;
          }
          return { attempt: publicAttempt(attempt) };
        }
        if (operation === 'events' && method === 'POST') {
          if (!EVENTS.has(body.type)) fail(400, 'Unknown proctoring event.');
          if (attempt.status === 'in_progress' && attempt.events.length < 250) {
            const last = attempt.events.at(-1);
            if (last?.type !== body.type || now - last.at >= 750) attempt.events.push({ type: body.type, at: now });
          }
          return { attempt: publicAttempt(attempt) };
        }
        if (operation === 'submit' && method === 'POST') {
          if (attempt.status === 'in_progress') {
            if (body.answers !== undefined) {
              if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) fail(400, 'Send valid exam answers.');
              for (const [index, choice] of Object.entries(body.answers)) {
                if (!/^(0|[1-9]\d*)$/.test(index) || Number(index) >= attempt.total ||
                    !Number.isInteger(choice) || choice < 0 || choice > 3) fail(400, 'Send valid exam answers.');
                attempt.answers[index] = choice;
              }
            }
            if (typeof verifiedSubmission === 'string') attempt.submissionReason = verifiedSubmission.slice(0, 250);
            finish(attempt, now);
          }
          return { attempt: publicAttempt(attempt) };
        }
      }
      fail(404, 'This page was not found.');
    });
    if (result.attempt?.status === 'submitted' && result.attempt.paired && examLinkEnabled) {
      try { await acknowledge(examWorkspace, result.attempt.id); }
      catch { result.completionPending = true; }
    }
    if (login || register) {
      if (newWorkspaceId) setCookies.push(sessionCookie('pl_workspace', workspaceId, 90 * 24 * 60 * 60));
      setCookies.push(sessionCookie('pl_session', nextToken, SESSION_AGE));
    } else if (method === 'POST' && path === '/api/logout') {
      setCookies.push(sessionCookie('pl_session', '', 0));
    }
    return result;
  }

  return async function fetchApp(request) {
    const path = new URL(request.url).pathname;
    const headers = new Headers({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'permissions-policy': 'camera=(self "' + EXAMLINK_HOST + '" "' + LEGACY_EXAMLINK_HOST + '"), microphone=()',
      'cache-control': 'no-store'
    });
    if (!path.startsWith('/api/')) {
      const asset = assets[path === '/' ? '/index.html' : path];
      if (!asset || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404, headers });
      headers.set('content-type', asset.type);
      return new Response(request.method === 'HEAD' ? null : asset.body, { headers });
    }
    headers.set('content-type', 'application/json; charset=utf-8');
    try {
      const setCookies = [];
      const data = await route(request, path, setCookies);
      for (const value of setCookies) headers.append('set-cookie', value);
      return new Response(JSON.stringify(data), { headers });
    } catch (error) {
      if (!error.status) console.error(error);
      return new Response(JSON.stringify({ error: error.status ? error.message : 'Something went wrong. Try again.' }),
        { status: error.status || 500, headers });
    }
  };
}
