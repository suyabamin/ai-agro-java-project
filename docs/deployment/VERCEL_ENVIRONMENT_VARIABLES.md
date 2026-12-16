# AgroAI — Vercel Environment Variables Inventory

## Purpose
Complete inventory of environment variables for Vercel deployment, categorized by service and sensitivity.

**CRITICAL RULE**: Never commit `.env` files or expose secret values. Variables are set via Vercel Dashboard → Project Settings → Environment Variables.

---

## 1. Frontend Public Variables (Vercel Dashboard)

These variables are safe to set on Vercel because they either:
- Are public Firebase web configuration (obtainable from Firebase Console)
- Override the API base URL from localhost to production

| Variable | Required | Description | Source |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY` | ✅ | Firebase web API key | Firebase Console → Project Settings → General |
| `VITE_FIREBASE_AUTH_DOMAIN` | ✅ | Firebase Auth domain | Firebase Console → Project Settings → General |
| `VITE_FIREBASE_PROJECT_ID` | ✅ | Firebase project ID | Firebase Console → Project Settings → General |
| `VITE_FIREBASE_STORAGE_BUCKET` | ✅ | Firebase Storage bucket name | Firebase Console → Project Settings → General |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | ✅ | Firebase Cloud Messaging sender ID | Firebase Console → Project Settings → General |
| `VITE_FIREBASE_APP_ID` | ✅ | Firebase App ID | Firebase Console → Project Settings → General |
| `VITE_API_BASE_URL` | ✅ | **Production backend API base URL** — overrides localhost fallback | User sets via Vercel dashboard |

**Note**: `VITE_API_BASE_URL` currently defaults to `http://localhost:8080/api/v1` in `.env.example`. On Vercel, this **MUST** be set to the production backend URL (e.g., `https://your-backend.vercel.app/api/v1` or your custom domain).

---

## 2. Backend-Only Variables (NOT for Vercel Frontend)

These variables **MUST NOT** be set on the Vercel frontend deployment. They belong on the Spring Boot backend deployment:

| Variable | Service | Required | Description |
|---|---|---|---|
| `AGROAI_AI_SERVICE_KEY` | Backend | ✅ | Shared secret for backend↔AI-service authentication. Generate with: `python -c "import secrets; print(secrets.token_hex(32))"` |
| `AGROAI_ALLOWED_ORIGINS` | Backend | ✅ | Comma-separated CORS origins (e.g., `https://yourdomain.com,https://app.yourdomain.com`) |
| `AGROAI_STORAGE_PROVIDER` | Backend | Optional | `r2` | `gcs` | `local` | `none` (default). Production: `r2` or `gcs`. Development: `local`. Disabled: `none` |
| `AGROAI_GCS_BUCKET_NAME` | Backend | Optional (if `AGROAI_STORAGE_PROVIDER=gcs`) | Google Cloud Storage bucket name for image storage |
| `AGROAI_R2_ENDPOINT` | Backend | Optional (if using R2) | R2 endpoint URL |
| `AGROAI_R2_ACCESS_KEY_ID` | Backend | Optional (if using R2) | R2 access key ID |
| `AGROAI_R2_SECRET_ACCESS_KEY` | Backend | Optional (if using R2) | R2 secret access key **(NEVER expose in frontend)** |
| `AGROAI_R2_PRIVATE_BUCKET` | Backend | Optional (if using R2) | Default: `agroai-private-media` |

**Note**: All `AGROAI_*` variables are **backend-only**. They must be set on the Spring Boot deployment, NOT on Vercel frontend. The frontend `apiClient.ts` never reads these variables.

---

## 3. Frontend Configuration Notes

### `VITE_API_BASE_URL` Production Setup
- `.env.example` defaults: `VITE_API_BASE_URL=http://localhost:8080/api/v1`
- **Vercel override**: Set this env var in Vercel Dashboard → Project Settings → Environment Variables
- Production value example: `https://agroai-backend.vercel.app/api/v1` (or your custom domain/backend URL)
- This must be set; the fallback `http://localhost:8080/api/v1` will cause production failures

### `VITE_FIREBASE_*` Variables
- Obtain from Firebase Console → Project Settings → General → Add app → Web app
- All 6 variables are required for Firebase Authentication and Firestore to work in the browser
- These are public safe-to-expose variables (they don't expose private credentials)

---

## 4. Deployment Checklist

### Vercel Frontend Deployment
- [ ] Set `VITE_FIREBASE_API_KEY` (from Firebase Console)
- [ ] Set `VITE_FIREBASE_AUTH_DOMAIN`
- [ ] Set `VITE_FIREBASE_PROJECT_ID`
- [ ] Set `VITE_FIREBASE_STORAGE_BUCKET`
- [ ] Set `VITE_FIREBASE_MESSAGING_SENDER_ID`
- [ ] Set `VITE_FIREBASE_APP_ID`
- [ ] Set `VITE_API_BASE_URL` → production backend URL
- [ ] Verify SPA rewrite (`/ → /index.html`) works for nested routes
- [ ] Verify browser refresh on nested routes doesn't 404

### Spring Boot Backend Deployment (Separate)
- [ ] Set `AGROAI_AI_SERVICE_KEY`
- [ ] Set `AGROAI_ALLOWED_ORIGINS`
- [ ] Set `AGROAI_STORAGE_PROVIDER` (r2/gcs/local/none)
- [ ] Set `AGROAI_GCS_BUCKET_NAME` if using GCS
- [ ] Set `AGROAI_R2_*` if using R2
- [ ] Deploy Spring Boot application (Docker or traditional hosting)
- [ ] Verify AI service authentication works (backend → FastAPI with AI service key)
- [ ] Verify Firestore connectivity
- [ ] Verify R2 connectivity (if configured)

### FastAPI AI Service Deployment (Separate)
- [ ] Deploy FastAPI application with TFLite model
- [ ] Verify TFLite model loading and inference
- [ ] Verify `X-AI-Service-Key` authentication
- [ ] Verify health endpoints

---

## 5. What Must NOT Be Set on Vercel Frontend

**Absolutely forbidden to set on Vercel frontend (will cause security issues or compilation errors):**

- `AGROAI_AI_SERVICE_KEY` — backend only
- `AGROAI_ALLOWED_ORIGINS` — backend only
- `AGROAI_STORAGE_PROVIDER` — backend only
- `AGROAI_R2_SECRET_ACCESS_KEY` — never expose in browser
- Any private Firebase service account JSON
- Any R2 private credentials
- Any device secrets or IoT credentials
- Any TLS/SSL private keys

---

## 6. Git Integration Note

**Never commit `.env` files.** The existing `.gitignore` should already cover:
- `.env`
- `secrets/` directory
- Any generated environment files

All Vercel environment variables are set via the dashboard, not through git.

---

## 7. Summary Table

| Category | Variables | Vercel-Set? | Sensitive? |
|---|---|---|---|
| Frontend Firebase | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | ✅ Yes | No (public config) |
| Frontend API URL | `VITE_API_BASE_URL` | ✅ Yes | No (overrides localhost) |
| Backend AI Key | `AGROAI_AI_SERVICE_KEY` | ❌ No | ✅ Yes |
| Backend CORS | `AGROAI_ALLOWED_ORIGINS` | ❌ No | ✅ Yes |
| Backend Storage | `AGROAI_STORAGE_PROVIDER`, `AGROAI_GCS_BUCKET_NAME`, `AGROAI_R2_*` | ❌ No | ✅ Yes |

---

**Last updated**: 2026-12-17

**Deployment status**: Frontend ready for Vercel with env vars; backend and AI service require separate deployment.