'use strict';

const paths = {
  shield: '<path d="M12 22s7-3.7 7-10V5l-7-3-7 3v7c0 6.3 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  file: '<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z"/><path d="M13 3v7h7M8 14h8m-8 3h5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  alert: '<path d="M10.3 4.4 2.4 18.2A1.8 1.8 0 0 0 4 21h16a1.8 1.8 0 0 0 1.6-2.8L13.7 4.4a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/>',
  signout: '<path d="M10 17l5-5-5-5m5 5H2m12-8h4a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-4"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  results: '<path d="M4 19h16M7 15v-4m5 4V5m5 10V8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8 2 2-2 2 2 2-3 3-2-2-2 2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  camera: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-4v12l-6-4"/>',
  screen: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/>',
  edit: '<path d="m13.5 6.5 4 4M4 20l4-.8L20 7.5 16.5 4 4.8 15.5z"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 5.7.2l3.2-3.2a4 4 0 0 0-5.7-5.7l-1.8 1.8m2.6 3.9a4 4 0 0 0-5.7-.2l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.8-1.8"/>',
  book: '<path d="M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1Zm0 0v14"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5m-4-3a8 8 0 0 1 13-3l2 3M4 15l2 3a8 8 0 0 0 13-3"/>'
};
const icons = (name) => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const element = (selector, container = document) => container.querySelector(selector);
const app = element('#app');
const dialog = element('#dialog');
const notice = element('#notice');
const humanDate = (time) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time);
const attemptEvents = (attempt) => attempt.events ?? [];
const demoPasswords = {admin:'admin-demo-2026', student:'student-demo-2026'};
const eventLabels = {tab_hidden:'Left exam tab', fullscreen_exit:'Exited fullscreen', camera_interrupted:'Camera interrupted'};
const pages = {
  admin: [{id:'overview',label:'Overview',icon:'grid'},{id:'exams',label:'Exams',icon:'file'},{id:'attempts',label:'Attempts',icon:'users'},{id:'integrity',label:'Integrity',icon:'shield'}],
  student: [{id:'overview',label:'Overview',icon:'grid'},{id:'exams',label:'My exams',icon:'file'},{id:'results',label:'Results',icon:'results'}]
};
const state = {
  user: null, exams: [], attempts: [], page: 'overview', filter: 'all', scope: 'all',
  register: false, demo: false, exam: null, attempt: null, index: 0, media: null,
  pendingAnswers: Promise.resolve(), pendingEvents: Promise.resolve(), submitting: false,
  examNotice: '', setupCamera: null, fullscreenStarted: false
};
let noticeTimeout;
let attemptTimer;
let pairingTimer;
let proctorTimer;
const examLinkSDKs = new Map();
let liveExamLink;
const terminal = attempt => ['submitted','blocked'].includes(attempt?.status);

function mountExamLink(container, pairing, onState, onSubmitRequired, onBlocked) {
  const origin = new URL(pairing.embedUrl).origin;
  if (!examLinkSDKs.has(origin)) {
    examLinkSDKs.set(origin, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = origin + '/embed.js';
      script.onload = () => globalThis.ExamLink?.mount ? resolve(globalThis.ExamLink) : reject(new Error('ExamLink could not load.'));
      script.onerror = () => reject(new Error('ExamLink could not load.'));
      document.head.append(script);
    }).catch(error => { examLinkSDKs.delete(origin); throw error; }));
  }
  return examLinkSDKs.get(origin).then(sdk => {
    if (container.isConnected) sdk.mount({ container, embedUrl: pairing.embedUrl, onState, onSubmitRequired, onBlocked });
  });
}

