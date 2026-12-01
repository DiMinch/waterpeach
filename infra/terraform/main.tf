data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  name = "${var.name_prefix}-${var.environment}"

  runtime_secret_names = [
    "DATABASE_URL",
    "DIRECT_URL",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "GEMINI_API_KEY",
    "B2B_API_KEY",
    "AUTH_SECRET",
    "REDIS_URL",
  ]
}

# This repository was created before Terraform was selected for the root AWS
# account. Import it into Terraform state instead of trying to create it again.
import {
  to = aws_ecr_repository.api
  id = "${local.name}-api"
}

resource "aws_ecr_repository" "api" {
  name                 = "${local.name}-api"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the latest 20 tagged builds"
      selection = {
        tagStatus      = "tagged"
        tagPatternList = ["*"]
        countType      = "imageCountMoreThan"
        countNumber    = 20
      }
      action = { type = "expire" }
    }]
  })
}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
}

resource "aws_subnet" "public" {
  count                   = length(var.public_subnet_cidrs)
  vpc_id                  = aws_vpc.main.id
  cidr_block              = var.public_subnet_cidrs[count.index]
  availability_zone       = data.aws_availability_zones.available.names[count.index]
  map_public_ip_on_launch = true
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}

resource "aws_route_table_association" "public" {
  count          = length(aws_subnet.public)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

resource "aws_secretsmanager_secret" "runtime" {
  name                    = "${local.name}/runtime"
  description             = "Waterpeach API runtime secrets stored as a JSON object; populate outside Terraform."
  recovery_window_in_days = 7
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${local.name}/api"
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "task_execution_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${local.name}-execution"
  assume_role_policy = data.aws_iam_policy_document.task_execution_trust.json
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "runtime_secrets" {
  name = "read-waterpeach-runtime-secret"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = aws_secretsmanager_secret.runtime.arn
    }]
  })
}

data "aws_iam_policy_document" "express_infrastructure_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "express_infrastructure" {
  name               = "${local.name}-express-infrastructure"
  assume_role_policy = data.aws_iam_policy_document.express_infrastructure_trust.json
}

resource "aws_iam_role_policy_attachment" "express_infrastructure_managed" {
  role       = aws_iam_role.express_infrastructure.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSInfrastructureRoleforExpressGatewayServices"
}

resource "aws_ecs_express_gateway_service" "api" {
  count = var.enable_service ? 1 : 0

  service_name            = local.name
  cluster                 = "default"
  execution_role_arn      = aws_iam_role.execution.arn
  infrastructure_role_arn = aws_iam_role.express_infrastructure.arn
  cpu                     = "512"
  memory                  = "1024"
  health_check_path       = "/health"
  wait_for_steady_state   = true

  network_configuration {
    subnets = aws_subnet.public[*].id
  }

  scaling_target {
    auto_scaling_metric       = "AVERAGE_CPU"
    auto_scaling_target_value = 60
    min_task_count            = 1
    max_task_count            = 1
  }

  primary_container {
    image          = "${aws_ecr_repository.api.repository_url}:${var.image_tag}"
    container_port = 8000

    aws_logs_configuration {
      log_group         = aws_cloudwatch_log_group.api.name
      log_stream_prefix = "api"
    }

    environment {
      name  = "APP_NAME"
      value = "waterpeach-api"
    }
    environment {
      name  = "APP_ENV"
      value = "cloud"
    }
    environment {
      name  = "DEBUG"
      value = "false"
    }
    environment {
      name  = "RUN_MIGRATIONS_ON_START"
      value = "false"
    }
    environment {
      name  = "PORT"
      value = "8000"
    }
    environment {
      name  = "DB_CHECK_TIMEOUT_SECONDS"
      value = "15"
    }
    environment {
      name  = "CORS_ORIGINS"
      value = jsonencode(var.cors_origins)
    }

    dynamic "secret" {
      for_each = local.runtime_secret_names
      content {
        name       = secret.value
        value_from = "${aws_secretsmanager_secret.runtime.arn}:${secret.value}::"
      }
    }
  }

  depends_on = [
    aws_iam_role_policy_attachment.execution_managed,
    aws_iam_role_policy.runtime_secrets,
    aws_iam_role_policy_attachment.express_infrastructure_managed,
  ]

  lifecycle {
    # GitHub Actions deploys immutable image tags through the ECS Express API.
    ignore_changes = [primary_container[0].image]
  }
}
