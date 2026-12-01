terraform {
  required_version = ">= 1.10.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  type        = string
  description = "AWS region hosting the Waterpeach ECS Express service."
  default     = "us-east-1"
}

variable "github_org" {
  type        = string
  description = "GitHub account or organization that owns the repository."
  default     = "DiMinch"
}

variable "github_owner_id" {
  type        = string
  description = "Immutable GitHub owner ID used in OIDC subject claims."
  default     = "205201810"
}

variable "github_repo" {
  type        = string
  description = "Repository name without owner."
  default     = "waterpeach"
}

variable "github_repository_id" {
  type        = string
  description = "Immutable GitHub repository ID used in OIDC subject claims."
  default     = "1471400965"
}

variable "environment" {
  type        = string
  description = "GitHub Actions environment allowed to assume the role."
  default     = "production"
}

data "aws_caller_identity" "current" {}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  service_name           = "waterpeach-production"
  service_arn            = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:service/default/${local.service_name}"
  task_definition_arn    = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:task-definition/default-${local.service_name}:*"
  cluster_arn            = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:cluster/default"
  execution_role_arn     = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/${local.service_name}-execution"
  ecr_repository_arn     = "arn:aws:ecr:${var.aws_region}:${data.aws_caller_identity.current.account_id}:repository/${local.service_name}-api"
  github_environment_sub = "repo:${var.github_org}@${var.github_owner_id}/${var.github_repo}@${var.github_repository_id}:environment:${var.environment}"
}

resource "aws_iam_role" "deploy" {
  name = "waterpeach-github-actions-deploy"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = local.github_environment_sub
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "deploy" {
  name = "deploy-waterpeach-api-express"
  role = aws_iam_role.deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "PushApiImage"
        Effect   = "Allow"
        Action   = ["ecr:GetAuthorizationToken"]
        Resource = "*"
      },
      {
        Sid    = "PushToApiRepository"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:CompleteLayerUpload",
          "ecr:DescribeImages",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart"
        ]
        Resource = local.ecr_repository_arn
      },
      {
        Sid      = "ReadAndUpdateExpressService"
        Effect   = "Allow"
        Action   = ["ecs:DescribeExpressGatewayService", "ecs:UpdateExpressGatewayService"]
        Resource = local.service_arn
      },
      {
        Sid      = "DescribeMigrationTaskDefinition"
        Effect   = "Allow"
        Action   = ["ecs:DescribeTaskDefinition"]
        Resource = "*"
      },
      {
        Sid      = "RegisterMigrationTaskDefinition"
        Effect   = "Allow"
        Action   = ["ecs:RegisterTaskDefinition"]
        Resource = local.task_definition_arn
      },
      {
        Sid      = "AllowExpressGatewayMaintenance"
        Effect   = "Allow"
        Action   = ["ecs:AssociateGatewayWithCluster"]
        Resource = local.cluster_arn
      },
      {
        Sid      = "AllowExpressGatewayProvisioning"
        Effect   = "Allow"
        Action   = ["ecs:CreateGateway"]
        Resource = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:gateway/*"
      },
      {
        Sid      = "RunAndInspectMigrationTask"
        Effect   = "Allow"
        Action   = ["ecs:RunTask"]
        Resource = local.task_definition_arn
        Condition = {
          ArnEquals = { "ecs:cluster" = local.cluster_arn }
        }
      },
      {
        Sid      = "InspectMigrationTask"
        Effect   = "Allow"
        Action   = ["ecs:DescribeTasks"]
        Resource = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:task/default/*"
      },
      {
        Sid      = "PassApiExecutionRoleToEcs"
        Effect   = "Allow"
        Action   = ["iam:PassRole"]
        Resource = local.execution_role_arn
        Condition = {
          StringEquals = {
            "iam:PassedToService" = ["ecs-tasks.amazonaws.com", "ecs.amazonaws.com"]
          }
        }
      }
    ]
  })
}

output "github_deploy_role_arn" {
  description = "Set as the AWS_DEPLOY_ROLE_ARN secret in the production GitHub Environment."
  value       = aws_iam_role.deploy.arn
}
