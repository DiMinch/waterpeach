# Hướng dẫn set up môi trường Cloud

Hướng dẫn này triển khai API lên **AWS ECS Fargate**, quản lý hạ tầng bằng Terraform, và triển khai web trên Vercel. Database và Redis tiếp tục dùng Supabase và Upstash; chuyển các dịch vụ này sang AWS là một phần việc riêng.

| Thành phần | Local | Cloud |
|---|---|---|
| Database | PostgreSQL 16 trong Docker Compose | Supabase PostgreSQL |
| Redis | Redis trong Docker Compose | Upstash Redis (`rediss://`) hoặc tắt |
| API | Docker Compose hoặc `uv run uvicorn` | AWS ECS Fargate sau Application Load Balancer |
| Container image | Build local | Amazon ECR |
| Secrets và logs | `.env` local | AWS Secrets Manager và CloudWatch Logs |
| Web | Docker Compose hoặc `pnpm dev` | Vercel |

`APP_ENV=cloud` khiến API từ chối cấu hình local: `B2B_API_KEY` phải khác giá trị dev, `AUTH_SECRET` phải dài ít nhất 32 ký tự và khác giá trị dev, `DATABASE_URL` không được trỏ tới localhost/`postgres`, `DEBUG=false`, và `CORS_ORIGINS` không được chứa localhost.

> Không commit `.env.cloud`, Terraform state, file `terraform.tfvars` hay secrets. Không ghi secret vào Terraform variable có `sensitive = true` rồi coi như an toàn: Terraform state vẫn có thể lưu giá trị đó. Tài liệu này lưu secrets trực tiếp trong AWS Secrets Manager.

## 1. Yêu cầu

- Tài khoản AWS đã bật billing và quyền tạo VPC, ECS, ECR, ALB, IAM, Secrets Manager, CloudWatch Logs và S3.
- AWS CLI v2, Terraform, Docker, Git, Python/`uv` và Node/pnpm.
- Một project Supabase tại Singapore và một database Upstash tại `ap-southeast-1` (Redis có thể tắt).
- Domain web trên Vercel (có thể cấu hình CORS sau khi deploy web).

Cấu hình AWS CLI bằng profile của bạn, rồi xác nhận identity và region. Ví dụ PowerShell:

```powershell
aws configure --profile waterpeach
$env:AWS_PROFILE = "waterpeach"
$env:AWS_REGION = "ap-southeast-1"
aws sts get-caller-identity
```

## 2. Cấu hình ứng dụng cloud

Tạo `waterpeach-api/.env.cloud` trên máy cá nhân, không commit:

```dotenv
APP_NAME=waterpeach-api
APP_ENV=cloud
DEBUG=false

SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<supabase-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<supabase-service-role-key>

# Supabase Transaction pooler, port 6543
DATABASE_URL=postgresql+asyncpg://postgres.<project-ref>:<db-password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
# Supabase Session pooler hoặc direct connection, port 5432; dùng cho Alembic
DIRECT_URL=postgresql+asyncpg://postgres.<project-ref>:<db-password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres

# URL rediss://default:<password>@<host>:6379 hoặc để trống để tắt Redis
REDIS_URL=

GEMINI_API_KEY=<google-gemini-api-key>
GEMINI_MODEL=gemini-3.6-flash
AI_COPILOT_TIMEOUT_SECONDS=20

B2B_API_KEY=<random-secret-64-hex-characters>
AUTH_SECRET=<random-secret-64-hex-characters>
AUTH_TOKEN_TTL_HOURS=24
REGISTER_STARTING_BALANCE=20000000
CORS_ORIGINS=["https://<your-app>.vercel.app"]
```

Sinh hai khóa ứng dụng ngẫu nhiên bằng PowerShell (không dùng lại giá trị dev):

```powershell
([Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))).ToLower()
```

Chạy lệnh hai lần, lần lượt dùng kết quả cho `B2B_API_KEY` và `AUTH_SECRET`. Lấy Supabase URL/keys trong **Project Settings → API** và connection strings trong **Connect**. Đổi tiền tố `postgresql://` thành `postgresql+asyncpg://`. URL-encode ký tự đặc biệt trong mật khẩu database.

Kiểm tra file được Git ignore và settings chấp nhận môi trường cloud:

```powershell
git check-ignore waterpeach-api/.env.cloud
Set-Location waterpeach-api
$env:ENV_FILE = ".env.cloud"
uv run python -c "from app.core.config import get_settings; s=get_settings(); print(s.APP_ENV, s.uses_transaction_pooler)"
Remove-Item Env:ENV_FILE
Set-Location ..
```

Kết quả mong đợi là `cloud True`.

## 3. Khởi tạo Terraform state bucket

Repo giữ Terraform tại `infra/terraform`. Backend S3 state bucket phải được tạo trước khi Terraform có thể dùng nó. Tên bucket phải duy nhất toàn cầu:

