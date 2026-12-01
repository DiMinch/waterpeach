# Waterpeach API on AWS with Terraform

The deployment target is the AWS root account `105237831888` in `us-east-1`. Do not use the separate Hackathon-193 sandbox account `977042234066` for this stack.

The API image is already in the private, immutable ECR repository:

```text
105237831888.dkr.ecr.us-east-1.amazonaws.com/waterpeach-production-api:manual-4223ff7
```

Terraform uses Amazon ECS Express Mode for a Fargate API service with an AWS-managed HTTPS endpoint. Express Mode creates and manages the ingress load balancer, TLS certificate, logging, networking integration, and autoscaling resources. Fargate, load balancing, public IP addresses, and CloudWatch usage are billed underlying resources.

## Deployment sequence

The Terraform root module deliberately defaults `enable_service` to `false`. Its first apply imports the existing ECR repository and creates the VPC, runtime-secret metadata, log group, and ECS IAM roles without starting a public API. After runtime secrets have been entered in Secrets Manager, set `enable_service = true`, review the second plan, and apply to start the public HTTPS service.

Use Terraform 1.14+ and AWS provider 6.74.x. The local AWS CLI profile `waterpeach-deploy` currently uses a short-lived root session for account `105237831888`:

```powershell
$env:AWS_PROFILE = "waterpeach-deploy"
aws sts get-caller-identity --region us-east-1
```

### 1. Create the remote Terraform state bucket

Run the bootstrap module once with local state. The bucket is private, versioned, and encrypted with SSE-S3:

```powershell
terraform -chdir=infra/terraform/bootstrap-state init -upgrade
terraform -chdir=infra/terraform/bootstrap-state plan `
  -var="aws_region=us-east-1" `
  -var="bucket_name=waterpeach-tfstate-105237831888-us-east-1"
terraform -chdir=infra/terraform/bootstrap-state apply `
  -var="aws_region=us-east-1" `
  -var="bucket_name=waterpeach-tfstate-105237831888-us-east-1"
```

### 2. Initialize the main Terraform state

The main module uses the versioned S3 bucket and Terraform's S3 lockfile. Initialize it after the bucket exists:

```powershell
terraform -chdir=infra/terraform init `
  -backend-config="bucket=waterpeach-tfstate-105237831888-us-east-1" `
  -backend-config="key=waterpeach/production/terraform.tfstate" `
  -backend-config="region=us-east-1" `
  -backend-config="encrypt=true" `
  -backend-config="use_lockfile=true"
```

Terraform includes an import block for the ECR repository created before this Terraform deployment. Review the plan to confirm it imports that repository instead of replacing it.

### 3. Configure non-secret values and create the base infrastructure

Copy `infra/terraform/terraform.tfvars.example` to an ignored `infra/terraform/terraform.tfvars` file. Set:

- `supabase_url` to the project URL.
- `cors_origins` to the exact deployed frontend origins if a browser frontend will call the API. For a backend-only deployment with no browser frontend, keep it empty (`[]`).
- `image_tag` to the image tag being deployed.
- Keep `enable_service = false` for the base deployment.

Then review and apply the base plan:

```powershell
terraform -chdir=infra/terraform plan -out=base.tfplan
terraform -chdir=infra/terraform apply base.tfplan
terraform -chdir=infra/terraform output runtime_secret_arn
```

### 4. Populate the runtime secret outside Terraform

Terraform creates one Secrets Manager secret named `waterpeach-production/runtime`, but it never reads or writes its value. In the AWS Console, store a JSON secret object with these six keys:

```json
{
  "DATABASE_URL": "postgresql+asyncpg://...",
  "DIRECT_URL": "postgresql+asyncpg://...",
  "SUPABASE_SERVICE_ROLE_KEY": "...",
  "GEMINI_API_KEY": "...",
  "B2B_API_KEY": "...",
  "AUTH_SECRET": "..."
}
```

Use the Supabase transaction pooler on port `6543` for `DATABASE_URL`; use a direct/session connection on port `5432` for `DIRECT_URL`. `B2B_API_KEY` must not be the development default. Generate `AUTH_SECRET` as a random value of at least 32 characters. Do not put secret values in Git, Terraform variables, plan files, shell history, or chat. The ECS execution role can read only this runtime secret.

### 5. Plan and deploy the API service

After all six secret values are present, set `enable_service = true` in `terraform.tfvars`. Review the plan for the public ECS Express Mode endpoint, one Fargate task (`0.5 vCPU / 1 GiB`), the managed HTTPS ingress, and the single-task autoscaling cap. Then apply:

```powershell
terraform -chdir=infra/terraform plan -out=service.tfplan
terraform -chdir=infra/terraform apply service.tfplan
terraform -chdir=infra/terraform output api_https_endpoint
```

The ECS load balancer health check uses the lightweight `/health` endpoint. `DB_CHECK_TIMEOUT_SECONDS` is 15 seconds because the Supabase transaction-pooler query took about 5.6 seconds from Fargate. Use `/health/ready` for the deeper database/Redis readiness check. The ECS service injects secret JSON keys into environment variables without putting their values in Terraform state. Database migrations remain an explicit one-off operation; they are disabled on service startup.

## Image updates

Use a new immutable tag for every image. Authenticate with the approved AWS profile, build from `waterpeach-api/`, push to the ECR repository, update `image_tag`, and review a new Terraform plan before applying.

## Cleanup

`terraform destroy` removes the VPC, public HTTPS service, IAM roles, log group, and secret metadata; it does not automatically delete the remote state bucket. Before cleanup, confirm the service is no longer needed and preserve any data or secret values required elsewhere. Delete only resources owned by this deployment.
