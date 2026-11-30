# waterpeach CI/CD

Tài liệu này mô tả pipeline trong `.github/workflows/ci-web.yml` và
`.github/workflows/ci-api.yml`. Pipeline sử dụng kiến trúc đang có trong repo:
Next.js ở `waterpeach-web/` và một FastAPI service ở `waterpeach-api/` (chứa cả
core API lẫn AI). Không có NestJS `core-api` hoặc AI service/container thứ ba.
PostgreSQL hiện là Supabase managed; Redis có thể dùng Upstash hoặc tắt.

## Audit repo hiện tại

| Mức độ | Phát hiện | Xử lý |
|---|---|---|
| Critical | Container API mặc định chạy migration và nạp demo seed lúc mỗi replica khởi động. Scale/restart đồng thời có thể tạo cạnh tranh schema/seed. | Tắt mặc định trong Docker; Compose bật lại cho local. Cloud Run chạy migration bằng một Job riêng trước khi tạo revision mới. |
| High | Workflow cũ chỉ lint/test backend, lint/build web; chưa deploy, không lọc path, thiếu type check, image build/scan và migration validation. | Tách workflow web/API, path filter, type/schema checks, Postgres migration check, Docker build + Trivy, deploy gated bởi CI. |
| High | Deploy production và rollback chưa được tự động hóa; hiện docs chỉ hướng dẫn deploy thủ công. | Cloud Run no-traffic candidate → readiness → promote, tự trả traffic về revision cũ nếu health sau promote lỗi. Vercel candidate → smoke check → promote, rollback khi check production lỗi. |
| Medium | `setup-uv` và Docker dùng `latest`; Docker API chạy root. | Pin uv/action versions và chạy image API bằng user không đặc quyền. |
| Medium | Web chưa cấu hình test runner; API chưa cấu hình type checker. | CI có test hook và dùng Pyright. Web unit tests hiện chưa có suite nên chưa thể báo pass thực chất. |
| Low | CI chưa có dependency update automation. | Thêm Dependabot weekly cho Actions, pnpm, Python. |

Không phát hiện `waterpeach-core-api` dạng NestJS hay repository/service độc lập thứ ba. Workflow chỉ build/deploy đúng hai artifact hiện diện.

## Luồng pipeline

```mermaid
flowchart TD
  A[Pull request hoặc push main/develop] --> B{Path filter}
  B -->|web đổi| C[Web lint + typecheck + audit + tests + build]
  B -->|API đổi| D[API Ruff + Pyright + schema + audit]
  D --> E[Postgres migration + pytest coverage >=80%]
  E --> F[Docker build + Trivy]
  C -->|push develop| G[Vercel preview deploy]
  C -->|push main| H[Vercel candidate + smoke + promote]
  F -->|push develop/main| I[WIF + Artifact Registry image SHA]
  I --> J[Cloud Run migration Job]
  J --> K[Cloud Run no-traffic candidate]
  K --> L[/health/ready]
  L -->|healthy| M[Shift traffic]
  L -->|failure| N[Giữ revision cũ]
  M --> O[Production health check]
  O -->|failure| P[Restore revision trước]
```

Workflow được kích hoạt cho mọi PR/push `main` và `develop`, sau đó path filter
bỏ qua job service không đổi. Cách này giữ workflow/check hiện diện trên PR và
tránh deploy web khi chỉ thay API. Push `develop` deploy staging; push `main`
deploy production sau khi toàn bộ CI/image scan đạt. PR không nhận credentials và
không deploy.

## Thiết lập GitHub

Tạo GitHub Environments `staging` và `production`. Giới hạn branch: `develop` cho
staging, `main` cho production; bật required reviewers cho production nếu repo
plan cho phép. Bật branch protection cho `main` và yêu cầu cả hai workflow
`waterpeach web CI/CD` và `waterpeach API CI/CD` hoàn tất thành công. GitHub không
thể bật các policy này từ file trong repo.