async function api(url, method = 'GET', body) {
  const response = await fetch('/api' + url, {
    method, credentials: 'same-origin',
    ...(body === undefined ? {} : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not complete the request. Try again.');
  return data;
}

function notify(message) {
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => notice.classList.remove('visible'), 4200);
}

function brand() {
  return '<div class="brand"><span class="brand-icon">'+icons('shield')+'</span>ProctorLab</div>';
}

function art() {
  return '<div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="orbit"></div><div class="orbit"></div><span class="spark">✦</span><span class="orbit-dot"></span><span class="orbit-dot small"></span><span class="device">'+icons('shield')+'</span></div>';
}

function button(label, action, {style = 'light', icon = '', id = '', small = false, square = false, type = 'button'} = {}) {
  return '<button type="'+type+'" class="btn btn-'+style+(small?' btn-small':'')+(square?' btn-square':'')+'"'+(action?' data-action="'+action+'"':'')+(id?' data-id="'+esc(id)+'"':'')+(square?' aria-label="'+esc(label)+'" title="'+esc(label)+'"':'')+'>'+(icon?icons(icon):'')+(square?'':esc(label))+'</button>';
}

function badge(label, tone = '') {
  return '<span class="badge '+tone+'">'+esc(label)+'</span>';
}

function examStatus(exam) {
  const labels = {draft:['Draft',''],published:['Published','green'],closed:['Closed','amber']};
  return badge(...(labels[exam.status] || [exam.status,'']));
}

function avatar(user) {
  return '<span class="avatar" aria-hidden="true">'+esc(initials(user.name))+'</span>';
}

function metric(label, value, icon, tone = '') {
  return '<article class="metric"><span class="metric-icon '+tone+'">'+icons(icon)+'</span><div><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div></article>';
}

function empty(title, description, icon = 'file') {
  return '<div class="empty"><span class="list-icon">'+icons(icon)+'</span><strong>'+esc(title)+'</strong><p>'+esc(description)+'</p></div>';
}

function panel(title, subtitle, body, action = '') {
  return '<section class="panel"><header class="panel-title"><div><h2>'+esc(title)+'</h2>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div>'+action+'</header>'+body+'</section>';
}

function table(headers, rows) {
  return '<div class="table-wrap" role="region" aria-label="'+esc(headers[0])+' table" tabindex="0"><table><thead><tr>'+headers.map((name) => '<th scope="col">'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}

function authView() {
  const register = state.register;
  app.innerHTML = '<div class="auth-shell"><main class="auth-main" id="main-content">'+brand()+
    '<div class="auth-card"><h1>'+(register?'Create a student account':'Welcome to ProctorLab')+'</h1><p>'+(register?'Register to join exams and review your results.':'Sign in to manage assessments or take an exam.')+'</p>'+
    '<form data-form="'+(register?'register':'login')+'"><div class="form-error" role="alert" hidden></div>'+
    (register?'<label class="field">Full name<input name="name" autocomplete="name" required maxlength="80" placeholder="Your full name"></label>':'')+
    '<label class="field">Username<input name="username" autocomplete="username" required maxlength="80" placeholder="Your username"></label>'+
    '<label class="field">Password<input name="password" type="password" autocomplete="'+(register?'new-password':'current-password')+'" required maxlength="120" '+(register?'minlength="8" ':'')+'placeholder="'+(register?'At least 8 characters':'Your password')+'"></label>'+
    button(register?'Create student account':'Sign in','',{style:'primary',type:'submit'})+'</form>'+
    (!register && state.demo?'<div class="auth-divider">Try a demo workspace</div><div class="demo-actions">'+button('Admin demo','demo',{icon:'shield',id:'admin'})+button('Student demo','demo',{icon:'book',id:'student'})+'</div>':'')+
    '<div class="auth-footer">'+(register?'Already registered? ':'Joining as a student? ')+button(register?'Sign in':'Create account','auth-toggle',{style:'quiet',small:true})+'</div></div></main>'+
    '<aside class="auth-story">'+art()+'<h2>One workspace for the whole exam.</h2><p>Create and publish multiple-choice exams, take them under timed conditions, and review results and integrity flags.</p><div class="auth-tags"><span>'+icons('clock')+'Timed attempts</span><span>'+icons('shield')+'Integrity review</span></div></aside></div>';
}

function hero(admin) {
  const firstName = state.user.name.trim().split(/\s+/)[0];
  return '<section class="hero"><div class="hero-copy"><div class="hero-kicker">'+icons(admin?'shield':'book')+(admin?'Admin dashboard':'Student dashboard')+'</div>'+
    '<h1>Welcome, '+esc(firstName)+'</h1><p>'+(admin?'Create assessments, follow submissions and review integrity flags.':'Browse your assessments or enter an access code to join an exam.')+'</p>'+
    button(admin?'Create exam':'Enter access code',admin?'new-exam':'join',{icon:admin?'plus':'key'})+'</div>'+art()+'</section>';
}

function pageHead(title, subtitle, actions = '') {
  return '<header class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div>'+actions+'</header>';
}

function shell(body) {
  const admin = state.user.role === 'admin';
  const list = pages[state.user.role];
  const active = list.find((item) => item.id === state.page) ?? list[0];
  app.innerHTML = '<div class="app-shell"><aside class="sidebar">'+brand()+
    '<p class="nav-title">Workspace</p><nav class="navigation" aria-label="Workspace">'+list.map((item) => '<button class="nav-link" type="button" data-action="navigate" data-id="'+item.id+'"'+(item.id===active.id?' aria-current="page"':'')+'>'+icons(item.icon)+esc(item.label)+'</button>').join('')+
    '</nav><div class="side-footer"><div class="role-panel">'+avatar(state.user)+'<div><strong>'+esc(state.user.name)+'</strong><small>'+(admin?'Administrator':'Student')+'</small></div></div>'+
    '<button class="nav-link" type="button" data-action="logout">'+icons('signout')+'Sign out</button></div></aside>'+
    '<div class="workspace"><header class="topbar"><div class="breadcrumbs"><span>'+(admin?'Admin dashboard':'Student dashboard')+'</span>'+icons('chevron')+'<strong>'+esc(active.label)+'</strong></div>'+
    button(admin?'New exam':'Join exam',admin?'new-exam':'join',{icon:admin?'plus':'key',style:'primary'})+'</header><main class="content" id="main-content" tabindex="-1">'+body+'</main></div></div>';
}

function examTitle(exam) {
  return '<span class="table-name">'+esc(exam.title)+'</span><span class="table-sub">'+esc(exam.subject || 'General')+'</span>';
}

function examRows(exams, full) {
  return exams.map((exam) => {
    const info = esc(exam.questionCount)+(exam.questionCount===1?' MCQ':' MCQs')+' · '+esc(exam.duration)+' min';
    const actions = full
      ? [
        exam.status==='draft' ? button('Edit draft','edit-exam',{icon:'edit',id:exam.id,small:true})+button('Publish','publish',{style:'primary',id:exam.id,small:true}) : button('Attempts','exam-attempts',{id:exam.id,small:true}),
        exam.status==='published' ? button('Close','close-exam',{id:exam.id,style:'quiet',small:true}) : ''
      ].join('')
      : button(exam.status==='draft'?'Edit draft':'Attempts',exam.status==='draft'?'edit-exam':'exam-attempts',{id:exam.id,small:true});
    return '<tr><td>'+examTitle(exam)+'</td><td>'+examStatus(exam)+'</td><td>'+info+'</td>'+
      (full?'<td>'+(exam.status==='published' && exam.code?'<span class="code">'+esc(exam.code)+'</span> '+button('Copy access code','copy-code',{icon:'link',id:exam.id,small:true,square:true}):'—')+'</td>':'')+
      '<td><div class="row-actions">'+actions+'</div></td></tr>';
  });
}

function examTable(exams, full = false) {
  if (!exams.length) return empty('No exams here', 'Create an exam or choose another status.');
  return table(full?['Exam','Status','Format','Access code','Actions']:['Exam','Status','Format','Actions'], examRows(exams, full));
}

function activity() {
  const recent = state.attempts.flatMap((attempt) => {
    const exam = state.exams.find((item) => item.id === attempt.examId);
    const detail = (exam?.title || 'Exam')+' · '+attempt.studentName;
    const started = {label:'Attempt started',detail,time:attempt.startedAt,icon:'clock',tone:'blue'};
    const submitted = {label:'Exam submitted',detail,time:attempt.submittedAt,icon:'check',tone:'green'};
    return [
      ...(started.time?[started]:[]), ...(submitted.time?[submitted]:[]),
      ...attemptEvents(attempt).map((event) => ({label:eventLabels[event.type] || 'Integrity flag',detail,time:event.at,icon:'alert',tone:'amber'}))
    ];
  }).sort((first, second) => second.time-first.time).slice(0, 4);
  if (!recent.length) return empty('No activity yet','Student attempts and integrity flags will appear here.','calendar');
  return '<ul class="activity">'+recent.map((item) => '<li><span class="list-icon '+item.tone+'">'+icons(item.icon)+'</span><div><strong>'+esc(item.label)+'</strong><small>'+esc(item.detail)+'</small><small>'+esc(humanDate(item.time))+'</small></div></li>').join('')+'</ul>';
}

function adminView() {
  if (state.page === 'exams') {
    const filters = ['all','published','draft','closed'].map((filter) => '<button type="button" class="filter" data-action="filter" data-id="'+filter+'" aria-pressed="'+String(state.filter===filter)+'">'+(filter==='all'?'All exams':filter[0].toUpperCase()+filter.slice(1))+'</button>').join('');
    const shown = state.filter==='all'?state.exams:state.exams.filter((exam) => exam.status===state.filter);
    return pageHead('Exams','Create questions, publish exams and share access codes.')+
      panel('Exam library', '', '<div class="filters" aria-label="Filter exams">'+filters+'</div>'+examTable(shown,true));
  }
  if (state.page === 'attempts' || state.page === 'integrity') return adminAttempts(state.page==='integrity');
  const liveCount = state.exams.filter((exam) => exam.status==='published').length;
  const events = state.attempts.reduce((sum, attempt) => sum+attemptEvents(attempt).length, 0);
  const submitted = state.attempts.filter((attempt) => attempt.status==='submitted').length;
  return hero(true)+'<section class="metrics" aria-label="Workspace metrics">'+
    metric('Total exams',state.exams.length,'file')+metric('Published exams',liveCount,'calendar','green')+
    metric('Submissions',submitted,'users','blue')+metric('Integrity flags',events,'shield','amber')+
    '</section><div class="columns">'+panel('Exams','Manage assessments in your workspace.',examTable(state.exams.slice(0,5)),button('All exams','navigate',{id:'exams',small:true,style:'quiet'}))+
    panel('Recent activity','Student attempts and events.',activity(),button('Refresh','refresh', {icon:'refresh',small:true,square:true}))+'</div>';
}

function adminAttempts(integrity) {
  const exams = state.exams.filter((exam) => exam.status!=='draft');
  const attempts = state.attempts.filter((attempt) => (state.scope==='all' || attempt.examId===state.scope) && (!integrity || attemptEvents(attempt).length))
    .sort((first, second) => (second.submittedAt || second.startedAt)-(first.submittedAt || first.startedAt));
  const rows = attempts.map((attempt) => {
    const exam = state.exams.find((item) => item.id===attempt.examId);
    const submitted = attempt.status === 'submitted';
    return '<tr><td><span class="table-name">'+esc(attempt.studentName)+'</span><span class="table-sub">'+esc(humanDate(attempt.startedAt))+'</span></td>'+
      '<td>'+esc(exam?.title || 'Exam')+'</td><td>'+(submitted?badge('Submitted','green'):attempt.status==='blocked'?badge('Blocked','amber'):badge('In progress','violet'))+'</td>'+
      '<td>'+(submitted?esc(attempt.score)+' / '+esc(attempt.total):'—')+'</td><td>'+badge(attemptEvents(attempt).length,attemptEvents(attempt).length?'amber':'')+'</td>'+
      '<td>'+button('Review','review',{id:attempt.id,small:true})+'</td></tr>';
  });
  const filter = '<div class="filters"><label class="field">Exam<select data-control="scope"><option value="all">All exams</option>'+exams.map((exam) => '<option value="'+esc(exam.id)+'" '+(exam.id===state.scope?'selected':'')+'>'+esc(exam.title)+'</option>').join('')+'</select></label></div>';
  return pageHead(integrity?'Integrity':'Attempts',integrity?'Review browser and camera events recorded during attempts.':'Track exam progress and review submitted scores.')+
    panel(integrity?'Flagged attempts':'Student attempts','',filter+(rows.length?table(['Student','Exam','Status','Score','Flags','Actions'],rows):empty(integrity?'No integrity flags':'No attempts yet',integrity?'Flagged events will appear here for review.':'Attempts will appear when students start an exam.','users')),
    button('Refresh','refresh',{icon:'refresh',small:true}));
}

function studentExamCard(exam) {
  const attempt = exam.attempt;
  const submitted = attempt?.status==='submitted';
  const blocked = attempt?.status==='blocked';
  const running = attempt?.status==='in_progress';
  const status = submitted?badge('Submitted','green'):blocked?badge('Blocked','amber'):running?badge('In progress','violet'):exam.status==='published'?badge('Available','green'):badge('Closed','amber');
  const action = submitted||blocked?button('View result','result',{id:attempt.id,small:true}):running?button('Resume exam','open-exam',{id:exam.id,style:'primary',small:true}):exam.status==='published'?button('Open exam','open-exam',{id:exam.id,style:'primary',small:true}):'';
  return '<article class="exam-card"><div class="card-top"><span class="list-icon">'+icons('file')+'</span>'+status+'</div><h3>'+esc(exam.title)+'</h3><p>'+esc(exam.description || exam.subject || 'Multiple-choice assessment')+'</p>'+
    '<div class="exam-meta"><span>'+icons('clock')+esc(exam.duration)+' min</span><span>'+icons('file')+esc(exam.questionCount)+(exam.questionCount===1?' question':' questions')+'</span>'+(exam.cameraRequired?'<span>'+icons('camera')+'Camera required</span>':'')+'</div>'+
    '<div>'+action+'</div></article>';
}

function studentView() {
  const exams = state.exams;
  const submitted = exams.filter((exam) => terminal(exam.attempt));
  const available = exams.filter((exam) => exam.status==='published' && !exam.attempt);
  const running = exams.filter((exam) => exam.attempt?.status==='in_progress');
  if (state.page === 'results') {
    const rows = submitted.map((exam) => '<tr><td>'+examTitle(exam)+'</td><td>'+esc(humanDate(exam.attempt.submittedAt))+'</td><td>'+(exam.attempt.status==='blocked'?'Under review':esc(exam.attempt.score)+' / '+esc(exam.attempt.total))+'</td><td>'+button('View result','result',{id:exam.attempt.id,small:true})+'</td></tr>');
    return pageHead('Results','Review your completed assessments.')+panel('Completed exams','',rows.length?table(['Exam','Submitted','Score','Actions'],rows):empty('No results yet','Your score appears here after you submit an exam.','results'));
  }
  const cards = exams.length?'<div class="exam-grid">'+exams.map(studentExamCard).join('')+'</div>':empty('No exams yet','Enter an access code from your administrator to join an exam.','book');
  if (state.page === 'exams') return pageHead('My exams','Browse joined exams and resume an active attempt.')+panel('Exam library','',cards);
  return hero(false)+'<section class="metrics" aria-label="Exam progress">'+metric('Joined exams',exams.length,'file')+metric('Available',available.length,'calendar','green')+
    metric('In progress',running.length,'clock','blue')+metric('Completed',submitted.length,'check','violet')+'</section>'+
    panel('Your exams','Choose an exam to view its requirements.',cards,button('My exams','navigate',{id:'exams',small:true,style:'quiet'}));
}

async function refresh() {
  const data = await api('/exams');
  state.exams = data.exams;
  state.attempts = [];
  if (state.user.role==='admin') {
    const results = await Promise.allSettled(state.exams.filter((exam) => exam.status!=='draft').map((exam) => api('/exams/'+encodeURIComponent(exam.id)+'/attempts')));
    for (const result of results) {
      if (result.status==='fulfilled') state.attempts.push(...result.value.attempts);
    }
    if (results.some((result) => result.status==='rejected')) notify('Some attempt records could not be loaded.');
  }
}

function dashboard() {
  const admin = state.user.role === 'admin';
  shell(admin?adminView():studentView());
}

function openDialog(title, subtitle, body, wide = false) {
  dialog.classList.toggle('wide',wide);
  dialog.innerHTML = '<header class="dialog-head"><div><h2 id="dialog-title">'+esc(title)+'</h2>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div>'+
    button('Close dialog','dismiss',{icon:'close',small:true,square:true})+'</header><div class="dialog-body">'+body+'</div>';
  if (!dialog.open) dialog.showModal();
}

function formError(message = '') {
  return '<div class="form-error" role="alert"'+(message?'':' hidden')+'>'+esc(message)+'</div>';
}

function showError(container, message) {
  const target = element('.form-error', container);
  if (!target) return notify(message);
  target.textContent = message;
  target.hidden = false;
}

function formActions(label, icon = '') {
  return '<div class="dialog-actions">'+button('Cancel','dismiss')+button(label,'',{style:'primary',icon,type:'submit'})+'</div>';
}

function confirmAction(title, body, label, action, id = '') {
  openDialog(title, '', '<p>'+esc(body)+'</p><div class="dialog-actions">'+button('Cancel','dismiss')+button(label,action,{style:'primary',id})+'</div>');
}

function examBuilder(exam) {
  const title = exam?'Edit exam draft':'Create exam';
  const exams = exam?.questions?.length ? exam.questions : [{text:'',options:['','','',''],correct:0}];
  openDialog(title,'Add questions and mark one correct answer for each.', '<form data-form="exam" data-id="'+esc(exam?.id)+'" class="fields">'+formError()+
    '<label class="field">Exam title<input name="title" required maxlength="100" placeholder="e.g. Computer Science Fundamentals" value="'+esc(exam?.title)+'"></label>'+
    '<div class="form-row"><label class="field">Subject<input name="subject" required maxlength="60" value="'+esc(exam?.subject)+'" placeholder="e.g. Computer Science"></label>'+
    '<label class="field">Duration in minutes<input name="duration" type="number" min="1" max="180" required value="'+esc(exam?.duration ?? 30)+'"></label></div>'+
    '<label class="field">Instructions<textarea name="description" maxlength="1000" placeholder="What should students know before starting?">'+esc(exam?.description)+'</textarea></label>'+
    '<label class="check-field"><input name="cameraRequired" type="checkbox" '+(exam?.cameraRequired?'checked':'')+'>Require a camera check and preview during the exam</label>'+
    '<label class="field">Additional AI hostnames for managed browsers<textarea name="aiBrowserDomains" maxlength="12750" placeholder="assistant.example.edu">'+esc((exam?.aiBrowserDomains || []).join('\n'))+'</textarea><small>Optional. Enter one hostname per line. ExamLink also checks its built-in AI hostnames.</small></label>'+
    '<div class="question-builder" id="question-builder">'+exams.map(questionEditor).join('')+'</div><div>'+button('Add question','add-question',{icon:'plus'})+'</div>'+
    formActions(exam?'Save changes':'Save draft')+'</form>',true);
}

function questionEditor(question, index) {
  const options = Array.from({length:4}, (_, optionIndex) => {
    const letter = 'ABCD'[optionIndex];
    return '<label class="field">Option '+letter+'<input data-option required maxlength="300" value="'+esc(question.options?.[optionIndex])+'" placeholder="Answer choice '+letter+'"></label>';
  }).join('');
  return '<fieldset class="form-question"><legend>Question '+(index+1)+'</legend><label class="field">Question text<textarea data-question required maxlength="1000" placeholder="Type the question">'+esc(question.text)+'</textarea></label>'+
    '<div class="option-edit">'+options+'</div><div class="form-row"><label class="field">Correct option<select data-correct>'+Array.from({length:4},(_, choice) => '<option value="'+choice+'"'+(question.correct===choice?' selected':'')+'>'+('ABCD'[choice])+'</option>').join('')+
    '</select></label><div class="dialog-actions">'+button('Remove question','remove-question',{style:'quiet',small:true})+'</div></div></fieldset>';
}

function renumberQuestions() {
  const groups = [...dialog.querySelectorAll('.form-question')];
  groups.forEach((group,index) => {
    element('legend', group).textContent = 'Question '+(index+1);
    element('[data-action="remove-question"]',group).disabled = groups.length===1;
  });
}

function joinDialog() {
  openDialog('Join an exam','Ask your administrator for the exam access code.', '<form data-form="join" class="fields">'+formError()+
    '<label class="field">Access code<input name="code" required maxlength="48" autocomplete="off" autocapitalize="characters" placeholder="Enter access code"></label>'+formActions('Join exam','key')+'</form>');
  element('[name="code"]', dialog).focus();
}

function displayReview(entry) {
  const events = attemptEvents(entry);
  const items = events.map((event) => '<li><span class="list-icon amber">'+icons('alert')+'</span><div><strong>'+esc(eventLabels[event.type] || 'Integrity flag')+'</strong><small>'+esc(humanDate(event.at))+'</small></div></li>').join('');
  openDialog('Review attempt',entry.studentName,'<div class="exam-meta"><span>'+icons('clock')+esc(humanDate(entry.startedAt))+'</span>'+ (entry.status==='submitted'?'<span>'+icons('results')+esc(entry.score)+' / '+esc(entry.total)+'</span>':'')+'</div>'+
    (entry.reviewReason||entry.submissionReason?'<p>'+esc(entry.reviewReason||entry.submissionReason)+'</p>':'')+
    (items?'<p>Review flagged events in context.</p><ul class="activity">'+items+'</ul>':empty('No integrity flags','This attempt has no recorded integrity events.','shield')));
}

function releaseStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function setupExam(exam) {
  clearTimeout(pairingTimer);
  state.setupCamera = null;
  const resume = exam.attempt?.status === 'in_progress';
  const requiresPair = exam.examLinkRequired && !resume;
  const cameraCopy = exam.cameraRequired ? '<li>'+icons('camera')+'Camera access is required. Video stays on this device. A camera interruption is logged for review.</li>' : '';
  const checks = '<ul class="exam-checks"><li>'+icons('clock')+esc(exam.duration)+(exam.duration===1?' minute':' minutes')+' · '+esc(exam.questionCount)+(exam.questionCount===1?' multiple-choice question':' multiple-choice questions')+'</li>'+
    '<li>'+icons('shield')+'Leaving this tab or exiting fullscreen is logged for review. The timer keeps running if you leave.</li>'+cameraCopy+'</ul>';
  const consent = exam.cameraRequired&&!exam.examLinkCamera?'<video class="camera-video" id="setup-preview" autoplay muted playsinline hidden aria-label="Camera preview"></video>'+
    '<div class="dialog-actions" style="justify-content:flex-start">'+button('Enable camera','enable-camera',{icon:'camera'})+'</div>':'';
  const phone = requiresPair ? '<section class="examlink-check" aria-label="ExamLink phone check-in"><h3>Android phone check-in</h3>'+
    '<p role="status" id="examlink-status">Pair your Android phone to start this exam.</p><div id="examlink"></div>'+
    '<div class="dialog-actions">'+button('Pair phone','pair-phone',{id:exam.id})+
    '<button type="button" class="btn btn-light" data-action="repair-phone" data-id="'+esc(exam.id)+'" hidden>Get a new QR code</button></div></section>' : '';
  openDialog(exam.title,resume?'Resume your attempt':'Before you begin',formError()+
    (exam.description?'<p style="margin-bottom:12px">'+esc(exam.description)+'</p>':'')+checks+consent+phone+
    '<div class="dialog-actions">'+button('Cancel','dismiss')+button(resume?'Resume exam':'Start exam','start',{style:'primary',id:exam.id})+'</div>');
  if (requiresPair) element('[data-action="start"]',dialog).dataset.requiresPair = 'true';
  updateStartAvailability();
}

function updateStartAvailability() {
  const start = element('[data-action="start"]',dialog);
  if (!start) return;
  const cameraMissing = element('#setup-preview',dialog) && !state.setupCamera?.getVideoTracks().some(track => track.readyState === 'live');
  start.disabled = Boolean(cameraMissing || (start.dataset.requiresPair && !start.dataset.pairReady));
}

async function pairPhone(exam, replace) {
  const container = element('#examlink',dialog);
  const status = element('#examlink-status',dialog);
  const start = element('[data-action="start"]',dialog);
  clearTimeout(pairingTimer);
  container.replaceChildren();
  delete start.dataset.pairReady;
  updateStartAvailability();
  status.textContent = 'Preparing your pairing session…';
  const path = '/exams/'+encodeURIComponent(exam.id);
  let pairing;
  try {
    pairing = await api(path+(replace?'/repair':'/pair'),'POST',{});
  } catch (error) {
    status.textContent = 'Pairing could not start. Try again.';
    throw error;
  }
  if (!dialog.open || !container.isConnected) return;
  const mount = document.createElement('div');
  mount.dataset.sessionId = pairing.sessionId;
  container.append(mount);
  element('[data-action="repair-phone"]',dialog).hidden = false;
  element('[data-action="pair-phone"]',dialog).hidden = true;
  element('.form-error',dialog).hidden = true;
  status.textContent = 'Scan the QR code with your Android phone.';
  const active = () => dialog.open && mount.isConnected;
  let checking = false;
  const check = async () => {
    if (!active() || checking) return;
    checking = true;
    clearTimeout(pairingTimer);
    try {
      const {state: remoteState} = await api(path+'/pair');
      if (!active()) return;
      if (remoteState === 'in_progress') {
        start.dataset.pairReady = 'true';
        status.textContent = 'Phone check-in confirmed. You can start the exam.';
      } else {
        delete start.dataset.pairReady;
        status.textContent = remoteState === 'camera_unavailable' ? 'Allow camera access in the ExamLink panel to continue.' :
          ['cancelled','expired','completed','submitted','submission_required','blocked'].includes(remoteState)
            ? 'This pairing is no longer available. Get a new QR code.' : 'Waiting for the Android phone check-in.';
      }
      updateStartAvailability();
    } catch {
      if (active()) status.textContent = 'Reconnecting to ExamLink…';
    } finally {
      checking = false;
      if (active()) pairingTimer = setTimeout(check, 3500);
    }
  };
  try {
    const forward = (kind, event) => {
      if (liveExamLink?.id === pairing.sessionId) liveExamLink[kind](event);
      else check();
    };
    await mountExamLink(mount, pairing, event => forward('check', event),
      event => forward('submit', event), event => forward('block', event));
    check();
  } catch (error) {
    if (active()) {
      element('[data-action="pair-phone"]',dialog).hidden = false;
      status.textContent = 'ExamLink panel could not load. Try again.';
    }
    throw error;
  }
}

function monitorExamLink(pairing, attemptId) {
  clearTimeout(proctorTimer);
  element('#examlink-monitor')?.remove();
  liveExamLink = null;
  if (!pairing) return;
  const monitor = document.createElement('details');
  monitor.id = 'examlink-monitor';
  monitor.className = 'examlink-monitor';
  monitor.innerHTML = '<summary>ExamLink phone connection</summary><div id="examlink"></div>';
  document.body.append(monitor);
  const active = () => monitor.isConnected && state.attempt?.id === attemptId && examActive();
  const requestSubmit = event => { if (active() && (!event || event.sessionId===pairing.sessionId)) submitExam(false, true); };
  const verifyBlock = async event => {
    if (!active() || event?.sessionId !== pairing.sessionId) return;
    try {
      const result = await api('/attempts/'+encodeURIComponent(attemptId)+'/block','POST',{});
      if (active() && result.attempt?.status==='blocked') finishExam(result.attempt);
    } catch { /* The next server status check retries verification. */ }
  };
  let checking = false;
  const check = async () => {
    if (!active() || checking) return;
    checking = true;
    clearTimeout(proctorTimer);
    try {
      const {state: remoteState, attempt} = await api('/attempts/'+encodeURIComponent(attemptId)+'/proctor');
      if (!active()) return;
      if (terminal(attempt)) finishExam(attempt);
      else if (remoteState === 'submission_required') requestSubmit();
      else if (remoteState === 'camera_unavailable' || state.cameraPaused) {
        state.cameraPaused = remoteState === 'camera_unavailable';
        examWarning(state.cameraPaused ? 'Camera unavailable. Answers are paused. Restore camera access or contact your administrator for review.' : '');
        const answers = element('.picker');
        if (answers) answers.disabled = state.cameraPaused;
        if (state.cameraPaused) monitor.open = true;
      }
    } catch {
      // Keep autosaving and retry the connection on the next poll.
    } finally {
      checking = false;
      if (active()) proctorTimer = setTimeout(check, 6000);
    }
  };
  liveExamLink = {id:pairing.sessionId,check,submit:requestSubmit,block:verifyBlock};
  const previous = element('#examlink',dialog);
  const oldMount = previous?.firstElementChild;
  const target = element('#examlink',monitor);
  if (oldMount?.dataset.sessionId===pairing.sessionId && typeof target.moveBefore==='function') target.moveBefore(oldMount,null);
  else mountExamLink(target, pairing, check, requestSubmit, verifyBlock).catch(() => {});
  previous?.remove();
  check();
}

async function enableCamera() {
  const setupVideo = element('#setup-preview',dialog);
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access needs HTTPS or localhost and a supported browser.');
  const stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:480},height:{ideal:270},facingMode:'user'}});
  if (!dialog.open || element('#setup-preview',dialog)!==setupVideo) {
    releaseStream(stream);
    return;
  }
  if (!stream.getVideoTracks().some((track) => track.readyState==='live')) {
    releaseStream(stream);
    throw new Error('No live camera was available. Reconnect it and try again.');
  }
  releaseStream(state.setupCamera);
  state.setupCamera = stream;
  setupVideo.srcObject = stream;
  setupVideo.hidden = false;
  element('[data-action="enable-camera"]',dialog).textContent = 'Camera ready';
  updateStartAvailability();
  element('.form-error',dialog).hidden = true;
}