```powershell
$StateBucket = "waterpeach-tfstate-<account-id>-ap-southeast-1"
aws s3api create-bucket --bucket $StateBucket --region ap-southeast-1 --create-bucket-configuration LocationConstraint=ap-southeast-1
aws s3api put-bucket-versioning --bucket $StateBucket --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket $StateBucket --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket $StateBucket --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

Tạo file `infra/terraform/backend.hcl` (được ignore, không commit):

```hcl
bucket       = "waterpeach-tfstate-<account-id>-ap-southeast-1"
key          = "waterpeach/prod/terraform.tfstate"
region       = "ap-southeast-1"
encrypt      = true
use_lockfile = true
```

Terraform S3 backend với `use_lockfile` yêu cầu phiên bản Terraform hỗ trợ native S3 lockfile. Nếu tổ chức đang khóa Terraform cũ, nâng Terraform trước khi init; không bỏ khóa state khi nhiều người deploy.

## 4. Khai báo AWS secrets

Tạo một Secrets Manager secret cho mỗi giá trị nhạy cảm. Không đưa secret vào `terraform.tfvars`, command line argument hoặc commit:

| Tên secret | Giá trị |
|---|---|
| `waterpeach/prod/DATABASE_URL` | `DATABASE_URL` từ `.env.cloud` |
| `waterpeach/prod/DIRECT_URL` | `DIRECT_URL` từ `.env.cloud` |
| `waterpeach/prod/SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key |
| `waterpeach/prod/GEMINI_API_KEY` | Gemini API key |
| `waterpeach/prod/B2B_API_KEY` | B2B API key |
| `waterpeach/prod/AUTH_SECRET` | Auth signing secret |
| `waterpeach/prod/REDIS_URL` | Chỉ tạo nếu bật Redis |

Dùng AWS Console: **Secrets Manager → Store a new secret → Other type of secret**. ECS task execution role cần được cấp quyền đọc đúng các secret này. ECS hỗ trợ inject Secrets Manager secret vào container từ task definition. `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_ENV`, `DEBUG`, `GEMINI_MODEL`, `AI_COPILOT_TIMEOUT_SECONDS` và `CORS_ORIGINS` không phải secret; khai báo thành environment variables trong ECS task definition. Không đưa `SUPABASE_SERVICE_ROLE_KEY` sang web.

## 5. Khai báo và áp dụng Terraform

Repo đã có Terraform cho VPC, ALB HTTPS, ECS Fargate, ECR, IAM, CloudWatch Logs, state bucket bootstrap và GitHub OIDC. Làm theo hướng dẫn chi tiết tại [`infra/README.md`](../infra/README.md), gồm tạo state bucket, ACM certificate và secrets trước khi `plan/apply`.

Stack ECS hiện mặc định chạy một task và task definition ban đầu tham chiếu tag `bootstrap`. Sau khi cấu hình GitHub OIDC, workflow deploy API sẽ build/push image theo commit, chạy Alembic một lần rồi cập nhật ECS service. Workflow chỉ tự chạy khi thay đổi API được đưa lên `main` hoặc được gọi thủ công; push nhánh feature không deploy production.

Terraform chỉ nhận ARN của secrets, không nhận giá trị bí mật. Nhớ thêm `AUTH_SECRET` vào Secrets Manager và `auth_secret_secret_arn` trong `terraform.tfvars`; API cloud yêu cầu khóa này có ít nhất 32 ký tự. Không commit `terraform.tfvars`, state hoặc plan file.

## 6. Build và push API image lên ECR

Thông thường GitHub Actions build và push image theo hướng dẫn trong [`infra/README.md`](../infra/README.md). Nếu cần push thủ công, dùng ECR repository URL từ Terraform output, build từ `waterpeach-api/` và push image. Ví dụ PowerShell:

```powershell
$AccountId = aws sts get-caller-identity --query Account --output text
$Region = "ap-southeast-1"
$EcrRepository = "<ecr-repository-name-from-terraform>"
$ImageTag = git rev-parse --short HEAD
$ImageUri = "$AccountId.dkr.ecr.$Region.amazonaws.com/${EcrRepository}:$ImageTag"

aws ecr get-login-password --region $Region | docker login --username AWS --password-stdin "$AccountId.dkr.ecr.$Region.amazonaws.com"
docker build -t $ImageUri ./waterpeach-api
docker push $ImageUri
```

Cập nhật image URI (không phải secret) trong Terraform rồi chạy lại `terraform plan` và `terraform apply`. Dùng tag bất biến theo commit thay vì `latest` để xác định phiên bản và rollback.

## 7. Chạy migration và bật ECS service

Dockerfile đặt `RUN_MIGRATIONS_ON_START=false` mặc định. Chạy migration bằng **một ECS one-off task** dùng cùng task definition, image và secrets với service:

```powershell
aws ecs run-task `
  --cluster <ecs-cluster> `
  --task-definition <api-task-family:revision> `
  --launch-type FARGATE `
  --network-configuration "awsvpcConfiguration={subnets=[<private-subnet-a>,<private-subnet-b>],securityGroups=[<api-task-security-group>],assignPublicIp=DISABLED}" `
  --overrides '{"containerOverrides":[{"name":"waterpeach-api","command":["uv","run","--no-dev","alembic","upgrade","head"]}]}'