### Vercel

Thêm cho từng Environment:

| Tên | Loại | Giá trị |
|---|---|---|
| `VERCEL_TOKEN` | Secret | Token deploy giới hạn quyền phù hợp |
| `VERCEL_ORG_ID` | Variable | Team/org ID lấy từ `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | Variable | Project ID lấy từ `.vercel/project.json` |
| `VERCEL_PRODUCTION_URL` | Variable (production) | Domain production, không kèm `https://` |

Đặt Root Directory project Vercel là `waterpeach-web`. Để tránh Git integration
tự tạo một production deploy ngoài gate của workflow, tắt auto production deploy
cho Git hoặc cấu hình Ignored Build Step; workflow sẽ deploy bằng CLI. Vercel
preview dùng environment `preview`, production dùng `production`.

Smoke check gọi homepage production trên deployment. Nếu ứng dụng có một health
route không xác thực, nên đổi URL check trong workflow sang route đó. Candidate
production được tạo `--skip-domain`, nên domain đang phục vụ không đổi cho đến khi
promote.

### Google Cloud Run

Tạo các GitHub Environment Variables sau trong cả `staging` và `production` (giá
trị có thể khác nhau):

| Variable | Nội dung |
|---|---|
| `GCP_PROJECT_ID`, `GCP_PROJECT_NUMBER` | Project ID và số project |
| `GCP_WIF_POOL`, `GCP_WIF_PROVIDER` | Tên workload identity pool/provider |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Email service account deploy dạng `...@...iam.gserviceaccount.com` |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | Runtime identity Cloud Run |
| `GCP_REGION` | Ví dụ `asia-southeast1` |
| `GAR_REPOSITORY` | Artifact Registry Docker repository đã tạo sẵn |
| `CLOUD_RUN_SERVICE` | Cloud Run service name |
| `CLOUD_RUN_MIGRATION_JOB` | Cloud Run Job đã tạo sẵn cho migration |
| `CLOUD_RUN_URL` | Service URL production/staging, gồm `https://` |

Thiết lập WIF một lần bởi administrator GCP. Dùng GitHub OIDC; **không tạo hoặc
lưu service account JSON key**. Ví dụ (điền giá trị tại terminal quản trị, không
commit):

```bash
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud iam workload-identity-pools create github-actions --location=global
gcloud iam workload-identity-pools providers create-oidc github \
  --location=global --workload-identity-pool=github-actions \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository == 'OWNER/REPOSITORY' && (assertion.ref == 'refs/heads/main' || assertion.ref == 'refs/heads/develop')"
```

Cấp `roles/iam.workloadIdentityUser` trên deploy service account cho principal
của đúng repo trong pool; deploy identity cần quyền push vào GAR, deploy/update
Cloud Run service và Job, execute Job, và actAs runtime service account. Ưu tiên
custom role/resource-level grants. Runtime service account (không phải GitHub
deploy identity) nhận `roles/secretmanager.secretAccessor` cho các secret API
cần dùng. Tạo trước Cloud Run service/job, GAR repository, Secret Manager
versions và runtime env/secrets theo [CLOUD_SETUP.md](CLOUD_SETUP.md).

Migration Job cần chạy cùng image digest của candidate, dùng
`DATABASE_URL`/`DIRECT_URL` Secret Manager, và command:
`uv run --no-dev alembic upgrade head`. Pipeline chỉ thực hiện migration forward;
không gọi downgrade, reset DB, hoặc seed production. Chỉ thêm migration tương
thích ngược (expand/contract) khi rolling revision có thể cùng truy cập DB.

## Image, cache và bảo mật

- Image API gắn tag bất biến là commit SHA; Cloud Run được deploy theo digest.
- Docker BuildKit cache theo service (`type=gha`); uv và pnpm cache theo lockfile.
- Trivy chặn image có CVE Critical/High đã có bản sửa. `ignore-unfixed` giảm false
  positive từ lỗ hổng chưa có bản vá; cần theo dõi và rebuild thường xuyên.