async function askFullscreen() {
  if (!document.documentElement.requestFullscreen) return false;
  if (document.fullscreenElement) return true;
  try {
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}

function examWarning(message) {
  state.examNotice = message;
  const area = element('#exam-warning');
  if (area) {
    area.textContent = message;
    area.hidden = !message;
  }
}

function attachCamera(stream) {
  state.media = stream;
  if (!stream) return;
  const tracks = stream.getVideoTracks();
  tracks.forEach((track) => track.addEventListener('ended', () => {
    if (state.media !== stream || state.attempt?.status !== 'in_progress') return;
    logEvent('camera_interrupted');
    examWarning('Camera interrupted. Reconnect your camera to continue.');
    const reconnect = element('[data-action="reconnect-camera"]');
    if (reconnect) reconnect.hidden = false;
  }, {once:true}));
  const video = element('#exam-camera');
  if (video) video.srcObject = stream;
}

async function startExam(exam) {
  const stream = state.setupCamera;
  if (exam.cameraRequired && !exam.examLinkCamera && !stream?.getVideoTracks().some((track) => track.readyState==='live')) {
    throw new Error('Enable your camera before starting this exam.');
  }
  const fullscreen = askFullscreen();
  try {
    const data = exam.attempt?.status==='in_progress'
      ? await api('/attempts/'+encodeURIComponent(exam.attempt.id))
      : await api('/exams/'+encodeURIComponent(exam.id)+'/start','POST',{});
    state.setupCamera = null;
    state.exam = data.exam;
    state.attempt = data.attempt;
    state.index = Math.max(0, data.exam.questions?.findIndex((_, index) => !Object.hasOwn(data.attempt.answers, index)) ?? 0);
    state.pendingAnswers = Promise.resolve();
    state.pendingEvents = Promise.resolve();
    answerRetries.clear();
    state.examNotice = '';
    dialog.close();
    if (terminal(data.attempt)) {
      releaseStream(stream);
      await fullscreen;
      finishExam(data.attempt);
      return;
    }
    state.fullscreenStarted = await fullscreen;
    state.cameraPaused = false;
    state.media = stream;
    examView();
    attachCamera(stream);
    monitorExamLink(data.pairing, data.attempt.id);
    if (!state.fullscreenStarted) examWarning('Fullscreen is unavailable. Keep this tab open while taking your exam.');
    if (stream && !stream.getVideoTracks().some((track) => track.readyState==='live')) {
      logEvent('camera_interrupted');
      examWarning('Camera interrupted. Reconnect your camera to continue.');
    }
    clearInterval(attemptTimer);
    attemptTimer = setInterval(tick, 500);
    tick();
  } catch (error) {
    await fullscreen;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    throw error;
  }
}

function examView() {
  const {attempt, exam, index} = state;
  const question = exam.questions[index];
  const answers = attempt.answers;
  const chosen = answers[index];
  const count = exam.questions.length;
  const questionBody = '<div id="exam-warning" class="form-error exam-warning" role="status"'+(state.examNotice?'':' hidden')+'>'+esc(state.examNotice)+'</div>'+
    badge('Question '+(index+1)+' of '+count,'violet')+'<h1 id="current-question" tabindex="-1">'+esc(question.text)+'</h1><fieldset class="picker" aria-labelledby="current-question"'+(state.cameraPaused?' disabled':'')+'>'+question.options.map((option, choice) =>
      '<label class="answer"><input type="radio" name="answer" data-control="answer" value="'+choice+'" '+(choice===chosen?'checked':'')+'><span class="answer-letter">'+('ABCD'[choice])+'.</span><span>'+esc(option)+'</span></label>').join('')+'</fieldset>';
  const camera = exam.cameraRequired&&!exam.examLinkCamera?'<section class="panel"><h2>Camera preview</h2><video id="exam-camera" autoplay muted playsinline class="camera-video" aria-label="Camera preview"></video>'+
    '<div style="margin-top:9px"><button type="button" class="btn btn-light btn-small" data-action="reconnect-camera" '+(state.media?.getVideoTracks().some((track)=>track.readyState==='live')?'hidden':'')+'>Reconnect camera</button></div></section>':'';
  const previous = index>0 ? button('Previous','question',{id:String(index-1)}) : '<button type="button" class="btn btn-light" disabled>Previous</button>';
  const next = index<count-1 ? button('Next question','question',{id:String(index+1),style:'primary'}) : button('Review and submit','confirm-submit',{style:'primary'});
  const oldStatus = element('#save-state')?.textContent ?? 'Answers save automatically';
  app.innerHTML = '<div class="exam-shell"><header class="exam-top">'+brand()+'<div class="exam-top-actions"><div class="timer">'+icons('clock')+'<span id="time-left" aria-label="Time remaining">—</span></div>'+
    button('Fullscreen','fullscreen',{icon:'screen',small:true,square:true})+button('Submit exam','confirm-submit',{style:'primary',small:true})+'</div></header>'+
    '<main class="exam-layout" id="main-content"><section class="panel question-panel">'+questionBody+
    '<nav class="exam-nav" aria-label="Question controls">'+previous+'<span class="save-state" id="save-state" role="status">'+esc(oldStatus)+'</span>'+next+'</nav></section>'+
    '<aside class="exam-side"><section class="panel"><h2>Question navigator</h2><p class="progress-text" id="answer-count"></p><div class="progress" aria-hidden="true"><span id="answer-progress"></span></div><nav class="palette" id="question-palette" aria-label="Questions"></nav></section>'+camera+'</aside></main></div>';
  updatePalette();
  const video = element('#exam-camera');
  if (video && state.media) video.srcObject = state.media;
  tick();
}

function updatePalette() {
  const {answers} = state.attempt;
  const count = state.exam.questions.length;
  const answered = Object.keys(answers).length;
  element('#answer-count').textContent = answered+' of '+count+' answered';
  element('#answer-progress').style.width = (100*answered/count)+'%';
  element('#question-palette').innerHTML = state.exam.questions.map((_, index) => {
    const done = Object.hasOwn(answers,index);
    return '<button class="btn btn-light '+(done?'answered':'')+'" type="button" aria-label="Question '+(index+1)+(done?', answered':'')+'"'+(index===state.index?' aria-current="step"':'')+
      ' data-action="question" data-id="'+index+'">'+(index+1)+'</button>';
  }).join('');
}

function tick() {
  const {attempt} = state;
  if (attempt?.status!=='in_progress') return;
  const target = element('#time-left');
  if (!target) return;
  const seconds = Math.max(0, Math.ceil((attempt.deadline-Date.now())/1000));
  const minutes = Math.floor(seconds/60);
  const display = minutes+':'+String(seconds%60).padStart(2,'0');
  if (target.textContent!==display) target.textContent = display;
  target.parentElement.classList.toggle('urgent',seconds<=60);
  if (!seconds && !state.submitting) submitExam(true);
}

function saveStatus(message) {
  const status = element('#save-state');
  if (status) status.textContent = message;
}

function saveAnswer(index, choice) {
  const attempt = state.attempt;
  attempt.answers[index] = choice;
  updatePalette();
  saveStatus('Saving…');
  queueAnswer(attempt.id, index, choice);
}

const answerRetries = new Map();

function queueAnswer(id, index, choice, retry = false) {
  const key = String(index);
  answerRetries.set(key, choice);
  state.pendingAnswers = state.pendingAnswers.then(async () => {
    if (state.attempt?.id!==id || state.attempt.status!=='in_progress') return;
    if (answerRetries.get(key)!==choice) return;
    try {
      const {attempt} = await api('/attempts/'+encodeURIComponent(id)+'/answers','PUT',{index,choice});
      if (terminal(attempt)) {
        finishExam(attempt);
        return;
      }
      if (answerRetries.get(key)===choice) answerRetries.delete(key);
      saveStatus(answerRetries.size?'Saving…':'Answer saved');
    } catch {
      saveStatus('Answer not saved');
      if (!retry) examWarning('An answer could not be saved. It will retry when you submit.');
    }
  });
}

function logEvent(type) {
  if (state.attempt?.status!=='in_progress' || state.submitting) return;
  const id = state.attempt.id;
  state.pendingEvents = state.pendingEvents.then(async () => {
    if (state.attempt?.id!==id || state.attempt.status!=='in_progress') return;
    try {
      const {attempt} = await api('/attempts/'+encodeURIComponent(id)+'/events','POST',{type});
      if (terminal(attempt)) finishExam(attempt);
    } catch {
      notify('An integrity event could not be sent.');
    }
  });
}

function confirmSubmit() {
  const count = state.exam.questions.length-Object.keys(state.attempt.answers).length;
  const message = count===0?'All questions are answered. Submit your exam to see your score.':'You have '+count+' unanswered '+(count===1?'question':'questions')+'. Submit now or return to your exam.';
  confirmAction('Submit exam?',message,'Submit exam','submit');
}

async function submitExam(expired = false, required = false) {
  const attempt = state.attempt;
  if (state.submitting || attempt?.status!=='in_progress') return;
  state.submitting = true;
  if (dialog.open) dialog.close();
  document.querySelectorAll('[data-control="answer"], [data-action="confirm-submit"]').forEach((target) => target.disabled = true);
  try {
    await Promise.all([state.pendingAnswers,state.pendingEvents]);
    if (state.attempt?.id!==attempt.id || state.attempt.status==='submitted') return;
    for (const [index, choice] of answerRetries) queueAnswer(attempt.id,Number(index),choice,true);
    await state.pendingAnswers;
    if (state.attempt?.id!==attempt.id || state.attempt.status==='submitted') return;
    if (!expired && !required && answerRetries.size) {
      examWarning('Some answers are still unsaved. Check your connection and try submitting again.');
      return;
    }
    const data = await api('/attempts/'+encodeURIComponent(attempt.id)+'/submit','POST',
      {required, ...(required ? {answers: state.attempt.answers} : {})});
    finishExam(data.attempt);
    if (data.completionPending) retryExamLinkCompletion(attempt.id);
  } catch (error) {
    examWarning(error.message);
    if (expired) {
      clearInterval(attemptTimer);
      attemptTimer = setInterval(tick, 5000);
    }
  } finally {
    state.submitting = false;
    document.querySelectorAll('[data-control="answer"], [data-action="confirm-submit"]').forEach((target) => target.disabled = false);
  }
}

function finishExam(attempt) {
  clearInterval(attemptTimer);
  clearTimeout(proctorTimer);
  element('#examlink-monitor')?.remove();
  liveExamLink = null;
  state.attempt = attempt;
  state.fullscreenStarted = false;
  if (dialog.open) dialog.close();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  releaseStream(state.media);
  state.media = null;
  answerRetries.clear();
  const title = state.exam?.title || 'Exam result';
  const result = attempt.status==='blocked'
    ? '<p>'+esc(attempt.reviewReason || 'Contact your exam administrator for review.')+'</p><p>Your saved answers are available for review.</p>'
    : '<div class="result-score">'+esc(attempt.score)+' / '+esc(attempt.total)+'</div><p>Correct answers</p>';
  app.innerHTML = '<div class="exam-shell"><header class="exam-top">'+brand()+'</header><main class="content" id="main-content"><section class="panel result-panel">'+
    (attempt.status==='blocked'?badge('Blocked','amber'):badge('Submitted','green'))+'<h1 style="margin-top:10px">'+esc(title)+'</h1>'+result+
    '<div class="dialog-actions" style="justify-content:flex-start">'+button('Back to results','back-results',{style:'primary'})+'</div></section></main></div>';
}

function retryExamLinkCompletion(attemptId, retries = 3) {
  if (!retries) return;
  setTimeout(async () => {
    try {
      const result = await api('/attempts/'+encodeURIComponent(attemptId));
      if (!result.completionPending) return;
    } catch {
      // The backend will also retry when the candidate reopens the result.
    }
    retryExamLinkCompletion(attemptId, retries - 1);
  }, 3000);
}

async function enterSession(data) {
  state.user = data.user;
  state.demo = data.demo ?? state.demo;
  state.page = 'overview';
  state.scope = 'all';
  state.filter = 'all';
  if (state.user) {
    await refresh();
    dashboard();
  } else {
    state.register = false;
    authView();
  }
}

async function boot() {
  try {
    await enterSession(await api('/session'));
  } catch (error) {
    app.innerHTML = '<main id="main-content" class="boot"><h1>Could not load ProctorLab</h1><p>'+esc(error.message)+'</p>'+button('Try again','boot',{style:'primary',icon:'refresh'})+'</main>';
  }
}

async function handleForm(form) {
  const values = Object.fromEntries(new FormData(form));
  const action = form.dataset.form;
  if (action==='login' || action==='register') {
    await enterSession(await api('/'+action,'POST',values));
    return;
  }
  if (action==='join') {
    await api('/join','POST',{code:values.code.trim()});
    await refresh();
    dialog.close();
    state.page = 'exams';
    dashboard();
    notify('Exam added to your dashboard.');
    return;
  }
  const id = form.dataset.id;
  const questions = [...form.querySelectorAll('.form-question')].map((group) => ({
    text:element('[data-question]',group).value.trim(),
    options:[...group.querySelectorAll('[data-option]')].map((input) => input.value.trim()),
    correct:Number(element('[data-correct]',group).value)
  }));
  const payload = {
    title:values.title.trim(), subject:values.subject.trim(), duration:Number(values.duration),
    description:values.description.trim(), cameraRequired:values.cameraRequired==='on',
    aiBrowserDomains:values.aiBrowserDomains.split(/[\s,]+/).filter(Boolean), questions
  };
  await api(id?'/exams/'+encodeURIComponent(id):'/exams',id?'PUT':'POST',payload);
  await refresh();
  dialog.close();
  state.page = 'exams';
  state.filter = 'all';
  dashboard();
  notify(id?'Draft updated.':'Exam draft created.');
}

async function handleAction(target) {
  const {action, id} = target.dataset;
  const exam = state.exams.find((item) => item.id===id);
  switch (action) {
    case 'boot':
      await boot();
      break;
    case 'auth-toggle':
      state.register = !state.register;
      authView();
      element('form input')?.focus();
      break;
    case 'demo':
      await enterSession(await api('/login','POST',{username:id,password:demoPasswords[id]}));
      break;
    case 'logout':
      await enterSession(await api('/logout','POST',{}));
      break;
    case 'navigate':
      if (['overview','attempts','integrity','results'].includes(id)) await refresh();
      state.page = id;
      state.scope = 'all';
      state.filter = 'all';
      dashboard();
      element('#main-content')?.focus();
      break;
    case 'filter':
      state.filter = id;
      dashboard();
      element('[data-action="filter"][aria-pressed="true"]')?.focus();
      break;
    case 'refresh':
      await refresh();
      dashboard();
      notify('Dashboard updated.');
      break;
    case 'new-exam':
    case 'edit-exam':
      examBuilder(exam);
      renumberQuestions();
      break;
    case 'add-question': {
      const builder = element('#question-builder',dialog);
      if (builder.children.length >= 100) throw new Error('An exam can contain up to 100 questions.');
      builder.insertAdjacentHTML('beforeend', questionEditor({options:['','','',''],correct:0},builder.children.length));
      renumberQuestions();
      element('[data-question]',builder.lastElementChild).focus();
      break;
    }
    case 'remove-question':
      target.closest('.form-question').remove();
      renumberQuestions();
      element('[data-action="add-question"]',dialog).focus();
      break;
    case 'publish':
      confirmAction('Publish exam?','Students can use the access code to join after publishing.','Publish exam','set-published',id);
      break;
    case 'close-exam':
      confirmAction('Close exam?','Closing prevents new attempts. Students can finish attempts that are already in progress.','Close exam','set-closed',id);
      break;
    case 'set-published':
    case 'set-closed': {
      const status = action==='set-published'?'published':'closed';
      await api('/exams/'+encodeURIComponent(id)+'/status','POST',{status});
      await refresh();
      dialog.close();
      state.filter = 'all';
      dashboard();
      notify('Exam '+status+'.');
      break;
    }
    case 'copy-code':
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(exam.code);
          notify('Access code copied.');
          break;
        } catch {
          // Fall back to showing a selectable code.
        }
      }
      openDialog('Exam access code','Share this code with your students.','<label class="field">Access code<input readonly value="'+esc(exam.code)+'"></label>');
      element('input',dialog).select();
      break;
    case 'exam-attempts':
      await refresh();
      state.page = 'attempts';
      state.scope = id;
      dashboard();
      break;
    case 'review': {
      const entry = state.attempts.find((item) => item.id===id);
      if (entry) displayReview(entry);
      break;
    }
    case 'join':
      joinDialog();
      break;
    case 'dismiss':
      dialog.close();
      break;
    case 'open-exam':
      setupExam(exam);
      break;
    case 'pair-phone':
    case 'repair-phone':
      await pairPhone(exam, action === 'repair-phone');
      break;
    case 'enable-camera':
      await enableCamera();
      break;
    case 'reconnect-camera': {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a supported browser on HTTPS or localhost.');
      const stream = await navigator.mediaDevices.getUserMedia({audio:false,video:true});
      if (state.attempt?.status!=='in_progress') {
        releaseStream(stream);
        break;
      }
      releaseStream(state.media);
      attachCamera(stream);
      examWarning('');
      target.hidden = true;
      break;
    }
    case 'start':
      await startExam(exam);
      break;
    case 'question':
      if (state.submitting) break;
      state.index = Number(id);
      examView();
      element('#current-question').focus();
      break;
    case 'fullscreen':
      state.fullscreenStarted = await askFullscreen();
      if (!state.fullscreenStarted) examWarning('Fullscreen is unavailable in this browser window.');
      else if (state.examNotice.startsWith('Fullscreen')) examWarning('');
      break;
    case 'confirm-submit':
      confirmSubmit();
      break;
    case 'submit':
      await submitExam();
      break;
    case 'result': {
      const data = await api('/attempts/'+encodeURIComponent(id));
      state.exam = data.exam;
      finishExam(data.attempt);
      break;
    }
    case 'back-results':
      await refresh();
      state.exam = null;
      state.attempt = null;
      state.page = 'results';
      dashboard();
      break;
  }
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const synchronous = ['question','navigate','filter','dismiss','confirm-submit'].includes(action);
  if (!synchronous) button.disabled = true;
  try {
    await handleAction(button);
  } catch (error) {
    if (['enable-camera','reconnect-camera'].includes(action)) {
      const permission = error.name==='NotAllowedError' || error.name==='SecurityError';
      const message = permission?'Allow camera access in your browser. If you are using an embedded preview, open the site in its own browser tab.':
        error.name==='NotFoundError'?'No camera was found. Connect a camera and try again.':error.message;
      if (examActive()) examWarning(message);
      else showError(dialog,message);
    } else if (dialog.open) {
      showError(dialog,error.message);
    } else if (element('form',app)) {
      showError(app,error.message);
    } else {
      notify(error.message);
    }
  } finally {
    if (!synchronous) button.disabled = false;
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-form]');
  if (!form) return;
  event.preventDefault();
  const submit = element('[type="submit"]',form);
  const errorArea = element('.form-error',form);
  if (errorArea) errorArea.hidden = true;
  submit.disabled = true;
  try {
    await handleForm(form);
  } catch (error) {
    showError(form,error.message);
  } finally {
    submit.disabled = false;
  }
});

document.addEventListener('change', (event) => {
  const control = event.target.dataset.control;
  if (control==='scope') {
    state.scope = event.target.value;
    dashboard();
    element('[data-control="scope"]').focus();
  }
  if (control==='answer' && examActive() && !state.submitting) saveAnswer(state.index,Number(event.target.value));
});

function examActive() {
  return state.attempt?.status==='in_progress';
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState==='hidden' && examActive()) logEvent('tab_hidden');
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && state.fullscreenStarted && examActive()) {
    state.fullscreenStarted = false;
    logEvent('fullscreen_exit');
    examWarning('Fullscreen was exited and flagged for review.');
  }
});

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  clearTimeout(pairingTimer);
  releaseStream(state.setupCamera);
  state.setupCamera = null;
});

boot();