```

Tên container, cluster, task family, subnet và security group cần lấy từ Terraform outputs. Nếu không dùng Redis, bỏ `REDIS_URL` khỏi task definition và secret mapping; Secrets Manager không nhận secret rỗng. Chờ task thoát với exit code `0` trong ECS Console hoặc `aws ecs describe-tasks`.

Sau migration, đặt image URI vào task definition/service qua Terraform và desired count `1` cho demo hoặc tối thiểu `2` nếu cần khả năng phục hồi cao hơn. ALB health check gọi `/health`; `/health/ready` dùng để kiểm tra thủ công database/Redis. ALB hỗ trợ WebSocket qua HTTP upgrade; cấu hình idle timeout phù hợp với kết nối dài.

## 8. DNS/TLS và cấu hình Web

Để bật HTTPS trên ALB:

1. Xin hoặc import certificate trong AWS Certificate Manager cùng region với ALB.
2. Cấu hình listener 443 trên ALB dùng certificate; chuyển HTTP 80 sang HTTPS.
3. Trỏ domain API (ví dụ `api.example.com`) tới ALB bằng DNS record phù hợp.
4. Đặt `CORS_ORIGINS` trong ECS thành JSON origin chính xác, ví dụ `["https://<your-app>.vercel.app"]`, rồi deploy task definition mới.

Web triển khai trên Vercel thông qua GitHub Actions workflow `.github/workflows/deploy-web.yml` (tự động deploy Production khi push/merge vào `main` có thay đổi trong `waterpeach-web/**`, hoặc chạy thủ công qua `workflow_dispatch`):

1. Khai báo 3 secrets trong GitHub **Settings → Environments → `production`**:
   - `VERCEL_TOKEN`: tạo tại `https://vercel.com/account/tokens`.
   - `VERCEL_ORG_ID`: lấy từ `waterpeach-web/.vercel/project.json` sau khi chạy `vercel link`.
   - `VERCEL_PROJECT_ID`: lấy từ `waterpeach-web/.vercel/project.json` sau khi chạy `vercel link`.
2. Trên Vercel Project Settings: giữ **Root Directory** trống (vì workflow chạy Vercel CLI trực tiếp trong `waterpeach-web/`), và tắt tự động deploy nhánh `main` của Vercel Git integration để tránh deploy trùng lặp với GitHub Actions.
3. Khai báo biến môi trường Production trên Vercel (Project Settings → Environment Variables hoặc `vercel env add`):

```dotenv
NEXT_PUBLIC_API_URL=https://api.example.com
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
```

`NEXT_PUBLIC_API_URL` chấp nhận cả `https://api.example.com` lẫn `https://api.example.com/api/v1` (frontend tự chuẩn hóa và tự suy ra `NEXT_PUBLIC_WS_URL` dạng `wss://`). Sau khi thêm hoặc đổi `NEXT_PUBLIC_*`, cần chạy lại workflow `Deploy Web to Vercel` (`workflow_dispatch`) hoặc `vercel --prod` để nhúng giá trị mới vào bản build. Không khai báo service role key, Gemini key, B2B key hoặc `AUTH_SECRET` trên Vercel.

## 9. Kiểm tra và xử lý lỗi

```powershell
$Api = "https://api.example.com"
Invoke-RestMethod "$Api/health"
Invoke-RestMethod "$Api/health/ready"
```

Readiness mong đợi có `status=ok`, `database=ok` và `redis=ok` hoặc `redis=skipped`.

- Task không khởi động: xem ECS stopped reason và CloudWatch log group; kiểm tra image platform `linux/amd64`, execution role, secret ARNs, subnet và outbound route.
- ALB trả 503: kiểm tra target health, security group ALB → task port 8000, container port mapping và `/health`.
- Database fail: kiểm tra `DATABASE_URL`, Supabase pooler port 6543, URL-encoding password và outbound access từ private subnet.
- CORS error: origin Vercel phải khớp chính xác trong `CORS_ORIGINS`, sau đó redeploy task.
- WebSocket disconnect: kiểm tra listener/target group ALB và tăng idle timeout nếu cần.
- Nếu chạy nhiều task, bật Redis để relay realtime event giữa API instances. Không bật Redis thì giữ desired/max count là 1 để tránh sự kiện chỉ được phát trong tiến trình khác.

## 10. Migrations/seed và reset demo

Có thể chạy migration và seed từ máy phát triển với `.env.cloud`:

```powershell
Set-Location waterpeach-api
uv run python scripts/seed_db.py --env-file .env.cloud
```

Chỉ reset sau khi xác nhận đang trỏ đúng project/database:

```powershell
uv run python scripts/seed_db.py --env-file .env.cloud --reset
```

Script có bước xác nhận host khi ghi DB không phải local. Trong demo cũng có endpoint `POST /api/v1/demo/reset`.

## 11. Dọn tài nguyên

ECS Fargate, ALB, NAT Gateway và CloudWatch có thể phát sinh chi phí. Khi không còn cần môi trường, kiểm tra plan rồi chạy `terraform destroy` từ `infra/terraform`. ECR images và state bucket có thể cần giữ để rollback/khôi phục; không xóa state bucket trước khi stack không còn cần được Terraform quản lý.