- `pnpm audit` kiểm tra production dependencies. Web repo chưa có test runner/unit
  test suite; lint, typecheck và production build là các gate hiện hành. Pyright kiểm tra type ở các
  boundary core/API/AI. Audit ban đầu cho thấy service legacy `family_service`,
  `seed_loader` và `transaction_service` có sáu type errors; không đưa các file
  đó vào gate mới để tránh đổi business logic trong công việc CI/CD này.
  Import `app.openapi()` xác thực Pydantic/OpenAPI schema.
- Secrets runtime tiếp tục đặt trong Google Secret Manager/Vercel settings; GitHub
  chỉ giữ Vercel token. Không truyền API key trong build args hoặc log.
- Docker API dùng non-root user. Cloud Run candidate chạy readiness probe trước
  khi nhận production traffic.
- Deploy concurrency không cancel deploy đang chạy. CI PR được phép cancel run cũ.

## Rollback

### Cloud Run

Workflow tự ghi revision/traffic trước deploy. Nếu readiness fail thì traffic
không chuyển. Nếu health sau promote fail thì workflow khôi phục tỷ lệ traffic
trước đó. Kiểm tra thủ công:

```bash
gcloud run services describe SERVICE --region REGION --format='yaml(status.traffic,status.latestReadyRevisionName)'
gcloud run services update-traffic SERVICE --region REGION --to-revisions REVISION=100
```

Luôn kiểm tra revision và traffic trước khi chạy lệnh thủ công. Rollback code
không tự rollback schema database; migration phải tương thích ngược.

### Vercel

Candidate được smoke check trước promote. Nếu health production sau promote fail,
workflow gọi `vercel rollback`. Nếu cần rollback thủ công, dùng Vercel CLI
(`vercel rollback`) hoặc dashboard Deployments để khôi phục deployment trước đó.

## Kiểm thử pipeline

1. Mở PR thay đổi file `waterpeach-web/`: xác nhận web lint, type check, audit,
   build đều chạy; API jobs skip; không có deploy.
2. Mở PR chỉ thay `waterpeach-api/`: xác nhận Ruff, Pyright, OpenAPI, dependency
   audit, migration trên Postgres sạch, pytest coverage và Docker/Trivy chạy.
3. Push API-only lên `develop`: xem image tag SHA, migration Job thành công,
   candidate `/health/ready` trả 200, traffic đi sang candidate.
4. Push web-only lên `develop`: xác nhận Vercel preview deploy và API không deploy.
5. Sau khi staging đủ cấu hình, merge vào `main`: xác nhận production deploy chỉ
   bắt đầu sau required checks.
6. Dùng revision thử nghiệm có readiness lỗi ở staging để kiểm tra traffic không
   đổi; xác nhận rollback production chỉ trong một change window có người theo dõi.

## Checklist vận hành

- [ ] `main` được branch-protect với cả hai required checks.
- [ ] Staging/production GitHub Environments giới hạn đúng branch; production có
      reviewer nếu được hỗ trợ.
- [ ] Vercel CLI deploy là đường production duy nhất; project IDs, token và health
      endpoint chính xác.
- [ ] WIF provider condition giới hạn repo và hai branch; không có SA JSON key.
- [ ] GAR, Cloud Run service, runtime identity, Secret Manager secrets và
      migration Job tồn tại cho từng environment.
- [ ] Runtime service account có quyền đọc đúng secrets; GitHub identity không có
      quyền đọc secret ứng dụng.
- [ ] Cloud Run URL và readiness endpoint trả 200 sau deploy.
- [ ] Migration chỉ additive/backward compatible; backup/restore policy của DB
      được cấu hình ở nhà cung cấp database.
- [ ] Trivy/audit findings được xử lý; Dependabot PR được review thường xuyên.
- [ ] Có người trực theo dõi log/metrics khi lần đầu bật deploy tự động.
