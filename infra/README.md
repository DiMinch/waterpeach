# AWS API deployment

This stack deploys only `waterpeach-api` to AWS ECS/Fargate. Keep the Next.js app on Vercel and PostgreSQL on Supabase. Deployments run from GitHub Actions using OIDC; no long-lived AWS access keys are stored in GitHub.

The deployment region is **Asia Pacific (Singapore), `ap-southeast-1`**. The API serves users in Vietnam, and the configured Supabase transaction pooler is in the same region, which avoids cross-region database traffic. Keep the API, Supabase project, and ACM certificate aligned to this region. The AWS Console tab may show another region; the Terraform `aws_region` value controls provisioning.

## Resources and network path

`Vercel -> HTTPS/WSS -> ALB -> private ECS Fargate task -> Supabase pooler`

Terraform creates ECR, ECS/Fargate, an internet-facing ALB, HTTPS listener, CloudWatch log group, IAM task/execution roles, VPC, two public and two private subnets, and (by default) one NAT Gateway with a stable EIP. ECS tasks have no public IP. The NAT EIP is output so it can be allowlisted in Supabase Network Restrictions. The NAT Gateway has a material hourly/data-processing cost; `enable_nat_gateway=false` is available for experimentation, but then outbound traffic restrictions and Supabase network access need a different design.

One ECS task is the default. Redis can remain disabled; realtime events then stay within that API process. If `desired_count` is increased, configure a Redis-compatible endpoint and set `redis_url_secret_arn` so the backend Redis relay carries events between tasks. ALB WebSocket connections stay attached to their selected task.

## One-time setup

### 1. AWS and state bucket

Use Terraform 1.10 or newer. The S3 backend uses native state locking (`use_lockfile`). Configure AWS credentials with an administrator/deployment bootstrap identity in `ap-southeast-1`. Create an S3 state bucket before using the remote backend:

Before applying, have the AWS account administrator confirm that the selected identity can create the bootstrap/state bucket and app stack resources (VPC/networking, ECS/Fargate, ECR, ALB, CloudWatch Logs, Secrets Manager references, and the required IAM roles/policies). Restricted lab or hackathon accounts may block some of these operations; confirm access before running `terraform apply`.

```powershell
cd infra/terraform/bootstrap-state
Copy-Item terraform.tfvars.example terraform.tfvars
# Edit bucket_name to a globally unique name, then:
terraform init
terraform apply
```

Copy `infra/terraform/backend.tf.example` to `infra/terraform/backend.tf`, set its bucket, then run `terraform init -migrate-state` in `infra/terraform`. Keep state in this private bucket; it can contain infrastructure metadata and secret ARNs.

### 2. ACM and DNS

Request an ACM public certificate in the same region (`ap-southeast-1`) for `api.example.com`, validate it through DNS, and create/identify the Vercel production hostname. The API hostname must resolve to the ALB after Terraform creates it. Add a Route 53 alias or a CNAME at your DNS provider using Terraform's `alb_dns_name` output.

### 3. Supabase secrets

Create Secrets Manager secrets before the app stack. Values must be raw strings, not JSON wrappers:

- `DATABASE_URL`: Supabase Transaction Pooler on port `6543`, with driver prefix `postgresql+asyncpg://` and URL-encoded password.
- `DIRECT_URL`: Supabase Session Pooler/direct endpoint on port `5432` for Alembic migrations.
- `SUPABASE_SERVICE_ROLE_KEY`: server-side only.
- `GEMINI_API_KEY`, a strong non-default `B2B_API_KEY`, and a random `AUTH_SECRET` of at least 32 characters.
- Optional `REDIS_URL` using `rediss://` for multi-task realtime.

Do not use the Supabase service-role key or database credentials as Vercel variables. Once the Terraform stack is applied, allowlist its `nat_gateway_eip` in Supabase Network Restrictions. The application tasks use that stable outbound address to reach Supabase.

### 4. Terraform app stack

```powershell
cd infra/terraform
Copy-Item terraform.tfvars.example terraform.tfvars
# Set the real certificate ARN, Vercel origin, Supabase URL and Secrets Manager ARNs.
terraform init
terraform validate
terraform plan -out=tfplan
terraform apply tfplan
```

The first apply creates the ECS service and ALB; the initial `bootstrap` tag will not be available. The first GitHub Actions deploy builds/pushes the API image, runs Alembic once as an ECS task, then deploys the service. The task definition does not auto-run migrations on every task startup.

The first migration task and application health check need Supabase reachability. Confirm the Supabase project accepts connections before starting the initial workflow. Existing demo seed data should be loaded explicitly once if needed (`uv run python -m app.seed`); CI does not reset or seed production data.

### 5. GitHub OIDC deploy role

Create GitHub OIDC IAM role with the provided Terraform:

```powershell
cd infra/github-oidc
Copy-Item terraform.tfvars.example terraform.tfvars
# Set the GitHub owner and repository.
terraform init
terraform apply
```

In GitHub repository **Settings → Environments**, create the `production` environment. Add:

- Environment secret `AWS_DEPLOY_ROLE_ARN`: output `github_deploy_role_arn` from the OIDC stack.
- Environment variables `AWS_REGION`, `ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`, `TASK_DEFINITION_FAMILY`: use Terraform outputs `aws_region`, `ecr_repository_name`, `ecs_cluster_name`, `ecs_service_name`, and `task_definition_family`.

The workflow only assumes the role for the `production` GitHub environment and only deploys `main`. Consider adding required reviewers to that environment if production deployments need a human gate.

## Vercel settings

Set `NEXT_PUBLIC_API_URL=https://api.example.com` in Vercel Production and redeploy. The frontend currently derives the WebSocket URL from this value by changing `https` to `wss`, so `NEXT_PUBLIC_WS_URL` is not required for the current implementation. The API task's `CORS_ORIGINS` is set to the exact `vercel_origin` value in Terraform; redeploy Terraform if that origin changes.

## Workflows and operations

`.github/workflows/deploy-api.yml` runs Ruff and backend tests on relevant changes to `main`, builds an immutable ECR image tagged with the commit SHA, runs one Alembic migration task, updates ECS and waits until the service is stable. GitHub Actions uses temporary OIDC credentials.

Inspect logs in CloudWatch Logs group `/ecs/waterpeach-production/api`. Test:

```powershell
curl.exe https://api.example.com/health
curl.exe https://api.example.com/health/ready
```

Terraform state is remote in S3. Never commit `terraform.tfvars`, state files, `.env.cloud`, plan files, or secret values.

## Cost notes

The ALB, NAT Gateway/EIP, Fargate tasks, CloudWatch Logs, ECR storage, and Secrets Manager are billed separately. The NAT Gateway is needed here for a private ECS task with a stable outbound IP for Supabase allowlisting and is usually the largest optional fixed cost besides the ALB. Use AWS Pricing Calculator with the selected Singapore region and the anticipated data processed before applying in a billable account.
