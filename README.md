# ProctorLab

A web app for creating, taking, and reviewing multiple-choice exams.

## Open on this computer

1. Extract the ZIP and open a terminal in the extracted folder. You need Node.js 22.13 or later.
2. Run `npm start`. No dependencies need to be installed.
3. Open <http://127.0.0.1:4173>.

Choose a demo account on the sign-in page. In the Admin dashboard, create a draft, add your questions, then publish it to get the access code. Sign out and open the Student dashboard in the same browser profile to use that code. Computer Science Fundamentals is ready to try as soon as you sign in as a student.

## Use one shared workspace

Copy `.env.example` to `.env`, set `ADMIN_USERNAME` and a strong `ADMIN_PASSWORD` of at least 12 characters, and restart. The server uses a shared workspace once an admin password is configured. Each student can create their own account. The SQLite database is saved in `data/`.

For other devices, set `HOST=0.0.0.0`, put the service behind HTTPS, and set `APP_ORIGIN` to its HTTPS URL. Students must be able to reach that URL. Keep the `data/` directory on persistent storage. The sample exam is available in a fresh workspace.

## How proctoring works

The exam uses a server-enforced deadline and saves choices as the student answers. Admin can enable a pre-exam webcam check. The video stays on the student's device. The browser reports when an exam tab is hidden, fullscreen ends, or an active camera feed is interrupted. Admin can review these events next to the score. The events depend on browser signals and do not establish misconduct. There is no live video feed, recording, identity verification, or lockdown browser.

## ExamLink Android check-in

Set `EXAMLINK_API_KEY` as a server secret and `EXAMLINK_ORIGIN` to the exact allowlisted HTTPS origin serving ProctorLab. New attempts require an Android phone to complete ExamLink check-in when both settings are present. Use the candidate's existing ProctorLab login for QR pairing. A separate phone login is optional and is not configured.

The server confirms the pairing before revealing the exam questions. Students can replace an unstarted QR code from the pairing panel. ExamLink can request submission during an attempt. ProctorLab saves the answers and completes the linked session after both requested and normal submissions.

## Deploy to Vercel

Connect a dedicated Turso or Postgres database to this Vercel project. Vercel Functions use a shared database so students can join codes issued by the administrator from another browser or device. The local server uses SQLite.

Set these Production environment variables:

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. The runtime also accepts `POSTGRES_URL`. |
| `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` | Use these for Turso instead of the Postgres connection string. |
| `ADMIN_USERNAME` | Administrator username. Defaults to `admin`. |
| `ADMIN_PASSWORD` | Strong administrator password of at least 12 characters. |
| `EXAMLINK_API_KEY` | Server-only app key for `examlink.bandhuai.tech`. |
| `EXAMLINK_ORIGIN` | Exact allowlisted HTTPS production origin of this exam site. |
| `CRON_SECRET` | Secret used by the scheduled submission poll. |
| `EXAMLINK_BROWSER_EVENT_SECRET` | Optional credential issued to your trusted campus-managed browser backend. |

Import this repository on Vercel as an Other framework project. The deployment configuration serves `public/` and routes the API through a Node.js function. Set the production origin in the ExamLink project allowlist before pairing. A preview or custom domain must be explicitly configured if candidates will use it.

The default Vercel job runs `GET /api/internal/examlink-poll` daily. For prompt offline follow-up, configure a supported scheduler to call that endpoint more frequently with `Authorization: Bearer <CRON_SECRET>`, or increase the Vercel schedule on a plan that supports it. The candidate page also checks session status during the exam. Confirmed submission requests save and close the attempt, and the backend sends its stable submission receipt to ExamLink.

For verified top-level visits, the managed browser backend may submit `{attemptId, sessionId, eventId, hostname}` to `POST /api/internal/examlink-browser-detections` using `Authorization: Bearer <EXAMLINK_BROWSER_EVENT_SECRET>`. ExamLink classifies the hostname against its built-in AI list and the optional exact hostnames configured on the exam. This endpoint requires a separate managed browser integration to provide verified events.
